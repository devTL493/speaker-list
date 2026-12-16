export type SpeakingMode = "normal" | "doppel" | "einfach";

/** Display order: no quota, single quota, double quota. Stored values keep their historic names. */
export const SPEAKING_MODE_ORDER: SpeakingMode[] = ["normal", "einfach", "doppel"];

export const SPEAKING_MODES: Record<SpeakingMode, { label: string; short: string; description: string }> = {
  normal: {
    label: "Ohne Quotierung",
    short: "Offene Liste",
    description: "Offene Redeliste ohne Priorisierung – alle sprechen in der Reihenfolge ihrer Meldung",
  },
  einfach: {
    label: "Einfach quotiert",
    short: "Geschlecht + Erstredner*innen",
    description: "FLINTA-Erstredner*innen → männliche Erstredner → FLINTA-Wiederholung → männliche Wiederholung",
  },
  doppel: {
    label: "Doppelt quotiert",
    short: "Geschlecht + Erstredner*innen + Redehäufigkeit",
    description:
      "Wie einfach quotiert, zusätzlich nach Redehäufigkeit: Wer seltener gesprochen hat, kommt innerhalb der Wiederholungen zuerst",
  },
};

export const speakingModeLabel = (mode: string) => SPEAKING_MODES[mode as SpeakingMode]?.label ?? mode;
