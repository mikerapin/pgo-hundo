export type Theme = 'light' | 'dark';
export const THEME_KEY = 'pgo-hundo-theme';

// Same rule as the inline script in index.html: a valid saved value wins, else the system.
export const initialTheme = (saved: string | null, prefersDark: boolean): Theme =>
  saved === 'light' || saved === 'dark' ? saved : prefersDark ? 'dark' : 'light';

export function saveTheme(t: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    // Storage can be blocked (private mode); the attribute still applies for this visit.
  }
  document.documentElement.dataset.theme = t;
}
