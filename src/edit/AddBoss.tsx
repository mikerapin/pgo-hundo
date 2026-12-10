import { useState } from 'preact/hooks';
import type { AddEntry } from '../data/overrides';
import type { PgEvent } from '../data/schema';
import { isWhen, parseWhen } from '../lib/time';
import { Field, TIERS, tierOf, useDialog } from './BossEditor';
import type { Change } from './changes';
import type { KeyOf } from './dex';
import type { Picker } from './usePokedex';
import type { AddPrefill } from './EditBoard';

type Props = { prefill?: AddPrefill; events: PgEvent[]; picker: Picker; keyOf: KeyOf; onDone: (c: Change | null) => void };

// The picker's input, its list, and the status under it. Shared with Match to a Pokémon.
export function PokemonField({ picker: { names, failed, retry }, value, onInput, disabled }: {
  picker: Picker; value: string; onInput: (v: string) => void; disabled?: boolean;
}) {
  return (
    <Field label="Pokémon">
      {(id) => <>
        <input id={id} type="text" value={value} disabled={disabled} list={names ? 'pick-names' : undefined} autocomplete="off" onInput={(e) => onInput(e.currentTarget.value)} />
        {names && <datalist id="pick-names">{names.map((n) => <option value={n.name} />)}</datalist>}
        {!names && !failed && <p class="note" role="status">Loading Pokémon…</p>}
        {failed && (
          <p class="err" role="alert">
            Couldn't load the Pokémon list. <button type="button" class="toggle" onClick={retry}>Try again</button>
          </p>
        )}
      </>}
    </Field>
  );
}

export function AddBoss({ prefill, events, picker, keyOf, onDone }: Props) {
  const dialog = useDialog(() => onDone(null));
  const [f, setF] = useState({
    name: '', shadow: false, battle: 'raid', max: 'dynamax', tier: '5', start: prefill?.start?.slice(0, 16) ?? '',
    end: prefill?.end?.slice(0, 16) ?? '', event: prefill?.event ?? '', shiny: false,
  });
  const up = (k: keyof typeof f) => (e: Event) => {
    const t = e.currentTarget as HTMLInputElement;
    setF({ ...f, [k]: t.type === 'checkbox' ? t.checked : t.value });
  };
  const raid = f.battle === 'raid';
  const giga = !raid && f.max === 'gigantamax';
  // The site shows a 6-star Max Battle as Gigantamax, so Gigantamax is always 6-star.
  const tier = giga ? '6' : f.tier;
  const names = [...new Set([...events.filter((e) => e.featured).map((e) => e.name), ...(prefill?.event ? [prefill.event] : [])])];

  const named = f.name.trim();
  const boss = (raid && f.shadow && !named.startsWith('Shadow ') ? 'Shadow ' : '') + (giga && !named.startsWith('Gigantamax ') ? 'Gigantamax ' : '') + named;
  const errors: string[] = [];
  const known = keyOf(named);
  if (named && !known) errors.push('Pick a Pokémon from the list.');
  else if (known && giga && !keyOf(boss)?.key.endsWith('_GIGANTAMAX')) errors.push('Pick the Gigantamax form of a Pokémon that has one.');
  else if (known && !giga && known.key.endsWith('_GIGANTAMAX')) errors.push('Gigantamax forms are Max Battles. Pick Max Battle and Gigantamax.');
  const timed = isWhen(f.start) && isWhen(f.end);
  if (timed && parseWhen(f.end) <= parseWhen(f.start)) errors.push('Ends must be after it starts.');
  const ready = !!known && errors.length === 0 && timed;

  const submit = (e: Event) => {
    e.preventDefault();
    if (!ready) return;
    const entry: AddEntry = {
      action: 'add', boss, battle: f.battle as 'raid' | 'max', tier: tierOf(tier) as AddEntry['tier'], start: f.start, end: f.end, shiny: f.shiny,
      ...(raid ? {} : { max: f.max as 'dynamax' | 'gigantamax' }), ...(f.event ? { event: f.event } : {}),
    };
    onDone({ kind: 'add', entry, label: `Add ${boss}` });
  };

  return (
    <dialog ref={dialog} class="editor" aria-labelledby="add-title">
      <form onSubmit={submit}>
        <h2 id="add-title">Add a boss</h2>
        <PokemonField picker={picker} value={f.name} onInput={(name) => setF({ ...f, name })} />
        {raid && <div class="ef check"><input id="add-shadow" type="checkbox" checked={f.shadow} onChange={up('shadow')} /><label for="add-shadow">Shadow</label></div>}
        <Field label="Battle">
          {(id) => <select id={id} value={f.battle} onChange={up('battle')}><option value="raid">Raid</option><option value="max">Max Battle</option></select>}
        </Field>
        {!raid && (
          <Field label="Max type">
            {(id) => <select id={id} value={f.max} onChange={up('max')}><option value="dynamax">Dynamax</option><option value="gigantamax">Gigantamax</option></select>}
          </Field>
        )}
        <Field label="Tier">
          {(id) => <select id={id} value={tier} disabled={giga} onChange={up('tier')}>{TIERS.map(([v, t]) => <option value={v}>{t}</option>)}</select>}
        </Field>
        <Field label="Starts">{(id) => <input id={id} type="datetime-local" value={f.start} onInput={up('start')} />}</Field>
        <Field label="Ends">{(id) => <input id={id} type="datetime-local" value={f.end} onInput={up('end')} />}</Field>
        <Field label="Event">
          {(id) => <select id={id} value={f.event} onChange={up('event')}><option value="">None</option>{names.map((n) => <option value={n}>{n}</option>)}</select>}
        </Field>
        <div class="ef check"><input id="add-shiny" type="checkbox" checked={f.shiny} onChange={up('shiny')} /><label for="add-shiny">Shiny available</label></div>
        {errors.map((m) => <p class="err" role="alert" key={m}>{m}</p>)}
        <div class="actions">
          <button type="submit" class="gate-go" disabled={!ready}>Add boss</button>
          <button type="button" class="toggle" onClick={() => onDone(null)}>Cancel</button>
        </div>
      </form>
    </dialog>
  );
}
