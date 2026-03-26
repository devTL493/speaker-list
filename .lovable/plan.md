
## Deep Root Cause Analysis

There are **3 compounding bugs** — the `isDraggingRef` guard only solved Bug 3a but left the most destructive bugs intact.

### Bug 1 — `fetchQueue()` is called unconditionally in the realtime callback (line 320)

Even though `setIsManuallyOrdered(false)` is now guarded by `isDraggingRef`, `fetchQueue()` on the very next line is **always called**, regardless of whether the change came from our own drag. For a queue of N items, the drag writes N individual DB updates → N realtime events → N `fetchQueue()` calls fire in parallel. Each one calls `setQueue(data)`, overwriting the dragged order with whatever the DB returns at that moment (which is mid-update, partially correct positions).

```
handleDragEnd:
  setQueue(reorderedQueue)   ← local order set correctly
  isDraggingRef = true
  await update position 1    → realtime fires → fetchQueue() called → setQueue(DB data) ← OVERWRITES
  await update position 2    → realtime fires → fetchQueue() called → setQueue(DB data) ← OVERWRITES again
  ...
  isDraggingRef = false
```

### Bug 2 — `fetchQueue` inside the realtime callback is a stale closure

The `fetchQueue` function is defined inside the `useEffect` which runs once on mount. It closes over `setQueue` but is **not recreated** when `isManuallyOrdered` changes. Even if we added the guard, the closed-over version has no awareness of the current state.

### Bug 3 — `sortByPosition` reads from `queue` state, but `queue` has been overwritten by `fetchQueue()`

When `isManuallyOrdered === true`, `sortByPosition` sorts by `(item.data as QueueEntry).position`. But those positions come from the `queue` state, which has been overwritten by the parallel `fetchQueue()` calls with intermediate DB data. The positions are all mixed up mid-update.

---

## The Real Fix

### Solution: Skip `fetchQueue()` during drag writes, defer until after all writes complete

The cleanest fix is to **not call `fetchQueue()` at all while `isDraggingRef.current === true`**, then call it exactly once after all DB writes finish.

```typescript
// In realtime callback:
if (!isDraggingRef.current) {
  setIsManuallyOrdered(false);
  fetchQueue();  // ← only fetch for EXTERNAL changes
}
// no fetchQueue() when it's our own drag
```

Then in `handleDragEnd`, after all DB writes complete, do a single explicit `fetchQueue()` to sync positions from DB (they're now all written correctly):

```typescript
isDraggingRef.current = false;
await fetchQueue();  // ← ONE fetch after all writes done, with correct positions
```

But there's a subtle problem: `fetchQueue` is defined inside the `useEffect` closure and is not accessible from `handleDragEnd`. 

### Solution: Hoist `fetchQueue` outside the `useEffect` using `useCallback`

Extract `fetchQueue` as a `useCallback` at the component level, so both `handleDragEnd` and the realtime subscription can call the same stable function reference.

```typescript
const fetchQueue = useCallback(async () => {
  const { data, error } = await supabase
    .from("queue_entries")
    .select(`id, position, has_spoken, is_speaking, participant:participants(id, name, gender)`)
    .eq("event_id", eventId)
    .order("position");
  if (!error) setQueue(data as any);
}, [eventId]);
```

This `fetchQueue` is now accessible in `handleDragEnd` and the realtime closure can reference it without staleness issues.

---

## Exact Changes to `SpeakerQueue.tsx`

### 1. Hoist `fetchQueue` as a `useCallback` before the `useEffect` (~line 205)

Extract the inline `fetchQueue` from inside `useEffect` to a `useCallback` at component level. Add it to the `useEffect` dependency array.

### 2. Update the realtime callback to skip `fetchQueue` during drag (~line 316)

```typescript
if (!isDraggingRef.current) {
  setIsManuallyOrdered(false);
  fetchQueue();   // only for external changes
}
// No fetchQueue() here — drag handles its own sync
```

### 3. Update `handleDragEnd` to call `fetchQueue` once after all writes (~line 462)

```typescript
isDraggingRef.current = false;
await fetchQueue();  // single sync after all positions are written
```

---

## Files Changed

| File | Change |
|------|--------|
| `src/components/SpeakerQueue.tsx` | Hoist `fetchQueue` to `useCallback`; guard realtime callback to skip `fetchQueue` during drag; call `fetchQueue` once after all DB writes in `handleDragEnd` |

No DB migration needed.
