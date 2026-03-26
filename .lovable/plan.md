
## Current State Analysis

**`handleDragEnd` (lines 432–450)**: When a host drags a speaker, it:
1. Calls `arrayMove` to reorder the local `queue` state
2. Writes new `position` values directly to `queue_entries` via individual `UPDATE` calls
3. Does NOT call `reorder_queue` RPC — so the drag result persists in DB

**`sortByQuotaRules` (lines 925–1028)**: Runs on every render and **recalculates display order** from scratch using the algorithm. For `normal` mode it trusts `position`; for `einfach`/`doppel` it ignores `position` entirely.

**The core conflict**: Even after a host drags items into a custom order, `sortByQuotaRules` immediately re-sorts the displayed list back to algorithm order on the next render, visually undoing the drag.

**`handleReorderByMode` (lines 743–753)**: Calls `reorder_queue` RPC which re-applies the algorithm in the DB, overwriting any manual drag positions.

---

## What Needs to Change

### 1. Add `isManuallyOrdered` state flag

A boolean state `isManuallyOrdered` (default `false`) tracks whether the host has manually dragged the queue into a custom order.

- Set to `true` in `handleDragEnd` after a successful drag
- Set back to `false` in `handleReorderByMode` after the algorithm is re-applied
- Reset to `false` when the queue is refetched from realtime subscription (so external changes clear the override)

### 2. Bypass `sortByQuotaRules` when `isManuallyOrdered === true`

In `sortByQuotaRules` (or at the call site on line 1054), when `isManuallyOrdered` is `true`, skip the algorithm and instead sort purely by DB `position` for confirmed items (preserving the drag result), appending pending items after by `created_at`.

### 3. Show visual indicator when in manual mode

When `isManuallyOrdered` is `true`, show a small badge/label near the "Neu sortieren" button (e.g. "Manuelle Sortierung aktiv") so hosts know the algorithm is paused and clicking "Neu sortieren" will restore it.

### 4. Fix `handleDragEnd` — write positions via the host-authorized path

Currently `handleDragEnd` writes positions directly to `queue_entries` without a session token. This likely bypasses RLS. Change it to use the existing `update_queue_entry_position` RPC (or a similar approach) if one exists — otherwise keep the direct update but add session token awareness. Also set `isManuallyOrdered = true` only after all DB writes succeed.

---

## Files Changed

| File | Change |
|------|--------|
| `src/components/SpeakerQueue.tsx` | Add `isManuallyOrdered` state; bypass `sortByQuotaRules` when active; update `handleDragEnd` to set the flag on success; update `handleReorderByMode` to clear the flag; add UI indicator badge |

No DB migration needed.

---

## Exact Logic

```typescript
// New state
const [isManuallyOrdered, setIsManuallyOrdered] = useState(false);

// handleDragEnd — after all DB writes succeed:
setIsManuallyOrdered(true);

// handleReorderByMode — after RPC returns:
setIsManuallyOrdered(false);

// Realtime subscription queue update — after setQueue():
setIsManuallyOrdered(false);  // external change resets manual override

// sortByQuotaRules call site (line 1054):
const unifiedQueue = isManuallyOrdered
  ? sortByPosition(allItems)   // simple position sort, pending after confirmed
  : sortByQuotaRules(allItems, archive);

// UI indicator (next to "Neu sortieren" button):
{isManuallyOrdered && (
  <Badge variant="outline" className="text-xs text-amber-600">
    Manuelle Reihenfolge
  </Badge>
)}
```
