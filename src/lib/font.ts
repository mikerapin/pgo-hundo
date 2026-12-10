export type Font = 'digital' | 'clean';
export const FONT_KEY = 'pgo-hundo-font';

// Same rule as the inline script in index.html: Digital unless Clean was saved.
export const initialFont = (saved: string | null): Font => (saved === 'clean' ? 'clean' : 'digital');

export function saveFont(f: Font): void {
  try {
    localStorage.setItem(FONT_KEY, f);
  } catch {
    // Storage can be blocked (private mode); the attribute still applies for this visit.
  }
  document.documentElement.dataset.font = f;
}
