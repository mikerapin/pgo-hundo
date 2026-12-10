import logo from '../assets/logo-med.png';
import { fmtClock, fmtWeekday } from '../lib/time';
import type { Theme } from '../lib/theme';

export function Header({ now, theme, onToggle }: { now: Date; theme: Theme; onToggle: () => void }) {
  return (
    <header class="top">
      <img src={logo} alt="PGo Hundo" />
      <p class="tagline">See the current hundos!</p>
      <div class="right">
        <span class="clock digits">
          {fmtWeekday(now, 'short')} {fmtClock(now)}
        </span>
        <button type="button" class="toggle" onClick={onToggle}>
          {theme === 'dark' ? '☀ Light' : '☾ Dark'}
        </button>
      </div>
    </header>
  );
}
