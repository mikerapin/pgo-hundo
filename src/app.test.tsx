import { act, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App, Boundary } from './App';
import type { BossesFile } from './data/schema';
import { dataUrl, loadBosses } from './lib/data';
import { useBosses } from './lib/hooks';
import { loadFixture } from './test/loadFixture';

const reply = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body }) as Response;
const serve = (name: string) => {
  const f = vi.fn(async (_url: string, _init?: RequestInit) => reply(loadFixture(name)));
  vi.stubGlobal('fetch', f);
  return f;
};
const open = (search: string) => history.replaceState(null, '', `/${search}`);
const page = () => document.body.textContent ?? '';
const sections = () => [...document.querySelectorAll('section')].map((s) => s.textContent).join(' ');
const pressed = () => document.querySelector('.tab[aria-pressed="true"] .t')?.textContent;
const tab = (name: RegExp) => screen.getByRole('button', { name });
const showPage = (state: DocumentVisibilityState = 'visible') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
};
// Under fake timers: run timers up to `ms` and let promises settle, inside act so renders and effects flush.
const settle = (ms = 0) => act(async () => {
  await vi.advanceTimersByTimeAsync(ms);
});

beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'visibilityState');
  open('');
});

describe('dataUrl', () => {
  it('serves a named fixture, else the live data, and warns when it refuses a name', () => {
    expect(dataUrl('?fixture=go-fest-2026-sunday', '/b/')).toBe('/b/fixtures/go-fest-2026-sunday.json');
    expect(dataUrl('', '/b/')).toBe('/b/data/bosses.json');
    expect(console.warn).not.toHaveBeenCalled();
    expect(dataUrl('?fixture=../x', '/b/')).toBe('/b/data/bosses.json');
    expect(console.warn).toHaveBeenCalledTimes(1);
  });
});

describe('loadBosses', () => {
  it('skips the cache, gives up after 15 s, and rejects an HTTP error or JSON the schema refuses', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const f = vi.fn()
      .mockResolvedValueOnce(reply(loadFixture('normal-day')))
      .mockResolvedValueOnce(reply(loadFixture('normal-day'), false))
      .mockResolvedValueOnce(reply({ bosses: 'nope' }));
    vi.stubGlobal('fetch', f);
    expect((await loadBosses('/d.json')).bosses).toHaveLength(14);
    expect(timeout).toHaveBeenCalledWith(15_000);
    expect(f).toHaveBeenCalledWith('/d.json', { cache: 'no-cache', signal: timeout.mock.results[0].value });
    await expect(loadBosses('/d.json')).rejects.toThrow();
    await expect(loadBosses('/d.json')).rejects.toThrow();
  });
});

describe('useBosses', () => {
  function Probe() {
    const { data, error } = useBosses('/d.json');
    return <p>{`${data?.updatedAt ?? 'none'} ${error}`}</p>;
  }

  it('keeps the first data when a refetch fails or is refused', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(reply(loadFixture('normal-day')))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(reply({ bosses: 'nope' }));
    vi.stubGlobal('fetch', f);
    const { container } = render(<Probe />);
    await waitFor(() => expect(container.textContent).toBe('2026-12-09T20:17:00Z false'));
    for (const calls of [2, 3]) {
      await act(async () => {
        showPage();
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(f).toHaveBeenCalledTimes(calls);
      expect(container.textContent).toBe('2026-12-09T20:17:00Z false');
    }
  });

  it('refetches every 15 minutes', async () => {
    vi.useFakeTimers();
    const f = serve('normal-day');
    render(<Probe />);
    await settle();
    await settle(15 * 60_000 - 1);
    expect(f).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe('App', () => {
  it('shows the error copy when the first load fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<App />);
    expect(await screen.findByText("Couldn't load raid data. Check your connection, then reload the page.")).toBeTruthy();
    expect(screen.queryByText('Loading raid data.')).toBeNull();
  });

  it('says it is loading until the first data arrives', async () => {
    let arrive!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => (arrive = r))));
    render(<App />);
    expect(screen.getByText('Loading raid data.')).toBeTruthy();
    arrive(reply(loadFixture('normal-day')));
    await waitFor(() => expect(screen.queryByText('Loading raid data.')).toBeNull());
    expect(screen.getByPlaceholderText('Search...')).toBeTruthy();
  });

  it('warns once about each URL parameter it refuses', async () => {
    open('?fixture=Normal_Day&now=2026-13-45T06:00');
    serve('normal-day');
    render(<App />);
    await screen.findByPlaceholderText('Search...');
    const said = (param: string) => vi.mocked(console.warn).mock.calls.filter((c) => String(c[0]).includes(param)).length;
    expect([said('?fixture='), said('?now=')]).toEqual([1, 1]);
  });

  it('falls back to the error copy when rendering throws', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Boom = () => {
      throw new Error('boom');
    };
    render(<Boundary><Boom /></Boundary>);
    expect(screen.getByRole('alert').textContent).toBe("Couldn't load raid data. Check your connection, then reload the page.");
    expect(err).toHaveBeenCalled();
  });

  it('catches up at once when the page becomes visible again', async () => {
    vi.useFakeTimers();
    open('?fixture=normal-day&now=2026-12-09T18:12');
    const f = serve('normal-day');
    render(<App />);
    await settle();
    const clock = () => document.querySelector('.clock')?.textContent;
    expect(clock()).toBe('Wed 6:12 PM');
    expect(f).toHaveBeenCalledWith('/fixtures/normal-day.json', { cache: 'no-cache', signal: expect.any(AbortSignal) });
    // The phone sleeps for 30 minutes: the clock moves, but no timer has run.
    vi.setSystemTime(Date.now() + 30 * 60_000);
    await act(async () => showPage('hidden'));
    await settle();
    expect([clock(), f.mock.calls.length]).toEqual(['Wed 6:12 PM', 1]);
    await act(async () => showPage());
    await settle();
    expect(clock()).toBe('Wed 6:42 PM');
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('moves the pressed tab and the list together at the block boundary', async () => {
    vi.useFakeTimers();
    open('?fixture=go-tour-kalos&now=2026-02-28T13:59');
    serve('go-tour-kalos');
    render(<App />);
    await settle();
    expect(pressed()).toBe('1 to 2 PM');
    expect(page()).not.toContain('Mega Kangaskhan');
    await settle(60_000);
    expect(pressed()).toBe('2 to 3 PM');
    expect(page()).toContain('Mega Kangaskhan');
  });

  it('ticks on the minute, not a minute after the page opened', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 28, 13, 59, 30));
    open('?fixture=go-tour-kalos');
    serve('go-tour-kalos');
    render(<App />);
    await settle();
    expect(pressed()).toBe('1 to 2 PM');
    await settle(30_000);
    expect(pressed()).toBe('2 to 3 PM');
  });

  it('filters by name', async () => {
    open('?fixture=normal-day&now=2026-12-09T18:12');
    serve('normal-day');
    render(<App />);
    await waitFor(() => expect(document.querySelector('.now')?.textContent).toBe('Raid Hour ends at 7:00 PM'));
    expect(page()).toContain('Regidrago');
    fireEvent.input(screen.getByPlaceholderText('Search...'), { target: { value: 'latias' } });
    expect(page()).toContain('Latias');
    expect(page()).not.toContain('Regidrago');
  });

  it("finds a boss in another of today's blocks, and says when nothing matches", async () => {
    open('?fixture=go-tour-kalos&now=2026-02-28T13:20');
    serve('go-tour-kalos');
    render(<App />);
    const search = await screen.findByPlaceholderText('Search...');
    fireEvent.input(search, { target: { value: 'kangaskhan' } });
    const fold = document.querySelector<HTMLDetailsElement>('details.fold')!;
    expect(fold.querySelector('summary')!.textContent).toContain('KangaskhanStarts at 2:00 PM');
    expect(fold.open).toBe(true);
    expect(fold.querySelector('section')!.textContent).toContain('Mega Kangaskhan');
    expect(page()).not.toContain('No bosses match');
    fireEvent.input(search, { target: { value: ' zzz ' } });
    expect(screen.getByText('No bosses match "zzz".')).toBeTruthy();
    expect(document.querySelectorAll('section, details')).toHaveLength(0);
  });

  it('says nothing is live, then shows the first coming-up fold', async () => {
    open('?fixture=normal-day&now=2026-12-09T05:00');
    serve('normal-day');
    render(<App />);
    const msg = await screen.findByText('Nothing is live right now.');
    const firstFold = document.querySelector('details.fold')!;
    expect(firstFold.textContent).toContain('Raid Hour');
    expect(msg.compareDocumentPosition(firstFold) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('App: fonts', () => {
  afterEach(() => {
    delete document.documentElement.dataset.font;
  });
  it('switches to Clean and back, and remembers each choice', async () => {
    open('?fixture=normal-day&now=2026-12-09T18:12');
    serve('normal-day');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Aa Clean' }));
    expect(document.documentElement.dataset.font).toBe('clean');
    expect(localStorage.getItem('pgo-hundo-font')).toBe('clean');
    fireEvent.click(screen.getByRole('button', { name: 'Aa Digital' }));
    expect(document.documentElement.dataset.font).toBe('digital');
    expect(localStorage.getItem('pgo-hundo-font')).toBe('digital');
  });
  it('starts from the font the head script applied', () => {
    document.documentElement.dataset.font = 'clean';
    serve('normal-day');
    render(<App />);
    expect(screen.getByRole('button', { name: 'Aa Digital' })).toBeTruthy();
  });
});

describe('App: picking a block', () => {
  it('previews a picked block under its status, and the jump buttons follow it', async () => {
    open('?fixture=go-tour-kalos&now=2026-02-28T13:30');
    serve('go-tour-kalos');
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Latias/ }));
    expect(pressed()).toBe('5 to 6 PM');
    const note = screen.getByText('Starts at 5:00 PM. Not live yet.');
    expect(note.nextElementSibling?.querySelector('h4')?.id).toBe('preview-mega-raid');
    expect(sections()).toContain('Mega Latias');
    expect(sections()).not.toContain('Mega Gardevoir');
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView');
    fireEvent.click(screen.getByRole('button', { name: 'Mega' }));
    expect((spy.mock.contexts[0] as Element | undefined)?.id).toBe('preview-mega-raid');
  });

  it('lets go of a picked block when a search is typed, so its status never sits over other bosses', async () => {
    open('?fixture=go-tour-kalos&now=2026-02-28T13:30');
    serve('go-tour-kalos');
    render(<App />);
    await screen.findByRole('button', { name: /^Latias/ });
    for (const [q, boss] of [['dragonite', 'Mega Dragonite'], ['gardevoir', 'Mega Gardevoir']]) {
      fireEvent.click(tab(/^Latias/));
      expect(page()).toContain('Not live yet');
      fireEvent.input(screen.getByPlaceholderText('Search...'), { target: { value: q } });
      expect(page()).not.toContain('Not live yet');
      expect(sections()).toContain(boss);
      expect(pressed()).toBe('1 to 2 PM');
    }
  });

  it('clears the search when a block is picked', async () => {
    open('?fixture=go-tour-kalos&now=2026-02-28T13:30');
    serve('go-tour-kalos');
    render(<App />);
    await screen.findByRole('button', { name: /^Latias/ });
    const search = screen.getByPlaceholderText<HTMLInputElement>('Search...');
    fireEvent.input(search, { target: { value: 'dragonite' } });
    fireEvent.click(tab(/^Latias/));
    expect(search.value).toBe('');
    const note = screen.getByText('Starts at 5:00 PM. Not live yet.');
    expect(note.nextElementSibling?.querySelector('h4')?.id).toBe('preview-mega-raid');
  });

  it('follows the live block again after the live tab is picked', async () => {
    vi.useFakeTimers();
    open('?fixture=go-tour-kalos&now=2026-02-28T13:59');
    serve('go-tour-kalos');
    render(<App />);
    await settle();
    fireEvent.click(tab(/^Latias/));
    fireEvent.click(tab(/^Gardevoir, Gallade/));
    await settle(60_000);
    expect(pressed()).toBe('2 to 3 PM');
    expect(page()).not.toContain('No longer live');
  });

  it('lets go of a picked block once it goes live', async () => {
    vi.useFakeTimers();
    open('?fixture=go-tour-kalos&now=2026-02-28T13:59');
    serve('go-tour-kalos');
    render(<App />);
    await settle();
    fireEvent.click(tab(/^Kangaskhan/));
    expect(pressed()).toBe('2 to 3 PM');
    await settle(60_000);
    await settle(60 * 60_000);
    expect(pressed()).toBe('3 to 4 PM');
    expect(page()).not.toContain('No longer live');
  });

  it('forgets a picked block that drops out of the data', async () => {
    open('?fixture=go-tour-kalos&now=2026-02-28T13:30');
    const full = loadFixture('go-tour-kalos');
    const gone = 'go-tour-kalos-sat-h17';
    const without: BossesFile = {
      ...full,
      events: full.events.map((e) => ({ ...e, blocks: e.blocks.filter((b) => b.id !== gone) })),
      bosses: full.bosses.filter((b) => b.blockId !== gone),
    };
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(reply(full))
      .mockResolvedValueOnce(reply(without))
      .mockResolvedValue(reply(full)));
    const refetch = () => act(async () => {
      showPage();
      await new Promise((r) => setTimeout(r, 0));
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Latias/ }));
    expect(pressed()).toBe('5 to 6 PM');
    await refetch();
    expect(screen.queryByRole('button', { name: /^Latias/ })).toBeNull();
    expect(pressed()).toBe('1 to 2 PM');
    expect(sections()).toContain('Mega Gardevoir');
    await refetch();
    expect(tab(/^Latias/)).toBeTruthy();
    expect(pressed()).toBe('1 to 2 PM');
    expect(page()).not.toContain('Not live yet');
  });
});
