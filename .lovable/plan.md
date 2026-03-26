
## Deep Root Cause Analysis

Reading the full component carefully reveals **two remaining bugs** that completely defeat the drag override despite previous fixes.

---

### Bug 1 — `handleDragEnd` operates on `queue` (raw DB rows), but `unifiedQueue` is what's displayed (CRITICAL)

`handleDragEnd` reorders the raw `queue` state via `arrayMove`. But the **rendered list** is built from `unifiedQueue`, which is derived from `upcomingQueue` (a `.filter()` of `queue`) passed through `sortByPosition` or `sortByQuotaRules`.

When `isManuallyOrdered === true`, `sortByPosition` sorts by `(item.data as QueueEntry).position`. But `position` here is the value from the `queue` state — **the original DB value, not the reordered index**. The `arrayMove` in `handleDragEnd` only changes the array order, it does not update the `.position` field of each item in the `queue` state.

So after a drag:
- `queue` is reordered array (correct order in memory)
- Each item's `.position` field is still the old DB value (e.g., 1, 2, 3 unchanged until `fetchQueue` completes)
- `sortByPosition` sorts by `.position` → re-applies the old order visually

**The DB writes are sequential (await in loop)**, so `fetchQueue()` at the end brings back correct positions. But between the drag and the fetch completing, the display snaps back to old order every render.

### Bug 2 — `participantsChannel` realtime subscription calls `fetchQueue()` unconditionally (lines 394–395)

```typescript
const participantsChannel = supabase
  .channel(`participants-speaker-${eventId}`)
  .on("postgres_changes", ..., (payload) => {
    fetchQueue();          // ← NO isDraggingRef guard here!
    fetchPendingRequests();
  })
```

This channel is NOT guarded by `isDraggingRef`. If any participant change fires while dragging, it will call `fetchQueue()` and overwrite the queue state with DB data mid-drag. This is a separate, unguarded path.

### Bug 3 — `handleMarkSpoken` and `handleRemoveFromQueue` both call `reorder_queue` RPC AND then directly set queue state (lines 638, 726)

These operations reset `isManuallyOrdered` indirectly because they fetch the fresh queue directly and call `setQueue(updatedQueue)`, which sets the queue to positions from the DB (which at that point are algorithm-sorted after `reorder_queue` ran). This is fine for those operations themselves — but it means `isManuallyOrdered` is now stale `true` while the data underneath is algorithm-sorted, causing visual glitches if the host then drags again without clicking "Neu sortieren" first. **Fix**: call `setIsManuallyOrdered(false)` in both handlers after the direct queue fetch.

---

## The Real Fix

### Fix 1 — Update `.position` fields locally in `handleDragEnd` immediately after `arrayMove`

Instead of waiting for `fetchQueue()` to assign correct positions, update the position field of each item in the reordered array right away. This ensures `sortByPosition` reads the correct values during render:

```typescript
const reorderedQueue = arrayMove(queue, oldIndex, newIndex)
  .map((item, i) => ({ ...item, position: i + 1 }));
```

Now `sortByPosition` will correctly display the dragged order during the write loop.

### Fix 2 — Guard `participantsChannel` callback with `isDraggingRef`

```typescript
(payload) => {
  if (!isDraggingRef.current) {
    fetchQueue();
  }
  fetchPendingRequests();
}
```

### Fix 3 — Reset `isManuallyOrdered` after `handleMarkSpoken` and `handleRemoveFromQueue` set queue from DB

After the direct `setQueue(updatedQueue)` calls in both handlers, add `setIsManuallyOrdered(false)`.

---

## Files Changed

| File | Change |
|------|--------|
| `src/components/SpeakerQueue.tsx` | Fix 1: update `.position` fields inline in `handleDragEnd`; Fix 2: guard `participantsChannel` with `isDraggingRef`; Fix 3: reset `isManuallyOrdered` in `handleMarkSpoken` and `handleRemoveFromQueue` |

No DB migration needed.
