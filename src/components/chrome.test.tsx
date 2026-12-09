import { fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialTheme, saveTheme } from '../lib/theme';
import type { FoldView } from '../lib/view';
import { BlockTabs } from './BlockTabs';
import { Fold } from './Fold';
import { Footer } from './Footer';
import { Header } from './Header';
import { JumpButtons } from './JumpButtons';
import { NowBox } from './NowBox';
import { StaleBanner } from './StaleBanner';

const wed = new Date('2026-12-09T23:12:00Z'); // 6:12 PM in New York
const fold: FoldView = { id: 'f', what: 'Max Monday', when: 'Mon Dec 14', sections: [], open: true };

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  vi.restoreAllMocks();
});

describe('theme', () => {
  it('follows the saved value, else the system', () => {
    expect(initialTheme(null, true)).toBe('dark');
    expect(initialTheme(null, false)).toBe('light');
    expect(initialTheme('light', true)).toBe('light');
    expect(initialTheme('bogus', true)).toBe('dark');
  });
  it('saveTheme writes storage and the data attribute', () => {
    saveTheme('dark');
    expect(localStorage.getItem('pgo-hundo-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
  it('saveTheme still applies the theme when storage is blocked', () => {
    document.documentElement.dataset.theme = 'light';
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    saveTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});

describe('Header', () => {
  it('shows the clock and the right toggle copy, and calls onToggle', () => {
    const onToggle = vi.fn();
    const { container, rerender } = render(<Header now={wed} theme="light" onToggle={onToggle} />);
    expect(container.textContent).toContain('Wed 6:12 PM');
    fireEvent.click(screen.getByRole('button', { name: '☾ Dark' }));
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(<Header now={wed} theme="dark" onToggle={onToggle} />);
    expect(screen.getByRole('button', { name: '☀ Light' })).toBeTruthy();
  });
});

describe('NowBox', () => {
  it('renders each banner kind', () => {
    const t = (b: Parameters<typeof NowBox>[0]['banner']) => render(<NowBox banner={b} />).container.textContent;
    expect(t({ kind: 'event', event: 'Raid Hour', until: '7:00 PM' })).toBe('Raid Hour ends at 7:00 PM');
    expect(t({ kind: 'featured', event: 'GO Tour', focus: 'Mega Lucario', until: '5:00 PM' })).toBe(
      'GO Tour Mega Lucario until 5:00 PM',
    );
    expect(t({ kind: 'rotation', at: 'Tue Dec 15, 10:00 PM' })).toBe('Raids change Tue Dec 15, 10:00 PM');
    expect(t({ kind: 'none' })).toBe('');
  });
});

describe('Fold', () => {
  it('renders both pill words and honors open', () => {
    const { container, rerender } = render(<Fold fold={fold} />);
    const d = container.querySelector('details')!;
    expect(d.open).toBe(true);
    expect(d.querySelector('summary')!.textContent).toMatch(/Show.*Hide|Hide.*Show/);
    expect(d.textContent).toContain('Max Monday');
    rerender(<Fold fold={{ ...fold, open: false }} />);
    expect(container.querySelector('details')!.open).toBe(false);
  });
  it('stays closed after the user closes it and the page rerenders', () => {
    const { container, rerender } = render(<Fold fold={fold} />);
    const d = container.querySelector('details')!;
    fireEvent.click(d.querySelector('summary')!);
    expect(d.open).toBe(false);
    rerender(<Fold fold={{ ...fold }} />);
    expect(container.querySelector('details')).toBe(d);
    expect(d.open).toBe(false);
  });
});

describe('BlockTabs', () => {
  const tabs = {
    eventId: 'e', label: 'Mega raid schedule', liveId: 'b',
    items: [
      { id: 'a', label: 'Pidgeot', time: '11 AM to 12 PM', state: 'past' as const },
      { id: 'b', label: 'Garchomp', time: '12 to 1 PM', state: 'now' as const },
    ],
  };
  it('presses the selected tab, tags Now once, and selects on click', () => {
    const onSelect = vi.fn();
    const { container } = render(<BlockTabs tabs={tabs} selected="a" onSelect={onSelect} />);
    expect(screen.getByRole('button', { name: /Pidgeot/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Garchomp/ }).getAttribute('aria-pressed')).toBe('false');
    expect(container.textContent!.match(/Now/g)).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Garchomp/ }).textContent).toContain('Now');
    fireEvent.click(screen.getByRole('button', { name: /Garchomp/ }));
    expect(onSelect).toHaveBeenCalledWith('b');
  });
  it('scrolls the selected tab into view on mount', () => {
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView');
    render(<BlockTabs tabs={tabs} selected="b" onSelect={() => {}} />);
    expect(spy).toHaveBeenCalled();
    expect((spy.mock.contexts[0] as HTMLElement).textContent).toContain('Garchomp');
    spy.mockRestore();
  });
});

describe('JumpButtons', () => {
  it('scrolls to the section', () => {
    document.body.innerHTML = '<h4 id="x-1">Hi</h4>';
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView');
    render(<JumpButtons jump={[{ sectionId: 'x-1', label: '5-star' }]} />);
    fireEvent.click(screen.getByRole('button', { name: '5-star' }));
    expect(spy.mock.contexts[0]).toBe(document.getElementById('x-1'));
    spy.mockRestore();
  });
});

describe('StaleBanner and Footer', () => {
  const at = new Date('2026-12-10T17:17:00Z');
  it('stale copy', () => {
    expect(render(<StaleBanner updatedAt={at} />).container.textContent).toBe(
      'This data may be out of date. Last updated Thu Dec 10, 12:17 PM.',
    );
  });
  it('footer credits and disclaimer', () => {
    const t = render(<Footer updatedAt={at} />).container.textContent!;
    expect(t).toContain('Data updated Thu Dec 10, 12:17 PM');
    expect(t).toContain('Events from ScrapedDuck and LeekDuck.com. Stats from pokemon-go-api and PvPoke. Sprites from PokeAPI.');
    expect(t).toContain('Not affiliated with Scopely, Nintendo, or The Pokémon Company.');
    expect(t).not.toContain('Niantic');
  });
});
