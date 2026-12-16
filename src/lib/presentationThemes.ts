export const PRESENTATION_THEME_STORAGE_KEY = "speaker-list-presentation-theme";

export const PRESENTATION_THEMES = [
  {
    id: "light",
    label: "Hell",
    description: "Klare Darstellung für helle Räume",
    className: "presentation-theme-light",
    swatches: ["hsl(0 0% 100%)", "hsl(222 47% 11%)", "hsl(210 40% 96%)"],
  },
  {
    id: "dark",
    label: "Dunkel",
    description: "Wenig Streulicht für dunkle Räume",
    className: "presentation-theme-dark",
    swatches: ["hsl(222 84% 5%)", "hsl(210 40% 98%)", "hsl(217 33% 18%)"],
  },
  {
    id: "contrast",
    label: "Hoher Kontrast",
    description: "Kräftige Konturen und sehr klare Schrift",
    className: "presentation-theme-contrast presentation-accessible",
    swatches: ["hsl(0 0% 100%)", "hsl(0 0% 0%)", "hsl(225 100% 28%)"],
  },
  {
    id: "yellow",
    label: "Gelb auf Schwarz",
    description: "Maximale Lesbarkeit bei Sehbeeinträchtigung",
    className: "presentation-theme-yellow presentation-accessible",
    swatches: ["hsl(0 0% 0%)", "hsl(55 100% 55%)", "hsl(0 0% 100%)"],
  },
  {
    id: "colorblind",
    label: "Farbenblind: Blau/Orange",
    description: "Ohne Rot-Grün-Unterscheidung lesbar",
    className: "presentation-theme-colorblind",
    swatches: ["hsl(210 40% 99%)", "hsl(217 85% 32%)", "hsl(25 95% 32%)"],
  },
] as const;

export type PresentationThemeId = (typeof PRESENTATION_THEMES)[number]["id"];

export function isPresentationThemeId(value: string): value is PresentationThemeId {
  return PRESENTATION_THEMES.some((theme) => theme.id === value);
}

export function loadPresentationTheme(): PresentationThemeId {
  try {
    const saved = window.localStorage.getItem(PRESENTATION_THEME_STORAGE_KEY);
    if (saved && isPresentationThemeId(saved)) return saved;
  } catch {
    // The appearance menu still works when browser storage is unavailable.
  }

  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function savePresentationTheme(theme: PresentationThemeId) {
  try {
    window.localStorage.setItem(PRESENTATION_THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage restrictions; the selected theme remains active for this view.
  }
}
