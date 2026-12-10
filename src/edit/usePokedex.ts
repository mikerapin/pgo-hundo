import { useEffect, useMemo, useState } from 'preact/hooks';
import { aliasesFrom, type Overrides } from '../data/overrides';
import { keyOf, pickerNames, type Dex, type DexLoader, type KeyOf } from './dex';

export type Picker = { names: { name: string; key: string }[] | null; failed: boolean; retry: () => void };

// The one source of the Pokédex for the page: its picker names and keyOf, built once per load and shared by every dialog.
export function usePokedex(loader: DexLoader | null, entries: Overrides | null) {
  const [state, setState] = useState<{ dex: Dex | null; failed: boolean }>({ dex: null, failed: false });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setState({ dex: null, failed: false });
    loader?.().then(
      (dex) => live && setState({ dex, failed: false }),
      (e) => {
        console.error(e);
        if (live) setState({ dex: null, failed: true });
      },
    );
    return () => { live = false; };
  }, [loader, tries]);
  const aliases = useMemo(() => aliasesFrom(entries ?? []), [entries]);
  const ready = state.dex && entries ? state.dex : null;
  const names = useMemo(() => (ready ? pickerNames(ready, aliases) : null), [ready, aliases]);
  const keyOfName = useMemo<KeyOf>(() => (ready ? keyOf(ready, aliases) : () => null), [ready, aliases]);
  const picker: Picker = { names, failed: state.failed, retry: () => setTries((n) => n + 1) };
  return { picker, keyOf: keyOfName };
}
