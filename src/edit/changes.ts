import type { Boss } from '../data/schema.ts';
import { idNames, type AddEntry, type AliasEntry, type EditEntry, type EditSet, type OverrideEntry, type Overrides } from '../data/overrides.ts';
import { addLocalDays, fmtClock, fmtDay, fmtDayTime, parseWhen, sameLocalDay } from '../lib/time.ts';
import type { Parsed } from '../../pipeline/normalize.ts';

export type Change =
  | { kind: 'edit'; bossId: string; set: EditSet; until: string; label: string }
  | { kind: 'remove'; bossId: string; until: string; label: string }
  | { kind: 'add'; entry: AddEntry; label: string }
  | { kind: 'alias'; entry: AliasEntry; label: string }
  | { kind: 'delete'; entry: OverrideEntry; label: string };

const DAY = 24 * 60 * 60 * 1000;
const ms = (s: string | null) => (s === null ? Infinity : parseWhen(s).getTime());

// Key order doesn't matter to the pipeline, so it doesn't matter here.
export const canon = (v: unknown): string =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x);
const same = (a: OverrideEntry, b: OverrideEntry) => canon(a) === canon(b);
const withEntry = (o: Overrides, e: OverrideEntry): Overrides => (o.some((x) => same(x, e)) ? o : [...o, e]);

// One day of slack: the phone's clock and New York's can be a day apart.
export function prune(entries: Overrides, now: Date): Overrides {
  const cutoff = now.getTime() - DAY;
  return entries.filter((e) => e.action === 'alias' || ms(e.action === 'add' ? e.end : e.until) >= cutoff);
}

export function applyChanges(entries: Overrides, changes: Change[], now: Date): Overrides {
  let out = entries;
  // Deletes first: each names a stored entry, which an edit earlier in the batch would otherwise merge into and hide.
  const ordered = [...changes.filter((c) => c.kind === 'delete'), ...changes.filter((c) => c.kind !== 'delete')];
  for (const c of ordered) {
    if (c.kind === 'edit') {
      const at = out.findIndex((e) => e.action === 'edit' && e.boss === c.bossId && !e.start);
      if (at < 0) out = [...out, { action: 'edit', boss: c.bossId, set: c.set, until: c.until }];
      else {
        const old = out[at] as EditEntry;
        // The later until wins, so a quick shiny toggle can't cut a longer fix short.
        const merged = { ...old, set: { ...old.set, ...c.set }, until: ms(c.until) > ms(old.until) ? c.until : old.until };
        out = out.map((e, i) => (i === at ? merged : e));
      }
    } else if (c.kind === 'remove') {
      out = withEntry(out.filter((e) => !(e.action === 'edit' && e.boss === c.bossId)), { action: 'remove', boss: c.bossId, until: c.until });
    } else if (c.kind === 'delete') {
      out = out.filter((e) => !same(e, c.entry));
    } else out = withEntry(out, c.entry);
  }
  return prune(out, now);
}

const START = /\d{4}-\d\d-\d\dT\d\d:\d\d(Z)?$/;

// The id the pipeline gives a boss after this edit: battle:tier:[SHADOW_]KEY[:costume]:start.
export function idAfterEdit(id: string, set: EditSet): string {
  const m = START.exec(id);
  if (!m) return id;
  const [battle, tier, key, ...costume] = id.slice(0, m.index - 1).split(':');
  const shadow = key.startsWith('SHADOW_') ? 'SHADOW_' : '';
  return [battle, set.tier ?? tier, shadow + (set.form ?? key.slice(shadow.length)), ...costume, set.start ?? m[0]].join(':');
}

// The entries that shape this boss, by the pipeline's own matching.
export function entriesFor(entries: Overrides, boss: Boss, keyOf: (name: string) => Parsed | null): OverrideEntry[] {
  return entries.filter((e) => {
    if (e.action === 'alias') return false;
    if (e.action === 'add') {
      const p = e.boss ? keyOf(e.boss) : null;
      return boss.source === 'override' && !!p && p.key === boss.form && p.shadow === boss.shadow
        && e.battle === boss.battle && e.tier === boss.tier
        && ms(e.start) <= ms(boss.start) && ms(boss.end) <= ms(e.end);
    }
    const overlaps = ms(boss.start) < ms(e.until) && (e.start ? ms(e.start) : -Infinity) < ms(boss.end);
    const names = e.boss.includes(':')
      ? idNames(e.boss, boss) || (e.action === 'edit' && idNames(idAfterEdit(e.boss, e.set), boss))
      : boss.form === e.boss || (e.action === 'edit' && e.set.form === boss.form);
    return overlaps && names;
  });
}

const pad = (n: number) => String(n).padStart(2, '0');
const local = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

// A dated boss's end plus a day; an undated one gets about one rotation.
export const defaultUntil = (boss: Boss, now: Date): string =>
  local(addLocalDays(boss.end ? parseWhen(boss.end) : now, boss.end ? 1 : 7));

const TIER: Record<string, string> = { mega: 'Mega', 'super-mega': 'Super Mega', primal: 'Primal', elite: 'Elite' };
const tierName = (t: AddEntry['tier']) => (typeof t === 'number' ? `${t}-star` : TIER[t]);
const at = (s: string) => fmtDayTime(parseWhen(s));

function setClauses(set: EditSet, nameOf: (s: string) => string): string[] {
  const out: string[] = [];
  if (set.shiny !== undefined) out.push(`shiny ${set.shiny ? 'on' : 'off'}`);
  if (set.tier !== undefined) out.push(`${tierName(set.tier)} tier`);
  if (set.start !== undefined) out.push(`starts ${at(set.start)}`);
  if (set.end !== undefined) out.push(set.end === null ? 'no end date' : `ends ${at(set.end)}`);
  if (set.form !== undefined) out.push(`form ${nameOf(set.form)}`);
  if (set.catchForm !== undefined) out.push(`catch form ${nameOf(set.catchForm)}`);
  if (set.ivFloor !== undefined) out.push(`IV floor ${set.ivFloor}`);
  if (set.cp) out.push('custom CP');
  return out;
}

export function describe(entry: OverrideEntry, nameOf: (bossOrForm: string) => string): string {
  switch (entry.action) {
    case 'edit':
      return `Edit ${nameOf(entry.boss)}: ${setClauses(entry.set, nameOf).join(', ')}, until ${at(entry.until)}`;
    case 'remove':
      return `Remove ${nameOf(entry.boss)} until ${at(entry.until)}`;
    case 'alias':
      return `Match "${entry.name}" to ${nameOf(entry.boss)}`;
    case 'add': {
      const s = parseWhen(entry.start);
      const e = parseWhen(entry.end);
      const when = sameLocalDay(s, e) ? `${fmtDay(s)}, ${fmtClock(s)} to ${fmtClock(e)}` : `${fmtDayTime(s)} to ${fmtDayTime(e)}`;
      return `Add ${nameOf(entry.boss)}, ${tierName(entry.tier)} ${entry.battle === 'raid' ? 'raid' : 'Max battle'}, ${when}`;
    }
  }
}

// One entry per line, so a diff of the file shows one entry per change.
export const formatOverrides = (entries: Overrides): string =>
  entries.length ? `[\n${entries.map((e) => `  ${JSON.stringify(e)}`).join(',\n')}\n]\n` : '[]\n';

export function commitMessage(changes: Change[]): string {
  const subject = `edit: ${changes.map((c) => c.label).join('; ')}`;
  const head = subject.length > 72 ? `${subject.slice(0, 71)}…` : subject;
  return `${head}\n\n${changes.map((c) => `- ${c.label}`).join('\n')}\n`;
}
