export type Gender = "flinta" | "male";

export interface SpeakerEntry {
  id: string;
  /** Original chronological position — used as stable tiebreaker */
  position: number;
  /** Number of times the speaker has spoken (entries in speaker_archive) */
  speakCount: number;
  gender: Gender;
}

/**
 * Assigns a priority tier to each speaker.
 *
 * The critical invariant: ANY speaker who has never spoken (speakCount === 0)
 * must rank above ANY speaker who has already spoken (speakCount > 0),
 * regardless of gender.
 *
 * Tier 1 — FLINTA, speakCount === 0  (first-time FLINTA — highest priority)
 * Tier 2 — MALE,   speakCount === 0  (first-time male — still above all repeats)
 * Tier 3 — FLINTA, speakCount  > 0   (repeat FLINTA speakers)
 * Tier 4 — MALE,   speakCount  > 0   (repeat male speakers — lowest priority)
 */
function getTier(s: SpeakerEntry): 1 | 2 | 3 | 4 {
  if (s.speakCount === 0 && s.gender === "flinta") return 1;
  if (s.speakCount === 0 && s.gender === "male")   return 2;
  if (s.speakCount  > 0 && s.gender === "flinta") return 3;
  return 4; // speakCount > 0 && gender === "male"
}

/**
 * Sorts a speaker queue according to the "Einfach Quotiert" priority hierarchy.
 *
 * Sort order (ascending):
 *   1. tier           — never-spoken beats already-spoken, FLINTA beats MALE within each group
 *   2. speakCount     — within tiers 3 & 4: fewest speaks first
 *   3. position       — stable tiebreaker: original chronological queue position
 *
 * This mirrors the SQL `reorder_queue` function's `einfach` branch exactly.
 */
export function sortQueueEinfach(speakers: SpeakerEntry[]): SpeakerEntry[] {
  // Pre-compute tiers once so the comparator is a pure numeric comparison
  type Scored = { entry: SpeakerEntry; tier: 1 | 2 | 3 | 4 };
  const scored: Scored[] = speakers.map((s) => ({ entry: s, tier: getTier(s) }));

  scored.sort((a, b) => {
    // 1. Primary: tier (1 is highest priority, 4 is lowest)
    if (a.tier !== b.tier) return a.tier - b.tier;

    // 2. Secondary: times spoken ascending (only meaningful for tiers 3 & 4,
    //    but safe to apply universally — both will be 0 in tiers 1 & 2)
    if (a.entry.speakCount !== b.entry.speakCount) {
      return a.entry.speakCount - b.entry.speakCount;
    }

    // 3. Tertiary: original chronological position (stable sort)
    return a.entry.position - b.entry.position;
  });

  return scored.map((s) => s.entry);
}
