import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildPokedex } from './pokedex.ts';
import { buildBoard, makeBoss } from './board.ts';
import { parseName } from './normalize.ts';
import { OverridesSchema, aliasesFrom, applyOverrides } from './overrides.ts';
import { BossesFileSchema } from '../src/data/schema.ts';

const load = (f: string) => JSON.parse(readFileSync(`pipeline/test-data/${f}`, 'utf8'));
const dex = buildPokedex(load('pokedex.json'), load('pokeapi-list.json'));
const now = new Date(2026, 11, 9, 12, 0);
const board = buildBoard(load('scrapedduck-events.json'), load('scrapedduck-raids.json'), dex, {}, null, now);
const run = (raw: unknown[], b: Pick<typeof board, 'bosses' | 'events'> = board) => applyOverrides(b, OverridesSchema.parse(raw), dex, now);
const ofForm = <T extends { form: string }>(b: { bosses: T[] }, form: string) => b.bosses.filter((x) => x.form === form);

const deino = {
	action: 'add', boss: 'Deino', battle: 'max', tier: 1, max: 'dynamax', start: '2026-12-12T14:00', end: '2026-12-12T17:00',
	event: 'Max Battle Day', region: null, costume: null, shiny: false,
};

describe('remove', () => {
	it('drops the boss by form', () => {
		const out = run([{ action: 'remove', boss: 'SLOWBRO_MEGA', until: '2027-01-01T00:00' }]);
		expect(ofForm(out, 'SLOWBRO_MEGA')).toHaveLength(0);
		expect(out.bosses).toHaveLength(board.bosses.length - 1);
	});
	it('drops by exact id when boss has a colon', () => {
		const id = ofForm(board, 'DIALGA')[0].id;
		const out = run([{ action: 'remove', boss: id, until: '2027-01-01T00:00' }]);
		expect(out.bosses.map((b) => b.id)).not.toContain(id);
		expect(out.bosses).toHaveLength(board.bosses.length - 1);
	});
	it('never matches a dated boss by its id stem', () => {
		const d = ofForm(board, 'DIALGA')[0];
		const stamped = { ...board, bosses: [{ ...d, id: `${d.id}Z` }] };
		const out = run([{ action: 'remove', boss: `${d.id.slice(0, -5)}00:00Z`, until: '2027-01-01T00:00' }], stamped);
		expect(out.bosses).toHaveLength(1);
	});
	it('ignores an expired entry', () => {
		const out = run([{ action: 'remove', boss: 'SLOWBRO_MEGA', until: '2026-12-09T11:59' }]);
		expect(out.bosses).toEqual(board.bosses);
	});
	it('leaves bosses outside its window', () => {
		const out = run([{ action: 'remove', boss: 'SLOWBRO_MEGA', start: '2026-12-20T00:00', until: '2027-01-01T00:00' }]);
		expect(ofForm(out, 'SLOWBRO_MEGA')).toHaveLength(1);
	});
});

describe('edit', () => {
	it('sets shiny and marks the boss as an override without touching the input', () => {
		const before = ofForm(board, 'SLOWBRO_MEGA')[0];
		const out = run([{ action: 'edit', boss: 'SLOWBRO_MEGA', set: { shiny: !before.shiny }, until: '2027-01-01T00:00' }]);
		expect(ofForm(out, 'SLOWBRO_MEGA')[0]).toMatchObject({ shiny: !before.shiny, source: 'override' });
		expect(before.source).toBe('auto');
	});
	it('recomputes cp.min and boostedMin from ivFloor', () => {
		const before = ofForm(board, 'DIALGA')[0];
		const out = run([{ action: 'edit', boss: 'DIALGA', set: { ivFloor: 7 }, until: '2027-01-01T00:00' }]);
		const d = ofForm(out, 'DIALGA')[0];
		expect(d.cp.min).toBeGreaterThan(before.cp.min!);
		expect(d.cp.boostedMin).toBeGreaterThan(before.cp.boostedMin!);
		expect(d.cp.max).toBe(before.cp.max);
	});
	it('replaces cp as given', () => {
		const cp = { min: 1, max: 2, boostedMin: null, boostedMax: 4 };
		const out = run([{ action: 'edit', boss: 'DIALGA', set: { ivFloor: 7, cp }, until: '2027-01-01T00:00' }]);
		expect(ofForm(out, 'DIALGA')[0].cp).toEqual(cp);
	});
});

describe('misses and rebuilds', () => {
	it('opens a problem when a remove or edit matches nothing', () => {
		const out = run([
			{ action: 'remove', boss: 'NOPE', until: '2027-01-01T00:00' },
			{ action: 'edit', boss: 'NOPE', set: { shiny: true }, until: '2027-01-01T00:00' },
		]);
		expect(out.problems).toEqual([
			{ id: 'override:remove:NOPE', message: "Override #1 (remove NOPE) didn't match any boss on the board, so it does nothing.\nFix on the edit page: correct or delete it under Your fixes." },
			{ id: 'override:edit:NOPE', message: "Override #2 (edit NOPE) didn't match any boss on the board, so it does nothing.\nFix on the edit page: correct or delete it under Your fixes." },
		]);
	});
	it('rebuilds name, sprite, and cp when form is edited, and recomputes the id', () => {
		const slow = ofForm(board, 'SLOWBRO_MEGA')[0];
		const out = run([{ action: 'edit', boss: 'SLOWBRO_MEGA', set: { form: 'DEINO', catchForm: 'DEINO', ivFloor: 7 }, until: '2027-01-01T00:00' }]);
		const b = out.bosses.find((x) => x.form === 'DEINO' && x.tier === 'mega')!;
		const fresh = makeBoss(parseName('Deino', dex, {})!, { battle: 'raid', tier: 'mega', start: slow.start, end: slow.end, eventIds: [], shiny: false }, dex);
		expect(b).toMatchObject({ name: 'Deino', catchName: null, sprite: fresh.sprite, weather: fresh.weather, id: fresh.id });
		expect(b.cp.max).toBe(fresh.cp.max);
		expect(b.cp.max).not.toBe(slow.cp.max);
		expect(b.cp.min).toBeLessThan(fresh.cp.min!);
	});
	it('keeps the old id and opens a problem when a form edit collides', () => {
		const slow = ofForm(board, 'SLOWBRO_MEGA')[0];
		const twin = makeBoss(parseName('Deino', dex, {})!, { battle: 'raid', tier: 'mega', start: slow.start, end: slow.end, eventIds: [], shiny: false }, dex);
		const out = run([
			{ ...deino, battle: 'raid', tier: 'mega', max: null, start: slow.start, end: '2027-01-01T00:00', event: undefined },
			{ action: 'edit', boss: 'SLOWBRO_MEGA', set: { form: 'DEINO', catchForm: 'DEINO' }, until: '2027-01-01T00:00' },
		]);
		const ids = out.bosses.map((b) => b.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids).toContain(slow.id);
		expect(ids).toContain(twin.id);
		expect(out.problems.map((p) => p.message)).toEqual([
			'Override #2 would give Deino the same id as another boss, so it kept its old id.\nFix on the edit page: correct or delete it under Your fixes.',
		]);
		expect(ofForm(out, 'DEINO').find((b) => b.id === slow.id)).toMatchObject({ name: 'Deino', source: 'override' });
		expect(BossesFileSchema.safeParse({ updatedAt: '2026-12-09T12:00', sources: {}, ...out }).success).toBe(true);
	});
	it('leaves the boss unchanged for an unknown form', () => {
		const out = run([{ action: 'edit', boss: 'SLOWBRO_MEGA', set: { form: 'NOPE', shiny: true }, until: '2027-01-01T00:00' }]);
		expect(out.bosses).toEqual(board.bosses);
		expect(out.problems.map((p) => p.id)).toEqual(['override:edit:SLOWBRO_MEGA']);
	});
	it('recomputes id when tier or start is edited', () => {
		const out = run([{ action: 'edit', boss: 'SLOWBRO_MEGA', set: { start: '2026-12-03T06:00' }, until: '2027-01-01T00:00' }]);
		expect(ofForm(out, 'SLOWBRO_MEGA')[0].id).toBe('raid:mega:SLOWBRO_MEGA:2026-12-03T06:00');
	});
	it('keeps problem ids when the file is reordered, numbering only repeats', () => {
		const nope = (action: string) => ({ action, boss: 'NOPE', ...(action === 'edit' && { set: { shiny: true } }), until: '2027-01-01T00:00' });
		const list = [nope('remove'), { ...deino, boss: 'Notamon' }, nope('edit'), nope('remove')];
		const ids = (raw: unknown[]) => run(raw).problems.map((p) => p.id).sort();
		expect(ids(list)).toEqual(['override:add:Notamon', 'override:edit:NOPE', 'override:remove:NOPE', 'override:remove:NOPE:2']);
		expect(ids([...list].reverse())).toEqual(ids(list));
		expect(run(list).problems.find((p) => p.id === 'override:edit:NOPE')!.message).toContain('Override #3 (edit NOPE)');
	});
	it('refuses to change end, form, or catchForm on an undated boss, and still edits its tier', () => {
		const pyuk = ofForm(board, 'PYUKUMUKU')[0];
		expect(pyuk.end).toBeNull();
		for (const set of [{ end: '2026-12-16T06:00' }, { form: 'DEINO' }, { catchForm: 'DEINO', shiny: true }]) {
			const out = run([{ action: 'edit', boss: 'PYUKUMUKU', set, until: '2027-01-01T00:00' }]);
			expect(ofForm(out, 'PYUKUMUKU')).toEqual([pyuk]);
			const field = Object.keys(set)[0];
			expect(out.problems).toEqual([{
				id: 'override:edit:PYUKUMUKU',
				message: `Override #1 can't change ${field} on Pyukumuku while its end date is open, so that change wasn't made.\nFix on the edit page: correct or delete it under Your fixes.`,
			}]);
		}
		const tier = run([{ action: 'edit', boss: 'PYUKUMUKU', set: { tier: 5 }, until: '2027-01-01T00:00' }]);
		expect(ofForm(tier, 'PYUKUMUKU')[0]).toMatchObject({ tier: 5, start: pyuk.start, end: null });
		expect(tier.problems).toEqual([]);
	});
});

describe('add', () => {
	it('puts a Max Battle Day boss in a new event on its own date', () => {
		const out = run([deino]);
		const b = out.bosses.find((x) => x.start === '2026-12-12T14:00')!;
		expect(b).toMatchObject({ form: 'DEINO', max: 'dynamax', source: 'override', shiny: false });
		expect(b.cp).toMatchObject({ max: 606, boostedMax: null });
		const e = out.events.find((x) => x.id === b.eventIds[0])!;
		expect(e).toMatchObject({ id: 'max-battle-day-2026-12-12', kind: 'max-battle-day', start: '2026-12-12T14:00', featured: true });
		expect(out.events.find((x) => x.start.startsWith('2027-01-23'))!.id).not.toBe(e.id);
	});
	it('attaches to a same-named event whose window overlaps', () => {
		const jan = board.events.find((e) => e.start.startsWith('2027-01-23'))!;
		const out = run([{ ...deino, start: '2027-01-23T15:00', end: '2027-01-23T16:00' }]);
		expect(out.events).toHaveLength(board.events.length);
		expect(out.bosses.find((x) => x.start === '2027-01-23T15:00')!.eventIds).toEqual([jan.id]);
	});
	it('splits a featured multi-day add into one event and one boss per day', () => {
		const out = run([{ ...deino, event: 'Max Battle Weekend', start: '2026-12-12T14:00', end: '2026-12-13T17:00' }]);
		expect(out.events.filter((e) => e.name === 'Max Battle Weekend').map(({ id, kind, start, end, featured }) => ({ id, kind, start, end, featured }))).toEqual([
			{ id: 'max-battle-weekend-2026-12-12', kind: 'max-battle-weekend', start: '2026-12-12T14:00', end: '2026-12-12T17:00', featured: true },
			{ id: 'max-battle-weekend-2026-12-13', kind: 'max-battle-weekend', start: '2026-12-13T14:00', end: '2026-12-13T17:00', featured: true },
		]);
		expect(ofForm(out, 'DEINO').filter((b) => b.source === 'override').map((b) => [b.start, b.end, b.eventIds])).toEqual([
			['2026-12-12T14:00', '2026-12-12T17:00', ['max-battle-weekend-2026-12-12']],
			['2026-12-13T14:00', '2026-12-13T17:00', ['max-battle-weekend-2026-12-13']],
		]);
		expect(BossesFileSchema.safeParse({ updatedAt: '2026-12-09T12:00', sources: {}, ...out }).success).toBe(true);
	});
	it('keeps an add ending at midnight to one day, and puts a block only in the day that holds it', () => {
		const late = run([{ ...deino, start: '2026-12-12T20:00', end: '2026-12-13T00:00' }]);
		expect(late.events.filter((e) => e.name === 'Max Battle Day').map((e) => [e.id, e.kind, e.end])).toEqual([
			['max-battle-day-january-2027', 'max-battle-day', '2027-01-23T17:00'],
			['max-battle-day-2026-12-12', 'max-battle-day', '2026-12-13T00:00'],
		]);
		const block = { name: 'Sunday', start: '2026-12-13T14:00', end: '2026-12-13T15:00' };
		const out = run([{ ...deino, event: 'Max Battle Weekend', start: '2026-12-12T14:00', end: '2026-12-13T17:00', block }]);
		expect(out.problems).toEqual([]);
		expect(out.events.filter((e) => e.blocks.length).map((e) => e.id)).toEqual(['max-battle-weekend-2026-12-13']);
		expect(ofForm(out, 'DEINO').filter((b) => b.source === 'override').map((b) => b.blockId)).toEqual([null, 'max-battle-weekend-2026-12-13-sunday']);
		expect(BossesFileSchema.safeParse({ updatedAt: '2026-12-09T12:00', sources: {}, ...out }).success).toBe(true);
	});
	it('falls back to kind other for an unrecognized event name', () => {
		const out = run([{ ...deino, event: 'Mystery Day' }]);
		expect(out.events.find((e) => e.id === 'mystery-day-2026-12-12')!.kind).toBe('other');
	});
	it('is idempotent, on the raw board and on its own output', () => {
		const list = [deino, { action: 'edit', boss: 'DIALGA', set: { ivFloor: 7 }, until: '2027-01-01T00:00' }];
		const once = run(list);
		const twice = run(list, once);
		expect(twice).toEqual(once);
		const ids = twice.bosses.map((b) => b.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(twice.events).toHaveLength(board.events.length + 1);
	});
	it('creates a block once and sets blockId', () => {
		const withBlock = { ...deino, block: { name: 'Morning', start: '2026-12-12T14:00', end: '2026-12-12T15:00' } };
		const out = run([withBlock, { ...withBlock, boss: 'Slowbro' }]);
		const e = out.events.find((x) => x.id === 'max-battle-day-2026-12-12')!;
		expect(e.blocks).toEqual([{ id: 'max-battle-day-2026-12-12-morning', name: 'Morning', start: '2026-12-12T14:00', end: '2026-12-12T15:00' }]);
		expect(out.bosses.filter((b) => b.blockId === e.blocks[0].id)).toHaveLength(2);
		expect(BossesFileSchema.safeParse({ updatedAt: '2026-12-09T12:00', sources: {}, ...out }).success).toBe(true);
	});
	it('opens a problem for a block outside its event and does not extend the event', () => {
		const out = run([{ ...deino, block: { name: 'Late', start: '2026-12-12T18:00', end: '2026-12-12T19:00' } }]);
		expect(out.problems.map((p) => p.message)).toEqual([`Override #1 puts block "Late" outside its event's hours, so the block isn't shown.\nFix on the edit page: correct or delete it under Your fixes.`]);
		const e = out.events.find((x) => x.id === 'max-battle-day-2026-12-12')!;
		expect(e.blocks).toEqual([]);
		expect(e.end).toBe('2026-12-12T17:00');
	});
	it('opens a problem and skips an unknown boss', () => {
		const out = run([deino, { ...deino, boss: 'Notamon' }]);
		expect(out.problems.map((p) => p.id)).toEqual(['override:add:Notamon']);
		expect(out.bosses).toHaveLength(board.bosses.length + 1);
	});
	it('ignores an add that has ended', () => {
		expect(run([{ ...deino, start: '2026-12-01T14:00', end: '2026-12-01T17:00' }]).bosses).toEqual(board.bosses);
	});
});

describe('schema', () => {
	it('returns the alias map', () => {
		const o = OverridesSchema.parse([{ action: 'alias', source: 'scrapedduck', name: 'Mr Mime', boss: 'MR_MIME' }]);
		expect(aliasesFrom(o)).toEqual({ 'Mr Mime': 'MR_MIME' });
	});
	it('rejects an unknown action', () => {
		expect(OverridesSchema.safeParse([{ action: 'explode', boss: 'X' }]).success).toBe(false);
	});
	// Not the committed data/overrides.json: CI runs these tests after the pipeline, and a test on live data would
	// stop the deploy and the problems.json commit that update.ts already handles with its own alert.
	it('accepts every example in the README', () => {
		const examples = [...readFileSync('README.md', 'utf8').matchAll(/```json\n(.+)\n```/g)].map((m) => JSON.parse(m[1]));
		expect(examples.map((x) => x.action)).toEqual(['remove', 'edit', 'add', 'alias']);
		expect(OverridesSchema.safeParse(examples).success).toBe(true);
		expect(examples[3]).toMatchObject({ source: 'scrapedduck' });
	});
});
