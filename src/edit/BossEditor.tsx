import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { Parsed } from '../../pipeline/normalize';
import type { EditSet, Overrides } from '../data/overrides';
import type { Boss, Tier } from '../data/schema';
import { isWhen, parseWhen } from '../lib/time';
import { defaultUntil, entriesFor, type Change } from './changes';
import { useNames, type DexLoader } from './dex';

type Props = {
  boss: Boss; entries: Overrides; bosses: Boss[]; now: Date;
  keyOf: (name: string) => Parsed | null; dex?: DexLoader; onDone: (changes: Change[] | null) => void;
};

export const TIERS = [['1', '1-star'], ['2', '2-star'], ['3', '3-star'], ['5', '5-star'], ['6', '6-star'], ['mega', 'Mega'],
  ['super-mega', 'Super Mega'], ['primal', 'Primal'], ['elite', 'Elite']];
export const tierOf = (v: string) => (/^\d$/.test(v) ? Number(v) : v) as Tier;
const loc = (s: string) => s.slice(0, 16);
const whole = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : NaN);
const cpOk = (s: string) => whole(s) >= 10;
const BAD_CP = 'CP numbers are whole numbers of 10 or more, and each lowest is at most its hundo.';

export function Field({ label, children }: { label: string; children: (id: string) => ComponentChildren }) {
  const id = useId();
  return <div class="ef"><label for={id}>{label}</label>{children(id)}</div>;
}

// A modal dialog: focus moves in when it opens and back to the opener when it closes.
export function useDialog(onCancel: () => void) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current!;
    const opener = document.activeElement as HTMLElement | null;
    const cancel = (e: Event) => { e.preventDefault(); onCancel(); };
    d.addEventListener('cancel', cancel);
    d.showModal();
    d.querySelector<HTMLElement>('input:not(:disabled)')?.focus();
    return () => { d.removeEventListener('cancel', cancel); d.close(); opener?.focus(); };
  }, []);
  return dialog;
}

export function BossEditor({ boss, entries, bosses, now, keyOf, dex, onDone }: Props) {
  const dialog = useDialog(() => onDone(null));
  const { names } = useNames(dex);
  const dated = boss.end !== null;
  const [f, setF] = useState({
    name: boss.name, tier: String(boss.tier), shiny: boss.shiny, start: loc(boss.start), end: boss.end ? loc(boss.end) : '',
    cpOn: false, hundo: String(boss.cp.max), low: boss.cp.min?.toString() ?? '',
    wHundo: boss.cp.boostedMax?.toString() ?? '', wLow: boss.cp.boostedMin?.toString() ?? '', until: null as string | null,
  });
  const up = (k: keyof typeof f) => (e: Event) => {
    const t = e.currentTarget as HTMLInputElement;
    setF({ ...f, [k]: t.type === 'checkbox' ? t.checked : t.value });
  };

  const mine = entriesFor(entries, boss, keyOf);
  const others = new Set(bosses.filter((b) => b.id !== boss.id && mine.some((e) => e.action === 'add' && entriesFor([e], b, keyOf).length)).map((b) => b.id)).size;

  // What changed, from the enabled fields only.
  const set: EditSet = {};
  const errors: string[] = [];
  const endsChanged = dated && f.end !== loc(boss.end!);
  if (dated) {
    const named = f.name.trim();
    const p = named !== boss.name ? keyOf(named) : null;
    if (named !== boss.name && !p) errors.push("That isn't a Pokémon this site knows.");
    else if (p && (p.key !== boss.form || p.catchKey !== boss.catchForm)) Object.assign(set, { form: p.key, catchForm: p.catchKey });
    if (f.start !== loc(boss.start)) set.start = f.start;
    if (endsChanged) set.end = f.end;
    if (!isWhen(f.start) || !isWhen(f.end) || parseWhen(f.end) <= parseWhen(f.start)) errors.push('Ends must be after it starts.');
  }
  if (tierOf(f.tier) !== boss.tier) set.tier = tierOf(f.tier);
  if (f.shiny !== boss.shiny) set.shiny = f.shiny;
  if (f.cpOn) {
    const max = boss.battle === 'max';
    const opt = (s: string) => (s.trim() ? whole(s) : null); // blank means none
    const cp = {
      min: opt(f.low), max: whole(f.hundo),
      boostedMin: max ? boss.cp.boostedMin : opt(f.wLow), boostedMax: max ? boss.cp.boostedMax : opt(f.wHundo),
    };
    const nums = Object.values(cp).filter((n) => n !== null);
    const bad = !nums.every((n) => n! >= 10) || (cp.min !== null && cp.min > cp.max)
      || (cp.boostedMin !== null && cp.boostedMax !== null && cp.boostedMin > cp.boostedMax);
    if (bad) errors.push(BAD_CP);
    else if ((['min', 'max', 'boostedMin', 'boostedMax'] as const).some((k) => cp[k] !== boss.cp[k])) set.cp = cp as EditSet['cp'];
  }

  const fresh = endsChanged && isWhen(f.end) ? defaultUntil({ ...boss, end: f.end }, now) : defaultUntil(boss, now);
  const until = f.until ?? fresh;
  if (!isWhen(until) || (dated && isWhen(f.end) && until < f.end)) errors.push('Keep this fix until must be on or after the new end.');
  const changed = Object.keys(set).length > 0;

  const done = (c: Change[]) => onDone(c);
  const keep = (e: Event) => {
    e.preventDefault();
    if (!changed || errors.length) return;
    // An edit lasts at least a day past the end it moved.
    done([{ kind: 'edit', bossId: boss.id, set, until: endsChanged && until < fresh ? fresh : until, label: `Edit ${boss.name}` }]);
  };

  return (
    <dialog ref={dialog} class="editor" aria-labelledby="editor-title">
      <form onSubmit={keep}>
        <h2 id="editor-title">Edit {boss.name}</h2>
        {!dated && (
          <p class="note">
            This boss comes from the current rotation, so its Pokémon and dates can't change here. To replace it, remove it and add the right one.
          </p>
        )}
        <Field label="Pokémon">
          {(id) => <>
            <input id={id} type="text" value={f.name} disabled={!dated} onInput={up('name')} list={names ? 'ed-names' : undefined} />
            {names && <datalist id="ed-names">{names.map((n) => <option value={n.name} />)}</datalist>}
          </>}
        </Field>
        <Field label="Tier">
          {(id) => <select id={id} value={f.tier} onChange={up('tier')}>{TIERS.map(([v, t]) => <option value={v}>{t}</option>)}</select>}
        </Field>
        <div class="ef check"><input id="ed-shiny" type="checkbox" checked={f.shiny} onChange={up('shiny')} /><label for="ed-shiny">Shiny available</label></div>
        <Field label="Starts">
          {(id) => dated
            ? <input id={id} type="datetime-local" value={f.start} onInput={up('start')} />
            : <input id={id} type="text" value={boss.start} disabled />}
        </Field>
        <Field label="Ends">{(id) => <input id={id} type="datetime-local" value={f.end} disabled={!dated} onInput={up('end')} />}</Field>
        <div class="ef check"><input id="ed-cp" type="checkbox" checked={f.cpOn} onChange={up('cpOn')} /><label for="ed-cp">Override CP</label></div>
        {f.cpOn && (
          <div class="cpgrid">
            <Field label="Hundo">{(id) => <input id={id} type="text" inputMode="numeric" value={f.hundo} onInput={up('hundo')} />}</Field>
            <Field label="Lowest">{(id) => <input id={id} type="text" inputMode="numeric" value={f.low} onInput={up('low')} />}</Field>
            {boss.battle === 'raid' && <>
              <Field label="Weather hundo">{(id) => <input id={id} type="text" inputMode="numeric" value={f.wHundo} onInput={up('wHundo')} />}</Field>
              <Field label="Weather lowest">{(id) => <input id={id} type="text" inputMode="numeric" value={f.wLow} onInput={up('wLow')} />}</Field>
            </>}
          </div>
        )}
        <Field label="Keep this fix until">{(id) => <input id={id} type="datetime-local" value={until} onInput={up('until')} />}</Field>
        {errors.map((m) => <p class="err" role="alert" key={m}>{m}</p>)}
        <div class="actions">
          <button type="submit" class="gate-go" disabled={!changed || errors.length > 0}>Keep changes</button>
          <button type="button" class="toggle" onClick={() => onDone(null)}>Cancel</button>
          <button type="button" class="toggle" disabled={!isWhen(until)}
            onClick={() => done([{ kind: 'remove', bossId: boss.id, until, label: `Remove ${boss.name}` }])}>Remove from site</button>
          {mine.length > 0 && (
            <button type="button" class="toggle" onClick={() => done(mine.map((entry) => ({ kind: 'delete', entry, label: `Reset ${boss.name}` })))}>
              Reset to source{others > 0 && ` (also removes ${others} other ${others === 1 ? 'day' : 'days'})`}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
