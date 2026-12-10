import { useEffect, useState } from 'preact/hooks';
import { parseName, type Parsed } from '../../pipeline/normalize';
import type { PokedexEntry } from '../../pipeline/pokedex';
import type { Session } from './github';

export type Dex = Record<string, PokedexEntry>;
export type DexLoader = () => Promise<Dex>;
export type KeyOf = (name: string) => Parsed | null;

// Reads data/pokemon.json (about 576 KB) on first use. A failed read can be retried.
export function dexLoader(s: Session): DexLoader {
  let loaded: Promise<Dex> | null = null;
  return () => {
    loaded ??= s.read('data/pokemon.json').then((r) => JSON.parse(r.text) as Dex);
    loaded.catch(() => (loaded = null));
    return loaded;
  };
}

export const keyOf = (dex: Dex, aliases: Record<string, string>): KeyOf => (name) => parseName(name, dex, aliases);

const title = (s: string) => s.toLowerCase().replace(/(^|_)(\w)/g, (_, sep, c) => `${sep && ' '}${c.toUpperCase()}`);

// One name per key: the first spelling that parses back to that key.
export function pickerNames(dex: Dex, aliases: Record<string, string>): { name: string; key: string }[] {
  const out: { name: string; key: string }[] = [];
  for (const e of Object.values(dex)) {
    const forme = e.key.startsWith(`${e.species}_`) ? title(e.key.slice(e.species.length + 1)) : '';
    const tries = [e.name, e.key.endsWith('_GIGANTAMAX') && `Gigantamax ${e.name}`, forme && dex[e.species] && `${dex[e.species].name} (${forme} Forme)`];
    const name = tries.find((n) => n && parseName(n, dex, aliases)?.key === e.key);
    if (name) out.push({ name, key: e.key });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// The picker's names once the dex has loaded; failed is true if it can't.
export function useNames(dex: DexLoader | undefined) {
  const [state, setState] = useState<{ names: { name: string; key: string }[] | null; failed: boolean }>({ names: null, failed: false });
  useEffect(() => {
    let live = true;
    dex?.().then(
      (d) => live && setState({ names: pickerNames(d, {}), failed: false }),
      () => live && setState({ names: null, failed: true }),
    );
    return () => { live = false; };
  }, [dex]);
  return state;
}
