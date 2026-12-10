import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import real from '../../data/pokemon.json';
import { AddBoss } from './AddBoss';
import { BossEditor } from './BossEditor';
import { dexLoader, type Dex } from './dex';
import * as dexModule from './dex';
import type { Session } from './github';
import { MatchName } from './MatchName';
import { usePokedex } from './usePokedex';
import type { Boss } from '../data/schema';

const DEX = Object.fromEntries(['RAYQUAZA', 'HO_OH', 'LAPRAS'].map((k) => [k, (real as Dex)[k]])) as Dex;
const BOSS: Boss = {
  id: 'raid:5:RAYQUAZA:2026-12-12T10:00', battle: 'raid', tier: 5, shadow: false, max: null, form: 'RAYQUAZA', catchForm: 'RAYQUAZA',
  name: 'Rayquaza', catchName: null, sprite: 384, shiny: false, weather: [],
  cp: { min: 1500, max: 1600, boostedMin: 1900, boostedMax: 2000 }, start: '2026-12-12T10:00', end: '2026-12-12T13:00',
  source: 'auto', eventIds: [], blockId: null, region: null, costume: null,
};

const fakeSession = (read: Session['read']) => ({ read }) as unknown as Session;

describe('dexLoader', () => {
  it('reads once, then drops a failed read so the next call retries', async () => {
    const read = vi.fn<Session['read']>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ text: JSON.stringify(DEX), sha: 's' });
    const load = dexLoader(fakeSession(read));
    await expect(load()).rejects.toThrow('offline');
    await expect(load()).resolves.toEqual(DEX);
    await load();
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledWith('data/pokemon.json');
  });
});

describe('usePokedex', () => {
  afterEach(() => vi.restoreAllMocks());

  it('builds the picker names once for all the dialogs', async () => {
    const spy = vi.spyOn(dexModule, 'pickerNames');
    const loader = async () => DEX;
    render(<Both loader={loader} />);
    await waitFor(() => expect(document.querySelectorAll('datalist')).toHaveLength(2));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('recovers when a retry succeeds: the same keyOf now knows the name', async () => {
    const loader = vi.fn<() => Promise<Dex>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(DEX);
    const onDone = vi.fn();
    render(<Host loader={loader} onDone={onDone} />);
    expect(await screen.findByText(/Couldn't load the Pokémon list/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(document.querySelectorAll('datalist option').length).toBeGreaterThan(0));
    const set = (l: string, v: string) => fireEvent.input(screen.getByLabelText(l), { target: { value: v } });
    set('Pokémon', 'Ho-Oh'); set('Starts', '2026-12-12T10:00'); set('Ends', '2026-12-12T13:00');
    expect(screen.queryByText('Pick a Pokémon from the list.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add boss' }));
    expect(onDone.mock.calls[0][0]).toMatchObject({ kind: 'add', entry: { boss: 'Ho-Oh' } });
  });

  it('shows the failure and a working retry in the boss editor too', async () => {
    const loader = vi.fn<() => Promise<Dex>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(DEX);
    render(<Edit loader={loader} />);
    expect(await screen.findByText(/Couldn't load the Pokémon list/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(document.querySelectorAll('datalist option').length).toBe(3));
    expect(screen.queryByText(/Couldn't load/)).toBeNull();
  });

  it('shows the failure and retry in Match to a Pokémon', async () => {
    const loader = vi.fn<() => Promise<Dex>>().mockRejectedValue(new Error('offline'));
    render(<Host loader={loader} match />);
    expect(await screen.findByText(/Couldn't load the Pokémon list/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
  });
});

type L = { loader: () => Promise<Dex> };
function Host({ loader, onDone = vi.fn(), match }: L & { onDone?: (c: unknown) => void; match?: boolean }) {
  const { picker, keyOf } = usePokedex(loader, []);
  return match
    ? <MatchName raw="Shadow Lapras" picker={picker} keyOf={keyOf} onDone={onDone} />
    : <AddBoss events={[]} picker={picker} keyOf={keyOf} onDone={onDone} />;
}
function Both({ loader }: L) {
  const { picker, keyOf } = usePokedex(loader, []);
  return <>
    <AddBoss events={[]} picker={picker} keyOf={keyOf} onDone={vi.fn()} />
    <MatchName raw="Lapras" picker={picker} keyOf={keyOf} onDone={vi.fn()} />
  </>;
}
function Edit({ loader }: L) {
  const { picker, keyOf } = usePokedex(loader, []);
  return <BossEditor boss={BOSS} entries={[]} bosses={[BOSS]} now={new Date(2026, 11, 10, 12)} keyOf={keyOf} picker={picker} onDone={vi.fn()} />;
}
