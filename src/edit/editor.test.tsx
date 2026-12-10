import { fireEvent, render, screen } from '@testing-library/preact';
import type { Parsed } from '../../pipeline/normalize';
import type { Overrides } from '../data/overrides';
import type { Boss } from '../data/schema';
import { BossEditor } from './BossEditor';
import { defaultUntil, type Change } from './changes';

const NOW = new Date(2026, 11, 10, 12, 0);
const REGI: Boss = {
  id: 'raid:5:REGIROCK:2026-12-12T10:00', battle: 'raid', tier: 5, shadow: false, max: null, form: 'REGIROCK', catchForm: 'REGIROCK',
  name: 'Regirock', catchName: null, sprite: 377, shiny: false, weather: ['sunny'],
  cp: { min: 1500, max: 1600, boostedMin: 1900, boostedMax: 2000 }, start: '2026-12-12T10:00', end: '2026-12-12T13:00',
  source: 'auto', eventIds: [], blockId: null, region: null, costume: null,
};
const ROTATION: Boss = { ...REGI, id: 'raid:5:REGIROCK:2026-12-10T03:17Z', start: '2026-12-10T03:17Z', end: null };
const MAX: Boss = { ...REGI, battle: 'max', cp: { min: null, max: 1200, boostedMin: null, boostedMax: null } };
const RAYQUAZA: Parsed = { key: 'RAYQUAZA', catchKey: 'RAYQUAZA', shadow: false, max: null, costume: null };

const open = (boss: Boss = REGI, entries: Overrides = [], bosses: Boss[] = [boss], keyOf: (n: string) => Parsed | null = () => RAYQUAZA) => {
  const onDone = vi.fn<(c: Change[] | null) => void>();
  render(<BossEditor boss={boss} entries={entries} bosses={bosses} now={NOW} keyOf={keyOf} onDone={onDone} />);
  return onDone;
};
const type = (label: string, value: string) => fireEvent.input(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const sent = (onDone: ReturnType<typeof open>) => onDone.mock.calls[0][0]!;

describe('BossEditor', () => {
  it('prefills the fields and focuses the first one', () => {
    open();
    expect(screen.getByLabelText('Pokémon')).toHaveValue('Regirock');
    expect(screen.getByLabelText('Tier')).toHaveValue('5');
    expect(screen.getByLabelText('Shiny available')).not.toBeChecked();
    expect(screen.getByLabelText('Starts')).toHaveValue('2026-12-12T10:00');
    expect(screen.getByLabelText('Ends')).toHaveValue('2026-12-12T13:00');
    expect(screen.getByLabelText('Keep this fix until')).toHaveValue('2026-12-13T13:00');
    expect(screen.getByLabelText('Pokémon')).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Keep changes' })).toBeDisabled();
  });

  it('sends only shiny when shiny is toggled', () => {
    const onDone = open();
    fireEvent.click(screen.getByLabelText('Shiny available'));
    click('Keep changes');
    expect(sent(onDone)).toEqual([{ kind: 'edit', bossId: REGI.id, set: { shiny: true }, until: '2026-12-13T13:00', label: 'Edit Regirock' }]);
  });

  it('moves until to the new end plus a day when Ends moves out a week', () => {
    const onDone = open();
    type('Ends', '2026-12-19T13:00');
    click('Keep changes');
    const [c] = sent(onDone);
    expect(c).toMatchObject({ kind: 'edit', set: { end: '2026-12-19T13:00' }, until: '2026-12-20T13:00' });
  });

  it('sends form and catchForm for a Pokémon change', () => {
    const onDone = open();
    type('Pokémon', 'Rayquaza');
    click('Keep changes');
    expect(sent(onDone)[0]).toMatchObject({ set: { form: 'RAYQUAZA', catchForm: 'RAYQUAZA' } });
  });

  it('rejects a Pokémon the site does not know', () => {
    open(REGI, [], [REGI], () => null);
    type('Pokémon', 'Rayquaz');
    expect(screen.getByText(/isn't a Pokémon this site knows/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep changes' })).toBeDisabled();
  });

  it('validates the dates and CP numbers inline', () => {
    open();
    type('Ends', '2026-12-12T09:00');
    expect(screen.getByText('Ends must be after it starts.')).toBeInTheDocument();
    type('Ends', '2026-12-19T13:00');
    type('Keep this fix until', '2026-12-18T13:00');
    expect(screen.getByText('Keep this fix until must be on or after the new end.')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Override CP'));
    type('Hundo', '5');
    expect(screen.getByText('CP numbers are whole numbers of 10 or more, and each lowest is at most its hundo.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep changes' })).toBeDisabled();
  });

  it('sends a cp override, with a blank lowest as none', () => {
    const onDone = open();
    fireEvent.click(screen.getByLabelText('Override CP'));
    type('Hundo', '1700');
    type('Lowest', '');
    click('Keep changes');
    expect(sent(onDone)[0]).toMatchObject({ set: { cp: { min: null, max: 1700, boostedMin: 1900, boostedMax: 2000 } } });
  });

  it('keeps Keep changes disabled when Override CP is opened and left alone', () => {
    open();
    fireEvent.click(screen.getByLabelText('Override CP'));
    expect(screen.getByRole('button', { name: 'Keep changes' })).toBeDisabled();
  });

  it('treats blank weather CP fields as none on a raid', () => {
    const onDone = open({ ...REGI, cp: { min: null, max: 1600, boostedMin: null, boostedMax: null } });
    fireEvent.click(screen.getByLabelText('Override CP'));
    type('Hundo', '1700');
    expect(screen.queryByRole('alert')).toBeNull();
    click('Keep changes');
    expect(sent(onDone)[0]).toMatchObject({ set: { cp: { min: null, max: 1700, boostedMin: null, boostedMax: null } } });
  });

  it('hides the weather CP pair for a Max Battle', () => {
    open(MAX);
    fireEvent.click(screen.getByLabelText('Override CP'));
    expect(screen.getByLabelText('Hundo')).toBeInTheDocument();
    expect(screen.queryByLabelText('Weather hundo')).toBeNull();
    expect(screen.queryByLabelText('Weather lowest')).toBeNull();
  });

  it('disables an undated boss, shows its start as text, and never marks it changed', () => {
    const onDone = open(ROTATION);
    for (const l of ['Pokémon', 'Starts', 'Ends']) expect(screen.getByLabelText(l)).toBeDisabled();
    expect(screen.getByLabelText('Starts')).toHaveValue('2026-12-10T03:17Z');
    expect(screen.getByText(/comes from the current rotation, so its Pokémon and dates can't change here\. To replace it, remove it and add the right one\./)).toBeInTheDocument();
    expect(screen.getByLabelText('Keep this fix until')).toHaveValue(defaultUntil(ROTATION, NOW));
    expect(screen.getByLabelText('Keep this fix until')).toHaveValue('2026-12-17T12:00');
    expect(screen.getByRole('button', { name: 'Keep changes' })).toBeDisabled();
    click('Cancel');
    expect(onDone).toHaveBeenCalledWith(null);
  });

  it('sends null on Escape', () => {
    const onDone = open();
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(onDone).toHaveBeenCalledWith(null);
  });

  it('sends remove', () => {
    const onDone = open();
    click('Remove from site');
    expect(sent(onDone)).toEqual([{ kind: 'remove', bossId: REGI.id, until: '2026-12-13T13:00', label: 'Remove Regirock' }]);
  });

  it('returns focus to the opener on close', () => {
    const b = document.createElement('button');
    document.body.append(b);
    b.focus();
    const { unmount } = render(<BossEditor boss={REGI} entries={[]} bosses={[REGI]} now={NOW} keyOf={() => null} onDone={() => {}} />);
    unmount();
    expect(b).toHaveFocus();
    b.remove();
  });

  describe('Reset to source', () => {
    const fix: Overrides = [{ action: 'edit', boss: REGI.id, set: { shiny: true }, until: '2026-12-13T13:00' }];
    const day2: Boss = { ...REGI, id: 'raid:5:RAYQUAZA:2026-12-13T10:00', form: 'RAYQUAZA', start: '2026-12-13T10:00', end: '2026-12-13T13:00', source: 'override' };
    const day1: Boss = { ...day2, id: 'raid:5:RAYQUAZA:2026-12-12T10:00', start: '2026-12-12T10:00', end: '2026-12-12T13:00' };
    const add: Overrides = [{ action: 'add', boss: 'Rayquaza', battle: 'raid', tier: 5, start: '2026-12-12T10:00', end: '2026-12-13T13:00', shiny: false }];

    it('is absent on an untouched boss', () => {
      open();
      expect(screen.queryByRole('button', { name: /Reset to source/ })).toBeNull();
    });

    it('sends a delete per entry', () => {
      const onDone = open(REGI, fix);
      click('Reset to source');
      expect(sent(onDone)).toEqual([{ kind: 'delete', entry: fix[0], label: 'Reset Regirock' }]);
    });

    it('names the other days an add covers', () => {
      const onDone = open(day1, add, [day1, day2]);
      click('Reset to source (also removes 1 other day)');
      expect(sent(onDone)).toMatchObject([{ kind: 'delete', entry: add[0] }]);
    });

    it('waits for the Pokédex on an added boss, since its own add only matches by name', () => {
      const loading = { names: null, failed: false, retry: () => {} };
      render(<BossEditor boss={day1} entries={add} bosses={[day1]} now={NOW} keyOf={() => RAYQUAZA} picker={loading} onDone={vi.fn()} />);
      expect(screen.getByRole('button', { name: /Reset to source/ })).toBeDisabled();
    });
  });
});
