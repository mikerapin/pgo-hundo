import { fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialFont, saveFont } from '../lib/font';
import { initialTheme, saveTheme } from '../lib/theme';
import { loadFixture } from '../test/loadFixture';
import type { FoldView } from '../lib/view';
import { BlockTabs } from './BlockTabs';
import { Fold } from './Fold';
import { Footer } from './Footer';
import { Header } from './Header';
import { JumpButtons } from './JumpButtons';
import { NowBox } from './NowBox';
import { StaleBanner } from './StaleBanner';

const wed = new Date('2026-12-09T23:12:00Z'); // 6:12 PM in New York
const closed: FoldView = { id: 'f', what: 'Max Monday', when: 'Mon Dec 14', sections: [] };
const fold: FoldView = { ...closed, open: true };

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.font;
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

describe('font', () => {
  it('is Digital unless Clean was saved', () => {
    expect(initialFont(null)).toBe('digital');
    expect(initialFont('clean')).toBe('clean');
    expect(initialFont('bogus')).toBe('digital');
  });
  it('saveFont writes storage and the data attribute', () => {
    saveFont('clean');
    expect(localStorage.getItem('pgo-hundo-font')).toBe('clean');
    expect(document.documentElement.dataset.font).toBe('clean');
  });
  it('saveFont still applies the font when storage is blocked', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    saveFont('clean');
    expect(document.documentElement.dataset.font).toBe('clean');
  });
});

describe('Header', () => {
  it('shows the clock and the right toggle copy, and calls onToggle', () => {
    const onToggle = vi.fn();
    const { container, rerender } = render(<Header now={wed} theme="light" onToggle={onToggle} font="digital" onFont={() => {}} />);
    expect(container.textContent).toContain('Wed 6:12 PM');
    expect(screen.getByText('See the current hundos!')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '☾ Dark' }));
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(<Header now={wed} theme="dark" onToggle={onToggle} font="digital" onFont={() => {}} />);
    expect(screen.getByRole('button', { name: '☀ Light' })).toBeTruthy();
  });
  it('puts the font toggle beside the theme toggle, naming the font it switches to', () => {
    const onFont = vi.fn();
    const { rerender } = render(<Header now={wed} theme="light" onToggle={() => {}} font="digital" onFont={onFont} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Aa Clean', '☾ Dark']);
    expect(buttons[0].parentElement).toBe(buttons[1].parentElement);
    fireEvent.click(buttons[0]);
    expect(onFont).toHaveBeenCalledTimes(1);
    rerender(<Header now={wed} theme="light" onToggle={() => {}} font="clean" onFont={onFont} />);
    expect(screen.getByRole('button', { name: 'Aa Digital' })).toBeTruthy();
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
  it('says when a featured event has no bosses yet', () => {
    const { container } = render(<NowBox banner={{ kind: 'event', event: 'Max Battle Day', until: '5:00 PM', tba: true }} />);
    expect(container.textContent).toBe('Max Battle Day: full details not announced yet. Ends at 5:00 PM.');
  });
});

describe('Fold', () => {
  it('renders both pill words, starts closed, and opens for a search match', () => {
    const { container, rerender } = render(<Fold fold={closed} />);
    const d = container.querySelector('details')!;
    expect(d.open).toBe(false);
    expect(d.querySelector('summary')!.textContent).toMatch(/Show.*Hide|Hide.*Show/);
    expect(d.textContent).toContain('Max Monday');
    rerender(<Fold fold={fold} />);
    expect(d.open).toBe(true);
  });
  it('leaves a fold the user opened open when a search that matched it is cleared', () => {
    const { container, rerender } = render(<Fold fold={closed} />);
    const d = container.querySelector('details')!;
    fireEvent.click(d.querySelector('summary')!);
    expect(d.open).toBe(true);
    rerender(<Fold fold={fold} />);
    rerender(<Fold fold={closed} />);
    expect(d.open).toBe(true);
  });
  it('says the bosses aren’t announced when an event fold has none, and only then', () => {
    const empty = render(<Fold fold={closed} />).container.querySelector('.inner')!;
    expect(empty.textContent).toBe('Full details not announced yet.');
    const boss = loadFixture('normal-day').bosses[0];
    const section = { id: 's', title: '5-star raid', span: null, bosses: [boss], compact: false, blockId: null };
    const full = render(<Fold fold={{ ...closed, sections: [section] }} />).container.querySelector('.inner')!;
    expect(full.textContent).not.toContain('announced');
    expect(full.textContent).toContain(boss.name);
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
  it('marks each tab past, now, or future, and keeps a past tab\'s text', () => {
    render(<BlockTabs tabs={tabs} selected="b" onSelect={() => {}} />);
    const past = screen.getByRole('button', { name: /Pidgeot/ });
    expect([past.dataset.state, screen.getByRole('button', { name: /Garchomp/ }).dataset.state]).toEqual(['past', 'now']);
    expect(past.textContent).toBe('Pidgeot11 AM to 12 PM');
  });
  it('scrolls the row, not the page, to center the pressed tab, and again when it changes', () => {
    const page = vi.spyOn(Element.prototype, 'scrollIntoView');
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      return this.textContent!.includes('Garchomp') ? 300 : 20;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(200);
    const left = vi.spyOn(Element.prototype, 'scrollLeft', 'set');
    const { rerender } = render(<BlockTabs tabs={tabs} selected="b" onSelect={() => {}} />);
    expect(left).toHaveBeenLastCalledWith(250);
    rerender(<BlockTabs tabs={tabs} selected="a" onSelect={() => {}} />);
    expect(left).toHaveBeenLastCalledWith(-30);
    expect(page).not.toHaveBeenCalled();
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
    expect(t).toContain('Last updated: Thu Dec 10, 12:17 PM');
    expect(t).toContain('Events from ScrapedDuck and LeekDuck.com. Stats from pokemon-go-api and PvPoke. Sprites from PokeAPI.');
    expect(t).toContain('Not affiliated with Scopely, Nintendo, or The Pokémon Company.');
    expect(t).not.toContain('Niantic');
  });
});
