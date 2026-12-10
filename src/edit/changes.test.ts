import type { Parsed } from '../../pipeline/normalize.ts';
import { BossesFileSchema, type Boss } from '../data/schema.ts';
import { OverridesSchema, type AddEntry, type Overrides } from '../data/overrides.ts';
import board from './test-board.json';
import {
  applyChanges, commitMessage, defaultUntil, describe as describeEntry, entriesFor, formatOverrides, idAfterEdit, prune,
  type Change,
} from './changes.ts';

const now = new Date(2026, 11, 13, 9, 0);
const bosses = BossesFileSchema.parse(board).bosses;
const boss = (id: string): Boss => bosses.find((b) => b.id === id)!;
const GENGAR = 'raid:mega:GENGAR_MEGA:2026-12-09T06:00';

const edit = (set: Extract<Change, { kind: 'edit' }>['set'], until = '2026-12-16T22:00'): Change => ({ kind: 'edit', bossId: GENGAR, set, until, label: 'e' });
const add = (over: Partial<AddEntry> = {}): AddEntry => ({
  action: 'add', boss: 'Shadow Ho-Oh', battle: 'raid', tier: 5, start: '2026-12-19T10:00', end: '2026-12-19T17:00', shiny: false, ...over,
});
const hoOhKey = (name: string): Parsed | null =>
  name === 'Shadow Ho-Oh' ? { key: 'HO_OH', catchKey: 'HO_OH', shadow: true, max: null, costume: null } : null;

describe('applyChanges', () => {
  it('deletes a stored fix even when an edit earlier in the batch would merge into it, and gives the same file twice', () => {
    const stored: Overrides = [{ action: 'edit', boss: GENGAR, set: { shiny: true }, until: '2026-12-16T22:00' }];
    const changes: Change[] = [edit({ ivFloor: 12 }), { kind: 'delete', entry: stored[0], label: 'd' }];
    const out = applyChanges(stored, changes, now);
    expect(out).toEqual([{ action: 'edit', boss: GENGAR, set: { ivFloor: 12 }, until: '2026-12-16T22:00' }]);
    expect(applyChanges(out, changes, now)).toEqual(out);
  });

  it('merges two edits on one id into one entry, new keys winning', () => {
    const out = applyChanges([], [edit({ shiny: true, ivFloor: 10 }), edit({ ivFloor: 12 }, '2026-12-17T22:00')], now);
    expect(out).toEqual([{ action: 'edit', boss: GENGAR, set: { shiny: true, ivFloor: 12 }, until: '2026-12-17T22:00' }]);
  });

  it('keeps the later until when a merged edit brings an earlier one', () => {
    const out = applyChanges([], [edit({ shiny: true }, '2026-12-17T22:00'), edit({ tier: 'elite' }, '2026-12-16T22:00')], now);
    expect(out).toEqual([{ action: 'edit', boss: GENGAR, set: { shiny: true, tier: 'elite' }, until: '2026-12-17T22:00' }]);
  });

  it('leaves only the remove after an edit', () => {
    const out = applyChanges([], [edit({ shiny: true }), { kind: 'remove', bossId: GENGAR, until: '2026-12-16T22:00', label: 'r' }], now);
    expect(out).toEqual([{ action: 'remove', boss: GENGAR, until: '2026-12-16T22:00' }]);
  });

  it('gives the same file when the same changes apply twice', () => {
    const changes: Change[] = [
      edit({ shiny: true }),
      edit({ tier: 'elite' }),
      { kind: 'remove', bossId: 'raid:5:LATIAS:2026-12-09T06:00', until: '2026-12-16T22:00', label: 'r' },
      { kind: 'add', entry: add(), label: 'a' },
      { kind: 'alias', entry: { action: 'alias', source: 'Zorua (Hisui)', name: 'Zorua (Hisui)', boss: 'Hisuian Zorua' }, label: 'l' },
    ];
    const once = applyChanges([], changes, now);
    expect(once).toHaveLength(4);
    expect(applyChanges(once, changes, now)).toEqual(once);
  });

  it('drops deep-equal entries on delete, and ignores a missing one', () => {
    const a = add();
    const start: Overrides = [a, { action: 'remove', boss: GENGAR, until: '2026-12-16T22:00' }];
    expect(applyChanges(start, [{ kind: 'delete', entry: { ...a }, label: 'd' }], now)).toEqual([start[1]]);
    expect(applyChanges(start, [{ kind: 'delete', entry: add({ tier: 6 }), label: 'd' }], now)).toEqual(start);
  });
});

describe('prune', () => {
  it('keeps an edit from 23 hours ago and drops one from 25 hours ago', () => {
    const e = (until: string): Overrides[number] => ({ action: 'edit', boss: GENGAR, set: { shiny: true }, until });
    expect(prune([e('2026-12-12T10:00')], now)).toHaveLength(1);
    expect(prune([e('2026-12-12T08:00')], now)).toHaveLength(0);
  });
  it('drops a remove and an add that ended 25 hours ago, and keeps aliases', () => {
    const alias = { action: 'alias', source: 'x', name: 'x', boss: 'y' } as const;
    const out = prune([
      { action: 'remove', boss: GENGAR, until: '2026-12-12T08:00' },
      add({ end: '2026-12-12T08:00' }),
      alias,
    ], now);
    expect(out).toEqual([alias]);
  });
});

describe('idAfterEdit', () => {
  it('replaces the tier', () => {
    expect(idAfterEdit(GENGAR, { tier: 'elite' })).toBe('raid:elite:GENGAR_MEGA:2026-12-09T06:00');
  });
  it('replaces the form and keeps SHADOW_', () => {
    expect(idAfterEdit('raid:5:SHADOW_DIALGA:2026-12-02T06:00', { form: 'HO_OH' })).toBe('raid:5:SHADOW_HO_OH:2026-12-02T06:00');
  });
  it('replaces the start, keeping a costume and finding a Z start', () => {
    expect(idAfterEdit('raid:5:PIKACHU:partyhat:2026-12-02T06:00', { start: '2026-12-03T06:00' })).toBe('raid:5:PIKACHU:partyhat:2026-12-03T06:00');
    expect(idAfterEdit('raid:1:BAGON:2026-12-10T03:17Z', { tier: 3 })).toBe('raid:3:BAGON:2026-12-10T03:17Z');
  });
});

describe('entriesFor', () => {
  it('finds a tier edit by the boss new id', () => {
    const e: Overrides[number] = { action: 'edit', boss: GENGAR, set: { tier: 'elite' }, until: '2026-12-16T22:00' };
    const edited = { ...boss(GENGAR), id: idAfterEdit(GENGAR, e.set), tier: 'elite' as const };
    expect(entriesFor([e], edited, hoOhKey)).toEqual([e]);
    expect(entriesFor([e], boss(GENGAR), hoOhKey)).toEqual([e]);
  });
  it('finds an edit by form, and skips one whose window is over', () => {
    const byForm: Overrides[number] = { action: 'edit', boss: 'LATIAS', set: { shiny: true }, until: '2026-12-16T22:00' };
    const old: Overrides[number] = { action: 'remove', boss: 'LATIAS', until: '2026-12-09T05:00' };
    expect(entriesFor([byForm, old], boss('raid:5:LATIAS:2026-12-09T06:00'), hoOhKey)).toEqual([byForm]);
  });
  it('finds a bare-form edit that changes the form, by the boss new form', () => {
    const e: Overrides[number] = { action: 'edit', boss: 'LATIAS', set: { form: 'LATIOS' }, until: '2026-12-16T22:00' };
    expect(entriesFor([e], boss('raid:5:LATIOS:2026-12-09T06:00'), hoOhKey)).toEqual([e]);
  });
  it('finds an entry keyed by an undated boss old first-seen id on the same boss with a new stamp', () => {
    const bagon = boss('raid:1:BAGON:2026-12-10T03:17Z');
    const later = { ...bagon, id: 'raid:1:BAGON:2026-12-11T09:17Z', start: '2026-12-11T09:17Z' };
    const rm: Overrides[number] = { action: 'remove', boss: bagon.id, until: '2026-12-20T09:00' };
    const tier: Overrides[number] = { action: 'edit', boss: bagon.id, set: { tier: 3 }, until: '2026-12-20T09:00' };
    expect(entriesFor([rm, tier], later, hoOhKey)).toEqual([rm, tier]);
    // After the tier edit the pipeline gives it raid:3:…; the stem rule still finds the edit.
    expect(entriesFor([tier], { ...later, id: 'raid:3:BAGON:2026-12-11T09:17Z', tier: 3 }, hoOhKey)).toEqual([tier]);
    // Another undated boss's stem doesn't match.
    expect(entriesFor([rm], boss('raid:1:LITTEN:2026-12-10T03:17Z'), hoOhKey)).toEqual([]);
  });
  it('does not match a dated boss by stem', () => {
    const g = boss(GENGAR);
    const stamped: Overrides[number] = { action: 'remove', boss: 'raid:mega:GENGAR_MEGA:2026-12-01T06:00Z', until: '2026-12-16T22:00' };
    expect(entriesFor([stamped], { ...g, id: 'raid:mega:GENGAR_MEGA:2026-12-09T06:00Z' }, hoOhKey)).toEqual([]);
  });
  it('does not return a Shadow Ho-Oh add for plain Ho-Oh', () => {
    const ho = { ...boss('raid:5:HO_OH:2026-12-16T06:00'), source: 'override' as const, start: '2026-12-19T10:00', end: '2026-12-19T17:00' };
    expect(entriesFor([add()], ho, hoOhKey)).toEqual([]);
    expect(entriesFor([add()], { ...ho, shadow: true }, hoOhKey)).toEqual([add()]);
  });
  it("returns a two-day add for one day's boss, and not for an auto boss or an alias", () => {
    const a = add({ end: '2026-12-20T17:00' });
    const sat = { ...boss('raid:5:HO_OH:2026-12-16T06:00'), shadow: true, source: 'override' as const, start: '2026-12-19T10:00', end: '2026-12-19T17:00' };
    const alias = { action: 'alias', source: 'x', name: 'x', boss: 'Shadow Ho-Oh' } as const;
    expect(entriesFor([a, alias], sat, hoOhKey)).toEqual([a]);
    expect(entriesFor([a], { ...sat, source: 'auto' }, hoOhKey)).toEqual([]);
  });
});

describe('defaultUntil', () => {
  it('gives a dated boss its end plus one day, and an undated one a week from now', () => {
    expect(defaultUntil(boss(GENGAR), now)).toBe('2026-12-16T22:00');
    expect(defaultUntil(boss('raid:1:BAGON:2026-12-10T03:17Z'), now)).toBe('2026-12-20T09:00');
  });
});

describe('formatOverrides', () => {
  it('writes [] for none, and one entry per line that parses back', () => {
    expect(formatOverrides([])).toBe('[]\n');
    const entries: Overrides = [{ action: 'remove', boss: GENGAR, until: '2026-12-16T22:00' }, OverridesSchema.parse([add()])[0]];
    const text = formatOverrides(entries);
    expect(text.split('\n')).toHaveLength(5);
    expect(OverridesSchema.parse(JSON.parse(text))).toEqual(entries);
  });
});

describe('describe', () => {
  const nameOf = (s: string) => ({ [GENGAR]: 'Mega Gengar', 'Shadow Ho-Oh': 'Shadow Ho-Oh', 'Hisuian Zorua': 'Hisuian Zorua' })[s] ?? s;
  it('gives one string per action', () => {
    expect(describeEntry({ action: 'edit', boss: GENGAR, set: { shiny: true }, until: '2026-12-16T22:00' }, nameOf))
      .toBe('Edit Mega Gengar: shiny on, until Wed Dec 16, 10:00 PM');
    expect(describeEntry({ action: 'remove', boss: GENGAR, until: '2026-12-16T22:00' }, nameOf))
      .toBe('Remove Mega Gengar until Wed Dec 16, 10:00 PM');
    expect(describeEntry(add(), nameOf)).toBe('Add Shadow Ho-Oh, 5-star raid, Sat Dec 19, 10:00 AM to 5:00 PM');
    expect(describeEntry(add({ tier: 'mega', end: '2026-12-20T17:00' }), nameOf))
      .toBe('Add Shadow Ho-Oh, Mega raid, Sat Dec 19, 10:00 AM to Sun Dec 20, 5:00 PM');
    expect(describeEntry({ action: 'alias', source: 'scrapedduck', name: 'Zorua (Hisui)', boss: 'Hisuian Zorua' }, nameOf))
      .toBe('Match "Zorua (Hisui)" to Hisuian Zorua');
  });
});

describe('commitMessage', () => {
  it('cuts the subject at 72 characters and lists every label', () => {
    const labels = ['Edit Mega Gengar: shiny on, until Wed Dec 16, 10:00 PM', 'Remove Latias until Wed Dec 16, 10:00 PM'];
    const msg = commitMessage(labels.map((label) => ({ kind: 'remove', bossId: 'x', until: 'y', label }) as Change));
    const [subject, , ...body] = msg.trimEnd().split('\n');
    expect(subject).toBe('edit: Edit Mega Gengar: shiny on, until Wed Dec 16, 10:00 PM; Remove Latias…'.slice(0, 71) + '…');
    expect(subject).toHaveLength(72);
    expect(subject.endsWith('…')).toBe(true);
    expect(body).toEqual(labels.map((l) => `- ${l}`));
    expect(commitMessage([{ kind: 'remove', bossId: 'x', until: 'y', label: 'Short' }]).split('\n')[0]).toBe('edit: Short');
  });
});
