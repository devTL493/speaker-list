
## Root Cause

There are **two separate sorting mechanisms** and both are wrong for `einfach` mode:

### Bug 1 — Client-side `sortByQuotaRules` (the visible culprit)
`SpeakerQueue.tsx` lines 925–1020 contain a hardcoded client-side sort that runs **on every render**, unconditionally, regardless of `speakingMode`. It implements a **completely different algorithm** — an alternating interleave — that produces the broken order the user sees:

```
[All FLINTA first-time] → [FLINTA-repeat, Male-first, FLINTA-repeat, Male-first, ...] 
```

This means FLINTA repeats and male first-timers are interleaved, violating the rule that 0-speaks always beats >0-speaks.

### Bug 2 — The DB positions are overwritten client-side
Because `sortByQuotaRules` recalculates positions using its own broken logic, the correct `position` values returned by the DB's `reorder_queue` function are thrown away. The DB logic (migration `20260326133804`) is actually **correct**, but it never matters because the client overrides it.

### Bug 3 — `sortByQuotaRules` is applied for ALL modes
The function is called unconditionally. Even `normal` and `doppel` modes go through this broken sorter instead of respecting DB position order.

---

## Fix

### 1. Fix `sortByQuotaRules` in `SpeakerQueue.tsx` to be mode-aware

Replace the function body with a branch:

- **`normal` mode**: sort by DB `position` only (pass through in order)
- **`doppel` mode**: existing alternating logic (keep as-is for that mode)
- **`einfach` mode**: implement the correct 4-tier sort:
  1. Tier 1 — FLINTA, speakCount === 0
  2. Tier 2 — MALE, speakCount === 0
  3. Tier 3 — FLINTA, speakCount > 0 (sort by count ASC, then created_at ASC)
  4. Tier 4 — MALE, speakCount > 0 (sort by count ASC, then created_at ASC)

The `einfach` branch must use `archiveCounts` (already computed as state in the component) to determine tier, not the `isFirstTime` helper which is only a boolean.

### 2. For confirmed queue entries in `einfach` mode: trust DB position

For `confirmed` type items in `einfach` mode, the DB already sorted them correctly after each `reorder_queue` call. The client-side sort should match that order — the tier-based sort above will produce the identical result.

### 3. Pass `speakingMode` into `sortByQuotaRules`

The function currently does not receive `speakingMode`. Update its signature to accept it.

---

## Files Changed

| File | Change |
|------|--------|
| `src/components/SpeakerQueue.tsx` | Rewrite `sortByQuotaRules` to be mode-aware: pass-through for `normal`, existing alternation for `doppel`, correct 4-tier for `einfach` |

No DB migration needed — the SQL `reorder_queue` function is correct.

---

## Exact Logic for `einfach` branch

```typescript
// Assign tier based on the absolute rule:
// 0 speaks => tier 1 or 2 (always before anyone who has spoken)
// >0 speaks => tier 3 or 4
function getEinfachTier(gender: string, speakCount: number): 1 | 2 | 3 | 4 {
  if (speakCount === 0 && gender === 'flinta') return 1;
  if (speakCount === 0 && gender === 'male')   return 2;
  if (speakCount > 0  && gender === 'flinta') return 3;
  return 4;
}

// Sort: tier ASC → speakCount ASC → created_at ASC
```

`speakCount` for each participant is looked up from `archiveCounts` (already a `Record<string, number>` state in the component, defaulting to 0 if absent).
