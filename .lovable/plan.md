
## Root Cause

`handleDragEnd` writes new `position` values to `queue_entries` in the DB. This triggers the realtime `queue_entries` subscription callback, which unconditionally calls `setIsManuallyOrdered(false)` before `handleDragEnd` even gets to call `setIsManuallyOrdered(true)`. The result: the manual flag is reset by the drag's own DB write.

```text
handleDragEnd writes to DB
  → realtime fires: setIsManuallyOrdered(false), fetchQueue()
  → handleDragEnd finishes: setIsManuallyOrdered(true)  ← too late, fetch already queued
  → fetchQueue resolves: setQueue(newData)
  → render: isManuallyOrdered=true, but sortByQuotaRules recalculates from fresh DB data anyway
```

Actually the timing is even worse: because the realtime callback calls `fetchQueue()` (async), by the time `setQueue` is called the flag may already be `true` again, but then the *next* render uses the freshly-fetched DB order which was sorted by the algorithm (via `reorder_queue` called elsewhere), not the drag order.

The **real fix** is to distinguish *our own drag writes* from external changes in the realtime listener, so we do NOT reset `isManuallyOrdered` when the change came from the local drag.

---

## Fix

### 1. Add a `isDragging` ref to suppress realtime resets

Introduce a `useRef<boolean>` flag `isDraggingRef` (not state, so it doesn't cause re-renders):

- Set `isDraggingRef.current = true` **before** writing to DB in `handleDragEnd`
- Set `isDraggingRef.current = false` after all DB writes complete

In the realtime callback:
```typescript
// Only reset manual ordering if the change was NOT from our own drag
if (!isDraggingRef.current) {
  setIsManuallyOrdered(false);
}
fetchQueue();
```

### 2. Ensure `fetchQueue` inside the realtime callback respects manual order

When the realtime fires during our own drag (isDraggingRef is true), `fetchQueue` is still called to refresh positions — but `isManuallyOrdered` stays `true`, so `sortByPosition` is used instead of `sortByQuotaRules`. This is correct: DB now has the drag positions, and `sortByPosition` reads them correctly.

### 3. Move `setIsManuallyOrdered(true)` BEFORE the DB writes

Currently it's set after. Move it before the loop so even if the realtime fires mid-write, the flag is already `true`. Combined with the `isDraggingRef` guard this makes the logic doubly safe.

---

## Exact Changes to `SpeakerQueue.tsx`

**Add ref** (near `isManuallyOrdered` state, line ~193):
```typescript
const isDraggingRef = useRef(false);
```

**Update `handleDragEnd`** (~line 435):
```typescript
const handleDragEnd = async (event: DragEndEvent) => {
  const { active, over } = event;
  if (!over || active.id === over.id) return;

  const oldIndex = queue.findIndex((item) => item.id === active.id);
  const newIndex = queue.findIndex((item) => item.id === over.id);
  const reorderedQueue = arrayMove(queue, oldIndex, newIndex);

  // Mark as manual immediately + suppress realtime reset during our own writes
  setIsManuallyOrdered(true);
  isDraggingRef.current = true;
  setQueue(reorderedQueue);

  for (let i = 0; i < reorderedQueue.length; i++) {
    const { error } = await supabase
      .from("queue_entries")
      .update({ position: i + 1 })
      .eq("id", reorderedQueue[i].id);
    if (error) console.error("Error updating position:", error);
  }

  isDraggingRef.current = false;
};
```

**Update realtime callback** (line ~315):
```typescript
// Only reset manual ordering for external changes, not our own drag writes
if (!isDraggingRef.current) {
  setIsManuallyOrdered(false);
}
fetchQueue();
```

---

## Files Changed

| File | Change |
|------|--------|
| `src/components/SpeakerQueue.tsx` | Add `isDraggingRef`; update `handleDragEnd` to set flag before writes; guard realtime reset with `isDraggingRef` check |

No DB migration needed.
