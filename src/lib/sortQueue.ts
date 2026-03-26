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
 * Sorts a speaker queue according to the "Einfach Quotiert" priority hierarchy:
 *
 * Tier 1 — FLINTA, speakCount === 0  (first-time FLINTA speakers)
 * Tier 2 — MALE,   speakCount === 0  (first-time male speakers)
 * Tier 3 — FLINTA, speakCount  > 0   (FLINTA who have spoken, ascending by count)
 * Tier 4 — MALE,   speakCount  > 0   (males who have spoken, ascending by count)
 *
 * Within the same tier and speakCount, the original chronological position is
 * preserved (stable sort).
 *
 * This mirrors the SQL `reorder_queue` function's `einfach` branch exactly.
 */
export function sortQueueEinfach(speakers: SpeakerEntry[]): SpeakerEntry[] {
  const getTier = (s: SpeakerEntry): number => {
    if (s.gender === "flinta" && s.speakCount === 0) return 1;
    if (s.gender === "male" && s.speakCount === 0) return 2;
    if (s.gender === "flinta" && s.speakCount > 0) return 3;
    return 4; // male, speakCount > 0
  };

  return [...speakers].sort((a, b) => {
    const tierDiff = getTier(a) - getTier(b);
    if (tierDiff !== 0) return tierDiff;

    // Within tiers 3 & 4: ascending by speakCount
    const countDiff = a.speakCount - b.speakCount;
    if (countDiff !== 0) return countDiff;

    // Stable tiebreaker: original chronological position
    return a.position - b.position;
  });
}
