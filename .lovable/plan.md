
# New "Einfach Quotiert" Sorting Mode

## What's Being Built

A third `speaking_mode` value (`einfach`) with the following strict priority:

1. FLINTA, `speakCount === 0`
2. MALE, `speakCount === 0`
3. FLINTA, `speakCount > 0` — sorted ascending by speakCount, then by queue entry creation time (stable)
4. MALE, `speakCount > 0` — sorted ascending by speakCount, then by queue entry creation time (stable)

`speakCount` = number of entries for that participant in `speaker_archive`.

---

## Changes Required

### 1. Database Migration

**Extend the `speaking_mode` enum** with a new value `einfach`:
```sql
ALTER TYPE public.speaking_mode ADD VALUE IF NOT EXISTS 'einfach';
```

**Update `reorder_queue`** to add an `ELSIF v_speaking_mode = 'einfach'` branch implementing the 4-tier sort using a CTE that joins `queue_entries` → `participants` → `speaker_archive` (count per participant), then assigns `ROW_NUMBER()` ordered by `(tier, archive_count, original_position)`.

```sql
-- Pseudocode of the new branch:
WITH archive_counts AS (
  SELECT participant_id, COUNT(*) as speak_count
  FROM speaker_archive
  WHERE event_id = p_event_id
  GROUP BY participant_id
),
queue_enriched AS (
  SELECT
    qe.id,
    qe.position AS original_position,
    p.gender,
    COALESCE(ac.speak_count, 0) AS speak_count,
    CASE
      WHEN p.gender = 'flinta' AND COALESCE(ac.speak_count, 0) = 0 THEN 1
      WHEN p.gender = 'male'   AND COALESCE(ac.speak_count, 0) = 0 THEN 2
      WHEN p.gender = 'flinta' AND COALESCE(ac.speak_count, 0) > 0 THEN 3
      ELSE 4
    END AS tier
  FROM queue_entries qe
  JOIN participants p ON qe.participant_id = p.id
  LEFT JOIN archive_counts ac ON ac.participant_id = p.id
  WHERE qe.event_id = p_event_id
),
ranked AS (
  SELECT id,
    ROW_NUMBER() OVER (ORDER BY tier, speak_count, original_position) AS new_pos
  FROM queue_enriched
)
UPDATE queue_entries qe
SET position = ranked.new_pos
FROM ranked
WHERE qe.id = ranked.id;
```

### 2. TypeScript Type Updates

All places that use `"normal" | "doppel"` need `"einfach"` added:

| File | What changes |
|------|-------------|
| `src/pages/EventList.tsx` | `speaking_mode` type, `formData.speakingMode` type, `<Select>` option, badge label, description text |
| `src/pages/Event.tsx` | `speaking_mode` type, mode display badge |
| `src/components/SpeakerQueue.tsx` | `Props.speakingMode` type, reorder toast message |
| `src/components/HostControls.tsx` | `Props.speakingMode` type |

### 3. UI: EventList — Add Mode to Selector

Add a third `<SelectItem value="einfach">` in the event creation dialog:
- Label: `Einfach Quotiert (FLINTA zuerst, dann nach Redehäufigkeit)`
- Description text below select: `FLINTA Erstredner*innen → Männliche Erstredner → FLINTA Wiederholung (nach Häufigkeit) → Männliche Wiederholung (nach Häufigkeit)`

### 4. File: New utility `src/lib/sortQueue.ts`

Create a standalone pure TypeScript sorting function (for potential client-side use and testability):

```typescript
export type Gender = "flinta" | "male";

export interface SpeakerEntry {
  id: string;
  position: number;           // original chronological position (stable sort key)
  speakCount: number;         // times already spoken (from archive)
  gender: Gender;
}

export function sortQueueEinfach(speakers: SpeakerEntry[]): SpeakerEntry[] {
  const getTier = (s: SpeakerEntry): number => {
    if (s.gender === "flinta" && s.speakCount === 0) return 1;
    if (s.gender === "male"   && s.speakCount === 0) return 2;
    if (s.gender === "flinta" && s.speakCount  > 0)  return 3;
    return 4; // male, speakCount > 0
  };

  return [...speakers].sort((a, b) => {
    const tierDiff = getTier(a) - getTier(b);
    if (tierDiff !== 0) return tierDiff;
    const countDiff = a.speakCount - b.speakCount; // ascending within tiers 3 & 4
    if (countDiff !== 0) return countDiff;
    return a.position - b.position; // stable: original chronological order
  });
}
```

Note: The DB's `reorder_queue` is the authoritative sort (called after every queue mutation). The TS utility function mirrors it exactly for documentation/testing purposes and is exported but not wired into live DB calls — the existing `reorder_queue` RPC handles everything.

---

## Files Changed

| File | Change |
|------|--------|
| New migration `.sql` | Add `einfach` enum value + new branch in `reorder_queue` |
| `src/lib/sortQueue.ts` | New file: pure TS sort utility + types |
| `src/pages/EventList.tsx` | Add `einfach` to type union, selector, badge, description |
| `src/pages/Event.tsx` | Add `einfach` to type union, mode badge display |
| `src/components/SpeakerQueue.tsx` | Add `einfach` to `Props` type, toast label |
| `src/components/HostControls.tsx` | Add `einfach` to `Props` type |
