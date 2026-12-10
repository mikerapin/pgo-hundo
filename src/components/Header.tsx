import logo from '../assets/logo-med.png';
import type { Font } from '../lib/font';
import { fmtClock, fmtWeekday } from '../lib/time';
import type { Theme } from '../lib/theme';

type Props = { now: Date; theme: Theme; onToggle: () => void; font: Font; onFont: () => void };

export function Header({ now, theme, onToggle, font, onFont }: Props) {
  return (
    <header class="top">
      <img src={logo} alt="PGo Hundo" />
      <p class="tagline">See the current hundos!</p>
      <div class="right">
        <span class="clock digits">
          {fmtWeekday(now, 'short')} {fmtClock(now)}
        </span>
        <div class="btns">
          <button type="button" class="toggle font-toggle" onClick={onFont}>
            {font === 'clean' ? 'Aa Digital' : 'Aa Clean'}
          </button>
          <button type="button" class="toggle" onClick={onToggle}>
            {theme === 'dark' ? '☀ Light' : '☾ Dark'}
          </button>
        </div>
      </div>
    </header>
  );
}
