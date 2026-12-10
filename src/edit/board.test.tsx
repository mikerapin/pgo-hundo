import { fireEvent, render, screen, within } from '@testing-library/preact';
import fest from '../../public/fixtures/go-fest-2026-sunday.json';
import type { Boss, BossesFile } from '../data/schema';
import type { Overrides } from '../data/overrides';
import type { Problem } from '../../pipeline/problems';
import { EditBoard } from './EditBoard';
import type { Change } from './changes';
import type { EditData } from './load';

const NOW = new Date(2026, 6, 12, 11, 0);
const board = fest as unknown as BossesFile;
const REGIROCK = 'raid:5:REGIROCK:2026-07-12T10:00';
const BEEDRILL = 'raid:mega:BEEDRILL_MEGA:2026-07-12T13:00';

const setup = (over: Partial<EditData> = {}, pending: Change[] = []) => {
  const cb = { onEdit: vi.fn(), onAdd: vi.fn(), onMatch: vi.fn(), onChange: vi.fn() };
  const data: EditData = { board, entries: [], problems: [], ...over };
  render(<EditBoard data={data} now={NOW} pending={pending} keyOf={() => null} {...cb} />);
  return cb;
};
const row = (id: string) => document.querySelector<HTMLElement>(`[data-boss-id="${id}"]`)!;
const edit = { kind: 'edit' as const, bossId: REGIROCK, set: { tier: 'mega' as const }, until: '2026-07-13T00:00', label: 'x' };
const tierEdit: Overrides = [{ action: 'edit', boss: REGIROCK, set: { tier: 'mega' }, until: '2026-07-13T00:00' }];
const prob = (id: string, message = 'First line.\nSecond line.'): Problem => ({ id, message });

describe('EditBoard rows', () => {
  it('gives every boss that has not ended exactly one row with one Edit button', () => {
    setup();
    const open = board.bosses.filter((b: Boss) => b.end === null || new Date(b.end) > NOW);
    expect(open.length).toBe(board.bosses.length);
    for (const b of open) {
      expect(document.querySelectorAll(`[data-boss-id="${b.id}"]`)).toHaveLength(1);
      expect(within(row(b.id)).getAllByRole('button', { name: 'Edit' })).toHaveLength(1);
    }
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(open.length);
  });

  it('shows no row for an ended boss', () => {
    const ended = { ...board.bosses[0], id: 'raid:5:OLD:2026-07-01T10:00', start: '2026-07-01T10:00', end: '2026-07-01T13:00' };
    setup({ board: { ...board, bosses: [...board.bosses, ended] } });
    expect(row(ended.id)).toBeNull();
  });

  it('puts a boss outside every view group in Everything else', () => {
    const later = { ...board.bosses[0], id: 'raid:5:LATER:2026-09-01T10:00', start: '2026-09-01T10:00', end: '2026-09-01T13:00', eventIds: [] };
    setup({ board: { ...board, bosses: [...board.bosses, later] } });
    expect(screen.getByText('Everything else')).toBeInTheDocument();
    expect(row(later.id)).not.toBeNull();
    expect(within(row(later.id)).getAllByRole('button', { name: 'Edit' })).toHaveLength(1);
  });

  it('shows the time span, or Rotation without an end', () => {
    const rot = { ...board.bosses[0], id: 'raid:5:ROT:2026-07-12T10:00', end: null };
    setup({ board: { ...board, bosses: [...board.bosses, rot] } });
    expect(within(row(REGIROCK)).getByText('10 AM to 1 PM')).toBeInTheDocument();
    expect(within(row(rot.id)).getByText('Rotation')).toBeInTheDocument();
  });

  it('shows From source by default, Your fix and ⚠ Check for a tier-edited boss, and Changed for a pending change', () => {
    setup({ entries: tierEdit, problems: [prob(`override:edit:${REGIROCK}`)] }, [edit]);
    expect(within(row(BEEDRILL)).getByText('From source')).toBeInTheDocument();
    expect(within(row(BEEDRILL)).queryByText('⚠ Check')).toBeNull();
    expect(within(row(BEEDRILL)).queryByText('Changed')).toBeNull();
    const r = within(row(REGIROCK));
    expect(r.getByText('Your fix')).toBeInTheDocument();
    expect(r.queryByText('From source')).toBeNull();
    expect(r.getByText('⚠ Check')).toBeInTheDocument();
    expect(r.getByText('Changed')).toBeInTheDocument();
  });

  it('shows Your fix for an override-sourced boss without entries', () => {
    const o = { ...board.bosses[0], source: 'override' as const };
    setup({ board: { ...board, bosses: [o, ...board.bosses.slice(1)] } });
    expect(within(row(o.id)).getByText('Your fix')).toBeInTheDocument();
  });

  it('ties an override problem to the boss its edit renames', () => {
    const renamed = 'raid:mega:REGIROCK:2026-07-12T10:00';
    const m = { ...board.bosses[0], id: renamed };
    setup({
      board: { ...board, bosses: [m, ...board.bosses.slice(1)] },
      entries: tierEdit,
      problems: [prob(`override:edit:${REGIROCK}:2`)],
    });
    expect(within(row(renamed)).getByText('⚠ Check')).toBeInTheDocument();
  });

  it('flags the bosses of a stats or sprite problem form', () => {
    setup({ problems: [prob('stats:REGICE'), prob('sprite:HEATRAN')] });
    expect(within(row('raid:5:REGICE:2026-07-12T10:00')).getByText('⚠ Check')).toBeInTheDocument();
    expect(within(row('raid:5:HEATRAN:2026-07-12T10:00')).getByText('⚠ Check')).toBeInTheDocument();
    expect(within(row(REGIROCK)).queryByText('⚠ Check')).toBeNull();
  });

  it('calls onEdit with the boss', () => {
    const cb = setup();
    fireEvent.click(within(row(REGIROCK)).getByRole('button', { name: 'Edit' }));
    expect(cb.onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: REGIROCK }));
  });
});

describe('EditBoard groups', () => {
  it('orders sections, block folds, folds, tomorrow, coming up, then Everything else', () => {
    const base = board.bosses[0];
    const boss = (id: string, start: string, end: string, eventIds: string[]): Boss =>
      ({ ...base, id, start, end, eventIds, blockId: null });
    const ev = board.events[0];
    const synthetic: BossesFile = {
      ...board,
      events: [
        ev,
        { ...ev, id: 'next-day', start: '2026-07-13T10:00', end: '2026-07-13T19:00', blocks: [] },
        { ...ev, id: 'soon', name: 'Soon Event', featured: false, start: '2026-07-20T10:00', end: '2026-07-20T19:00', blocks: [] },
      ],
      bosses: [
        ...board.bosses,
        boss('raid:5:OUTSIDE:2026-07-12T10:00', '2026-07-12T10:00', '2026-07-12T19:00', []),
        boss('raid:5:TOMORROW:2026-07-13T10:00', '2026-07-13T10:00', '2026-07-13T19:00', ['next-day']),
        boss('raid:5:SOON:2026-07-20T10:00', '2026-07-20T10:00', '2026-07-20T19:00', ['soon']),
        boss('raid:5:LATER:2026-09-01T10:00', '2026-09-01T10:00', '2026-09-01T19:00', []),
      ],
    };
    setup({ board: synthetic });
    const titles = [...document.querySelectorAll('details.fold > summary .what')].map((w) => w.firstChild!.textContent);
    expect(titles).toEqual([
      'Verdant Anomaly', 'Twilight Battlefield', 'Other raids', 'GO Fest 2026: Global, Monday', 'Soon Event: Mega Mewtwo Y', 'Everything else',
    ]);
    const first = document.querySelector('details.fold')!;
    expect(document.querySelector('.sections')!.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('Changed after a reset', () => {
  it('shows on a boss whose entry has a pending delete, and not on others', () => {
    const del: Change = { kind: 'delete', entry: { ...tierEdit[0] }, label: 'Delete' };
    setup({ entries: tierEdit }, [del]);
    expect(within(row(REGIROCK)).getByText('Changed')).toBeInTheDocument();
    expect(within(row(BEEDRILL)).queryByText('Changed')).toBeNull();
  });
});

describe('ProblemsPanel', () => {
  it('is hidden at zero and counts otherwise, with both lines', () => {
    setup();
    expect(screen.queryByText(/Open problems/)).toBeNull();
    document.body.innerHTML = '';
    setup({ problems: [prob('stale:x'), prob('source:y')] });
    expect(screen.getByText('Open problems (2)')).toBeInTheDocument();
    expect(screen.getAllByText('First line.')).toHaveLength(2);
    expect(screen.getAllByText('Second line.')).toHaveLength(2);
    // Only the open-problem panel has no actions for these kinds.
    expect(screen.queryByRole('button', { name: /Add bosses|Match|Show in/ })).toBeNull();
  });

  it('prefills Add bosses from the event for tba and tba-live', () => {
    const cb = setup({ problems: [prob('tba:go-fest-2026-sun'), prob('tba-live:go-fest-2026-sun')] });
    const [a, b] = screen.getAllByRole('button', { name: 'Add bosses' });
    const want = { event: board.events[0].name, start: '2026-07-12T10:00', end: '2026-07-12T19:00' };
    fireEvent.click(a);
    fireEvent.click(b);
    expect(cb.onAdd).toHaveBeenNthCalledWith(1, want);
    expect(cb.onAdd).toHaveBeenNthCalledWith(2, want);
  });

  it('calls onMatch with the raw name', () => {
    const cb = setup({ problems: [prob('name:Mr. Mimee')] });
    fireEvent.click(screen.getByRole('button', { name: 'Match to a Pokémon' }));
    expect(cb.onMatch).toHaveBeenCalledWith('Mr. Mimee');
  });

  it('offers Add a boss for tier and record problems', () => {
    const cb = setup({ problems: [prob('tier:7-star'), prob('record:x')] });
    const buttons = screen.getAllByRole('button', { name: /Add a boss$/ });
    // Two in the panel, one below the panels.
    expect(buttons).toHaveLength(3);
    fireEvent.click(buttons[0]);
    expect(cb.onAdd).toHaveBeenCalledWith();
  });

  it('edits the first boss with the form for stats and sprite problems', () => {
    const cb = setup({ problems: [prob('stats:REGICE')] });
    const panel = screen.getByText('Open problems (1)').closest('section')!;
    fireEvent.click(within(panel).getByRole('button', { name: 'Edit' }));
    expect(cb.onEdit).toHaveBeenCalledWith(expect.objectContaining({ form: 'REGICE' }));
  });

  it('opens Your fixes from an override problem', () => {
    setup({ entries: tierEdit, problems: [prob(`override:edit:${REGIROCK}`)] });
    const fixes = screen.getByText('Your fixes (1)').closest('details')!;
    expect(fixes.open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Show in your fixes' }));
    expect(fixes.open).toBe(true);
  });
});

describe('FixesPanel', () => {
  it('describes each entry with its problem line and sends delete', () => {
    const cb = setup({ entries: tierEdit, problems: [prob(`override:edit:${REGIROCK}`, 'It does nothing.\nFix it.')] });
    const fixes = screen.getByText('Your fixes (1)').closest('details')!;
    expect(within(fixes).getByText(/^Edit Regirock: Mega tier, until /)).toBeInTheDocument();
    expect(within(fixes).getByText('It does nothing.')).toBeInTheDocument();
    fireEvent.click(within(fixes).getByRole('button', { name: 'Delete' }));
    expect(cb.onChange).toHaveBeenCalledWith(expect.objectContaining({ kind: 'delete', entry: tierEdit[0] }));
  });

  it('is absent with no entries, and offers Add a boss below the panels', () => {
    const cb = setup();
    expect(screen.queryByText(/Your fixes/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '+ Add a boss' }));
    expect(cb.onAdd).toHaveBeenCalledWith();
  });
});
