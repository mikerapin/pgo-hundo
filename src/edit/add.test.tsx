import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { parseName } from '../../pipeline/normalize';
import type { PgEvent } from '../data/schema';
import real from '../../data/pokemon.json';
import { AddBoss } from './AddBoss';
import type { Change } from './changes';
import { keyOf as makeKeyOf, pickerNames, type Dex } from './dex';
import { MatchName } from './MatchName';
import { usePokedex } from './usePokedex';

// The page's one Pokédex source, feeding the dialog under test.
function Host({ loader, children }: { loader: () => Promise<Dex>; children: (p: ReturnType<typeof usePokedex>) => any }) {
  return children(usePokedex(loader, []));
}

const KEYS = ['SLOWBRO', 'SLOWBRO_MEGA', 'HO_OH', 'LAPRAS', 'LAPRAS_GIGANTAMAX', 'TORNADUS', 'TORNADUS_THERIAN', 'RAYQUAZA', 'ZORUA', 'ZORUA_HISUIAN'];
const DEX = Object.fromEntries(KEYS.map((k) => [k, (real as Dex)[k]])) as Dex;
const keyOf = makeKeyOf(DEX, {});
const dex = async () => DEX;
const EVENTS = [
  { id: 'a', name: 'Community Day', featured: true }, { id: 'b', name: 'Quiet Day', featured: false },
] as PgEvent[];

const type = (label: string, value: string) => fireEvent.input(screen.getByLabelText(label), { target: { value } });
const options = () => [...document.querySelectorAll('datalist option')].map((o) => o.getAttribute('value'));
const loaded = () => waitFor(() => expect(options().length).toBeGreaterThan(0));
const open = async (prefill?: { event?: string; start?: string; end?: string }) => {
  const onDone = vi.fn<(c: Change | null) => void>();
  render(<Host loader={dex}>{(p) => <AddBoss prefill={prefill} events={EVENTS} picker={p.picker} keyOf={p.keyOf} onDone={onDone} />}</Host>);
  await loaded();
  return onDone;
};
const fill = (name: string) => {
  type('Pokémon', name);
  type('Starts', '2026-12-12T10:00');
  type('Ends', '2026-12-12T13:00');
};
const add = (onDone: ReturnType<typeof vi.fn>) => {
  fireEvent.click(screen.getByRole('button', { name: 'Add boss' }));
  return onDone.mock.calls[0]?.[0] as Extract<Change, { kind: 'add' }> | undefined;
};

describe('pickerNames', () => {
  it('names every form so that it parses back to its key', () => {
    const names = pickerNames(DEX, {});
    expect(names.map((n) => n.name)).toEqual(expect.arrayContaining(['Mega Slowbro', 'Ho-Oh', 'Gigantamax Lapras']));
    expect(names.map((n) => n.key).sort()).toEqual([...KEYS].sort());
    for (const n of names) expect(parseName(n.name, DEX, {})?.key).toBe(n.key);
    expect(names.find((n) => n.key === 'TORNADUS_THERIAN')!.name).toBe('Tornadus (Therian Forme)');
  });
});

describe('AddBoss', () => {
  it('shows Loading Pokémon… until the list is ready', async () => {
    render(<Host loader={dex}>{(p) => <AddBoss events={EVENTS} picker={p.picker} keyOf={p.keyOf} onDone={vi.fn()} />}</Host>);
    expect(screen.getByText('Loading Pokémon…')).toBeInTheDocument();
    await loaded();
    expect(screen.queryByText('Loading Pokémon…')).toBeNull();
  });

  it('sends a Gigantamax battle with the Gigantamax form, at 6-star whatever tier was picked', async () => {
    const onDone = await open();
    fill('Lapras');
    fireEvent.change(screen.getByLabelText('Battle'), { target: { value: 'max' } });
    fireEvent.change(screen.getByLabelText('Tier'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Max type'), { target: { value: 'gigantamax' } });
    expect(screen.getByLabelText('Tier')).toHaveValue('6');
    const c = add(onDone)!;
    expect(keyOf(c.entry.boss)?.key).toBe('LAPRAS_GIGANTAMAX');
    expect(c.entry).toMatchObject({ action: 'add', battle: 'max', max: 'gigantamax', tier: 6, start: '2026-12-12T10:00', end: '2026-12-12T13:00' });
  });

  it.each([['a raid', 'raid'], ['a Dynamax battle', 'max']])('blocks a Gigantamax form as %s', async (_n, battle) => {
    const onDone = await open();
    fill('Gigantamax Lapras');
    fireEvent.change(screen.getByLabelText('Battle'), { target: { value: battle } });
    expect(screen.getByRole('alert')).toHaveTextContent('Gigantamax forms are Max Battles. Pick Max Battle and Gigantamax.');
    expect(add(onDone)).toBeUndefined();
  });

  it('does not double the Gigantamax prefix', async () => {
    const onDone = await open();
    fill('Gigantamax Lapras');
    fireEvent.change(screen.getByLabelText('Battle'), { target: { value: 'max' } });
    fireEvent.change(screen.getByLabelText('Max type'), { target: { value: 'gigantamax' } });
    expect(add(onDone)!.entry.boss).toBe('Gigantamax Lapras');
  });

  it('blocks Gigantamax for a Pokémon without one', async () => {
    const onDone = await open();
    fill('Rayquaza');
    fireEvent.change(screen.getByLabelText('Battle'), { target: { value: 'max' } });
    fireEvent.change(screen.getByLabelText('Max type'), { target: { value: 'gigantamax' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Pick the Gigantamax form of a Pokémon that has one.');
    expect(add(onDone)).toBeUndefined();
  });

  it('sends Shadow Ho-Oh for a shadow raid', async () => {
    const onDone = await open();
    fill('Ho-Oh');
    fireEvent.click(screen.getByLabelText('Shadow'));
    const c = add(onDone)!;
    expect(c.entry).toMatchObject({ boss: 'Shadow Ho-Oh', battle: 'raid', tier: 5, shiny: false });
    expect(c.entry.max).toBeUndefined();
  });

  it('blocks an unknown name', async () => {
    const onDone = await open();
    fill('Missingno');
    expect(screen.getByRole('alert')).toHaveTextContent('Pick a Pokémon from the list.');
    expect(add(onDone)).toBeUndefined();
  });

  it('blocks an end that is not after the start', async () => {
    const onDone = await open();
    fill('Ho-Oh');
    type('Ends', '2026-12-12T09:00');
    expect(screen.getByRole('alert')).toHaveTextContent('Ends must be after it starts.');
    expect(add(onDone)).toBeUndefined();
  });

  it('takes the event, Starts, and Ends from a prefill', async () => {
    const onDone = await open({ event: 'Community Day', start: '2026-12-13T14:00', end: '2026-12-13T17:00' });
    expect(screen.getByLabelText('Event')).toHaveValue('Community Day');
    expect(screen.getByLabelText('Starts')).toHaveValue('2026-12-13T14:00');
    expect(screen.getByLabelText('Ends')).toHaveValue('2026-12-13T17:00');
    expect([...screen.getByLabelText('Event').querySelectorAll('option')].map((o) => o.textContent)).toEqual(['None', 'Community Day']);
    type('Pokémon', 'Mega Slowbro');
    expect(add(onDone)!.entry).toMatchObject({ boss: 'Mega Slowbro', event: 'Community Day', start: '2026-12-13T14:00' });
  });

  it('closes with null on Cancel', async () => {
    const onDone = await open();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onDone).toHaveBeenCalledWith(null);
  });
});

describe('MatchName', () => {
  const match = async (raw: string) => {
    const onDone = vi.fn<(c: Change | null) => void>();
    render(<Host loader={dex}>{(p) => <MatchName raw={raw} picker={p.picker} keyOf={p.keyOf} onDone={onDone} />}</Host>);
    await loaded();
    return onDone;
  };

  it('sends an alias without the Shadow prefix', async () => {
    const onDone = await match('Shadow Zorua (Hisui)');
    expect(screen.getByText('Shadow Zorua (Hisui)')).toBeInTheDocument();
    type('Pokémon', 'Hisuian Zorua');
    fireEvent.click(screen.getByRole('button', { name: 'Match' }));
    expect(onDone.mock.calls[0][0]).toMatchObject({
      kind: 'alias', entry: { action: 'alias', source: 'scrapedduck', name: 'Zorua (Hisui)', boss: 'ZORUA_HISUIAN' },
    });
  });

  it('blocks an unknown name', async () => {
    await match('Zorua (Hisui)');
    type('Pokémon', 'Nope');
    expect(screen.getByRole('button', { name: 'Match' })).toBeDisabled();
  });
});
