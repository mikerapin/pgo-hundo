import { useState } from 'preact/hooks';
import { baseName } from '../../pipeline/normalize';
import { PokemonField } from './AddBoss';
import { useDialog } from './BossEditor';
import type { Change } from './changes';
import type { KeyOf } from './dex';
import type { Picker } from './usePokedex';

type Props = { raw: string; picker: Picker; keyOf: KeyOf; onDone: (c: Change | null) => void };

export function MatchName({ raw, picker, keyOf, onDone }: Props) {
  const dialog = useDialog(() => onDone(null));
  const [pick, setPick] = useState('');
  const p = keyOf(pick.trim());
  const name = baseName(raw);

  const submit = (e: Event) => {
    e.preventDefault();
    if (p) onDone({ kind: 'alias', entry: { action: 'alias', source: 'scrapedduck', name, boss: p.key }, label: `Match ${name} to ${pick.trim()}` });
  };

  return (
    <dialog ref={dialog} class="editor" aria-labelledby="match-title">
      <form onSubmit={submit}>
        <h2 id="match-title">Match to a Pokémon</h2>
        <p>The source calls it <strong>{raw}</strong>.</p>
        <PokemonField picker={picker} value={pick} onInput={setPick} />
        {pick.trim() && !p && <p class="err" role="alert">Pick a Pokémon from the list.</p>}
        <div class="actions">
          <button type="submit" class="gate-go" disabled={!p}>Match</button>
          <button type="button" class="toggle" onClick={() => onDone(null)}>Cancel</button>
        </div>
      </form>
    </dialog>
  );
}
