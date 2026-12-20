import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { diffProblems, formatAlert } from './alerts.ts';
import { BoardInvalid, NoPokedex, OverridesInvalid, run } from './run.ts';
import type { SourceName } from './checks.ts';
import { BossesFileSchema } from '../src/data/schema.ts';
import type { BossesFile } from '../src/data/schema.ts';

type Inputs = Parameters<typeof run>[0];
type Out = ReturnType<typeof run>;

const load = (f: string) => JSON.parse(readFileSync(`pipeline/test-data/${f}`, 'utf8'));
const snap: Record<SourceName, unknown> = {
	'scrapedduck-events': load('scrapedduck-events.json'),
	'scrapedduck-raids': load('scrapedduck-raids.json'),
	'pokemon-go-api': load('pokedex.json'),
	pvpoke: load('pvpoke.json'),
	pokeapi: load('pokeapi-list.json'),
};
const HOUR = 36e5;
const now = new Date(2026, 11, 9, 12, 0);
const later = new Date(now.getTime() + 6 * HOUR);
const utcMinute = (d: Date) => d.toISOString().slice(0, 16) + 'Z';
// update.ts reads prev from disk, so it arrives as plain JSON.
const json = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const overrides = [{ action: 'remove', boss: 'PYUKUMUKU', until: '2027-01-01T00:00' }];
const missingno = [...(snap['scrapedduck-raids'] as unknown[]), { name: 'Missingno', tier: '1-Star Raids', canBeShiny: false }];

const inputs = (over: Partial<Inputs> = {}, bodies: Partial<Record<SourceName, unknown>> = {}): Inputs => ({
	fetched: Object.fromEntries(Object.entries({ ...snap, ...bodies }).map(([k, body]) => [k, { ok: true, body }])) as Inputs['fetched'],
	scrapedDuckCommit: '2026-12-09T10:00:00Z',
	pgaLastModified: null,
	overridesRaw: overrides,
	prev: { board: null, pokedex: null, problems: [] },
	now,
	min: { 'pokemon-go-api': 10, pvpoke: 10, pokeapi: 10 },
	...over,
});
const prevOf = (o: Out, board: BossesFile = o.board) => json({ board, pokedex: o.pokedex, problems: o.problems });
const ids = (ps: { id: string }[]) => ps.map((p) => p.id).sort();
const undated = (b: BossesFile) => b.bosses.filter((x) => x.end === null).map((x) => [x.id, x.start]);
// What update.ts's deliver() would send for this run.
const alertOf = (prev: { problems: Out['problems'] }, r: Out) => {
	const { opened, resolved } = diffProblems(prev.problems, r.problems);
	return formatAlert(opened, resolved);
};

const first = run(inputs());
const warned = () => vi.mocked(console.warn).mock.calls.map((c) => c[0]);

beforeEach(() => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('run', () => {
	it('builds a valid board from the snapshots with no previous data', () => {
		const b = first.board;
		expect(() => BossesFileSchema.parse(b)).not.toThrow();
		expect(first.write).toBe(true);
		expect(b.updatedAt).toBe(utcMinute(now));
		const of = (form: string) => b.bosses.filter((x) => x.form === form);
		expect(of('SLOWBRO_MEGA').map((x) => [x.id, x.cp.max])).toEqual([['raid:mega:SLOWBRO_MEGA:2026-12-02T06:00', 1454]]);
		expect(of('DIALGA').map((x) => [x.id, x.cp.min, x.shiny])).toEqual([['raid:5:SHADOW_DIALGA:2026-12-02T06:00', 2145, true]]);
		expect(b.bosses.filter((x) => x.eventIds.includes('max-mondays-2026-12-07')).map((x) => [x.form, x.battle, x.max])).toEqual([['DEINO', 'max', 'dynamax']]);
		expect(of('PYUKUMUKU')).toEqual([]);
		expect(b.sources).toStrictEqual({
			scrapedduck: { fetchedAt: utcMinute(now), lastModified: '2026-12-09T10:00:00Z' },
			'pokemon-go-api': { fetchedAt: utcMinute(now) },
			pvpoke: { fetchedAt: utcMinute(now) },
			pokeapi: { fetchedAt: utcMinute(now) },
		});
		expect(first.pokedex.SLOWBRO_MEGA.name).toBe('Mega Slowbro');
		// update.ts sends the alert with deliver(); run() only returns the problems.
		expect(first).not.toHaveProperty('alert');
	});

	it('writes nothing on a quiet run 6 hours later and keeps undated starts and ids', () => {
		const prev = prevOf(first);
		const r = run(inputs({ prev, now: later }));
		expect(r.write).toBe(false);
		expect(r.board.updatedAt).toBe(first.board.updatedAt);
		expect(undated(first.board).length).toBeGreaterThan(0);
		expect(undated(r.board)).toEqual(undated(first.board));
		expect(alertOf(prev, r)).toBeNull();
	});

	it('writes once the published board is 24 hours old (the heartbeat)', () => {
		const aged = (h: number) => run(inputs({ prev: prevOf(first, { ...first.board, updatedAt: utcMinute(new Date(later.getTime() - h * HOUR)) }), now: later }));
		expect(aged(23).write).toBe(false);
		expect(aged(24).write).toBe(true);
		const r = aged(25);
		expect(r.write).toBe(true);
		expect(r.board.updatedAt).toBe(utcMinute(later));
		expect(r.board.bosses).toEqual(first.board.bosses);
	});

	it('keeps the previous board and its problems when ScrapedDuck returns []', () => {
		const withName = run(inputs({}, { 'scrapedduck-raids': missingno }));
		expect(ids(withName.problems)).toContain('name:Missingno');
		const prev = prevOf(withName);
		const r = run(inputs({ prev, now: later }, { 'scrapedduck-events': [] }));
		expect(r.board.bosses).toEqual(prev.board!.bosses);
		expect(r.board.events).toEqual(prev.board!.events);
		expect(new Set(r.board.bosses.map((b) => b.id)).size).toBe(r.board.bosses.length);
		// Exactly one new problem: overrides weren't reapplied (that would open override:remove:PYUKUMUKU) and name: carried over.
		expect(ids(r.problems)).toEqual(ids([...prev.problems, { id: 'source:scrapedduck' }]));
		expect(alertOf(prev, r)).toBe(
			"Couldn't fetch scrapedduck (or it returned unusable data), so the site keeps its last data.\nClears by itself once it's back; changes to data/overrides.json wait until then.\n\nhttps://pgohundo.com/edit",
		);
		expect(r.write).toBe(false);
		expect(r.board.sources.scrapedduck).toEqual(prev.board!.sources.scrapedduck);
	});

	it('uses a ScrapedDuck feed with one nameless record, and flags that record', () => {
		const nameless = { eventID: 'nameless', eventType: 'raid-day', start: '2027-03-06T14:00:00.000', end: '2027-03-06T17:00:00.000' };
		const r = run(inputs({}, { 'scrapedduck-events': [...(snap['scrapedduck-events'] as unknown[]), nameless] }));
		expect(ids(r.problems)).toContain('record:nameless');
		expect(ids(r.problems)).not.toContain('source:scrapedduck');
		expect(r.board.bosses).toEqual(first.board.bosses);
	});

	it('never writes an empty board when ScrapedDuck is down and nothing was published', () => {
		const r = run(inputs({}, { 'scrapedduck-raids': '<html>' }));
		expect(r.write).toBe(false);
		expect(r.board.bosses).toEqual([]);
	});

	it('throws OverridesInvalid with the first issue', () => {
		const bad = () => run(inputs({ overridesRaw: [{ action: 'remove', boss: 'X', until: 'soon' }] }));
		expect(bad).toThrow(OverridesInvalid);
		expect(bad).toThrow('data/overrides.json is invalid (0.until: not a valid time), so nothing new was published.\nFix at a computer: correct data/overrides.json.');
	});

	it('falls back to the previous Pokédex, and throws NoPokedex with none', () => {
		const garbage = Array.from({ length: 11 }, () => ({ id: 'X' }));
		for (const body of [[], garbage]) {
			expect(() => run(inputs({}, { 'pokemon-go-api': body }))).toThrow(NoPokedex);
			const r = run(inputs({ prev: { board: null, pokedex: first.pokedex, problems: [] } }, { 'pokemon-go-api': body }));
			expect(r.board.bosses).toEqual(first.board.bosses);
			expect(r.pokedex).toBe(first.pokedex);
			expect(ids(r.problems)).toContain('source:pokemon-go-api');
		}
	});

	it('keeps publishing from the saved Pokédex when a pokemon-go-api record renames its stat keys', () => {
		const pga = json(snap['pokemon-go-api']) as { id: string; stats: Record<string, number> }[];
		const slowbro = pga.find((r) => r.id === 'SLOWBRO')!;
		slowbro.stats = { baseStamina: slowbro.stats.stamina, baseAttack: slowbro.stats.attack, baseDefense: slowbro.stats.defense };
		const r = run(inputs({ prev: { board: null, pokedex: json(first.pokedex), problems: [] } }, { 'pokemon-go-api': pga }));
		expect(r.write).toBe(true);
		expect(r.board.bosses).toEqual(first.board.bosses);
		expect(r.pokedex).toEqual(first.pokedex);
		expect(ids(r.problems)).toEqual(expect.arrayContaining(['source:pokemon-go-api', 'source:pokeapi']));
		expect(warned()).toContain('The new Pokédex is unusable (SLOWBRO has no numeric stats); keeping data/pokemon.json.');
		expect(() => run(inputs({}, { 'pokemon-go-api': pga }))).toThrow(NoPokedex);
	});

	it('keeps publishing from the saved Pokédex when a board boss gets a NaN sprite', () => {
		const list = json(snap.pokeapi) as { results: { name: string; url: string }[] };
		list.results.find((x) => x.name === 'slowbro-mega')!.url = 'https://pokeapi.co/api/v2/pokemon/mega/';
		const r = run(inputs({ prev: { board: null, pokedex: json(first.pokedex), problems: [] } }, { pokeapi: list }));
		expect(r.board.bosses).toEqual(first.board.bosses);
		expect(ids(r.problems)).toEqual(expect.arrayContaining(['source:pokemon-go-api', 'source:pokeapi']));
		expect(warned()).toContain('The new Pokédex is unusable (SLOWBRO_MEGA has no sprite number); keeping data/pokemon.json.');
	});

	it('ignores an unusable saved Pokédex, and throws NoPokedex when the new one is unusable too', () => {
		const saved = json(first.pokedex);
		Object.assign(saved.DIALGA, { ownStats: { attack: 1 } });
		const r = run(inputs({ prev: { board: null, pokedex: saved, problems: [] } }));
		expect(r.pokedex).toEqual(first.pokedex);
		expect(warned()).toEqual(['data/pokemon.json is unusable (DIALGA has no numeric stats); ignoring it.']);
		expect(() => run(inputs({ prev: { board: null, pokedex: saved, problems: [] } }, { 'pokemon-go-api': [] }))).toThrow(
			"Couldn't build the Pokédex: pokemon-go-api or PokeAPI gave no usable data and data/pokemon.json is missing or unusable, so nothing new was published.\nClears by itself once those sources recover.",
		);
	});

	it('says why a build step it skipped failed', () => {
		run(inputs({ prev: { board: null, pokedex: first.pokedex, problems: [] } }, { 'pokemon-go-api': Array.from({ length: 11 }, () => ({ id: 'X' })) }));
		expect(warned()).toEqual([expect.stringMatching(/^Building the Pokédex failed: \S/)]);
		vi.mocked(console.warn).mockClear();
		const r = run(inputs({}, { pvpoke: { pokemon: Array(11).fill(null) } }));
		expect(warned()).toEqual([expect.stringMatching(/^Checking stats against PvPoke failed: \S/)]);
		expect(ids(r.problems)).toContain('source:pvpoke');
	});

	it('carries stats problems for board forms while PvPoke is down, and drops board problems that rebuilt', () => {
		const old = [{ id: 'stats:DIALGA', message: 'x' }, { id: 'stats:MEWTWO', message: 'y' }, { id: 'name:Gone', message: 'z' }];
		const r = run(inputs({ prev: { board: null, pokedex: null, problems: old } }, { pvpoke: {} }));
		expect(ids(r.problems)).toContain('source:pvpoke');
		expect(ids(r.problems)).toContain('stats:DIALGA');
		expect(ids(r.problems)).not.toContain('stats:MEWTWO');
		expect(ids(r.problems)).not.toContain('name:Gone');
		expect(ids(first.problems)).not.toContain('stats:DIALGA');
	});

	it('keeps Armored Mewtwo from the saved Pokédex while PvPoke is down', () => {
		expect(first.pokedex.MEWTWO_ARMORED?.name).toBe('Armored Mewtwo');
		const r = run(inputs({ prev: { board: null, pokedex: json(first.pokedex), problems: [] } }, { pvpoke: {} }));
		expect(r.pokedex.MEWTWO_ARMORED).toEqual(first.pokedex.MEWTWO_ARMORED);
		expect(run(inputs({}, { pvpoke: {} })).pokedex.MEWTWO_ARMORED).toBeUndefined();
	});

	it('opens a problem when PvPoke answers without a usable Armored Mewtwo, and keeps it while PvPoke is down', () => {
		const pvp = json(snap.pvpoke) as { pokemon: { speciesId: string; baseStats: object }[] };
		pvp.pokemon.find((m) => m.speciesId === 'mewtwo_armored')!.baseStats = {};
		const saved = { board: null, pokedex: json(first.pokedex), problems: [] };
		expect(ids(first.problems)).not.toContain('pvpoke-form:MEWTWO_ARMORED');

		const kept = run(inputs({ prev: saved }, { pvpoke: pvp }));
		expect(kept.pokedex.MEWTWO_ARMORED).toEqual(first.pokedex.MEWTWO_ARMORED);
		expect(kept.problems.find((p) => p.id === 'pvpoke-form:MEWTWO_ARMORED')?.message).toMatch(/^PvPoke has no usable record for Armored Mewtwo, so the site keeps its saved stats/);

		const none = run(inputs({}, { pvpoke: pvp }));
		expect(none.pokedex.MEWTWO_ARMORED).toBeUndefined();
		expect(none.problems.find((p) => p.id === 'pvpoke-form:MEWTWO_ARMORED')?.message).toMatch(/so it's missing from the site/);

		const down = run(inputs({ prev: { ...saved, problems: kept.problems } }, { pvpoke: {} }));
		expect(ids(down.problems)).toContain('pvpoke-form:MEWTWO_ARMORED');
		expect(ids(run(inputs({ prev: saved }, { pvpoke: {} })).problems)).not.toContain('pvpoke-form:MEWTWO_ARMORED');
	});

	it('throws BoardInvalid instead of publishing a board that fails the schema', () => {
		const typo = [{ action: 'edit', boss: 'SLOWBRO_MEGA', set: { end: '2026-12-01T00:00' }, until: '2027-01-01T00:00' }];
		const bad = () => run(inputs({ overridesRaw: typo }));
		expect(bad).toThrow(BoardInvalid);
		expect(bad).toThrow(/^The new board failed validation, so nothing new was published: Mega Slowbro \(raid:mega:SLOWBRO_MEGA:[^)]+\) end: end must be after start\.\nFix on the edit page: delete that boss's fix under Your fixes\.$/);
		// Not a boss: no promise about a boss's override.
		expect(new BoardInvalid('events.0.start: not a valid time').message).toBe(
			"The new board failed validation, so nothing new was published: events.0.start: not a valid time.\nFix at a computer: check data/overrides.json, then the Update data step's log.",
		);
	});

	it('writes when the content changes, however fresh the last update', () => {
		const gone = { ...first.board.bosses[0], id: 'raid:5:GONE:2026-12-02T06:00' };
		const lostBoss = run(inputs({ prev: prevOf(first, { ...first.board, bosses: [...first.board.bosses, gone] }), now: later }));
		expect(lostBoss.write).toBe(true);
		expect(lostBoss.board.updatedAt).toBe(utcMinute(later));
		const renamed = first.board.events.map((e, i) => (i ? e : { ...e, name: 'Renamed' }));
		const eventOnly = run(inputs({ prev: prevOf(first, { ...first.board, events: renamed }), now: later }));
		expect(eventOnly.write).toBe(true);
		expect(eventOnly.board.updatedAt).toBe(utcMinute(later));
	});

	it('treats a ScrapedDuck build with no bosses as unusable', () => {
		const r = run(inputs({ prev: prevOf(first), now: later }, {
			'scrapedduck-events': [{ name: 'Nothing' }],
			'scrapedduck-raids': [{ name: 'Missingno', tier: '1-Star Raids' }],
		}));
		expect(r.board.bosses).toEqual(first.board.bosses);
		expect(ids(r.problems)).toEqual(ids([...first.problems, { id: 'source:scrapedduck' }]));
		expect(r.write).toBe(false);
	});

	it('skips the heartbeat while ScrapedDuck is down, so the stale banner can show', () => {
		const old = { ...first.board, updatedAt: utcMinute(new Date(later.getTime() - 25 * HOUR)) };
		const r = run(inputs({ prev: prevOf(first, old), now: later }, { 'scrapedduck-events': [] }));
		expect(r.write).toBe(false);
		expect(r.board.updatedAt).toBe(old.updatedAt);
	});

	it('skips the heartbeat while ScrapedDuck answers but has stopped updating, or its date is unknown', () => {
		const old = { ...first.board, updatedAt: utcMinute(new Date(later.getTime() - 25 * HOUR)) };
		for (const commit of ['2026-12-01T10:00:00Z', null]) {
			const r = run(inputs({ prev: prevOf(first, old), now: later, scrapedDuckCommit: commit }));
			expect(ids(r.problems)).toContain('stale:scrapedduck');
			expect(r.write).toBe(false);
			expect(r.board.updatedAt).toBe(old.updatedAt);
		}
	});

	it('keeps a stale problem open while its date is unknown', () => {
		const stale = [{ id: 'stale:scrapedduck', message: 's' }, { id: 'stale:pokemon-go-api', message: 'p' }];
		const prev = { board: null, pokedex: null, problems: stale };
		const blind = run(inputs({ scrapedDuckCommit: null, pgaLastModified: null, prev }));
		expect(ids(blind.problems)).toEqual(expect.arrayContaining(['stale:pokemon-go-api', 'stale:scrapedduck']));
		const seen = run(inputs({ pgaLastModified: new Date(now.getTime() - 864e5).toUTCString(), prev }));
		expect(ids(seen.problems)).not.toContain('stale:scrapedduck');
		expect(ids(seen.problems)).not.toContain('stale:pokemon-go-api');
	});

	it('recomputes sprite problems from the Pokédex in use', () => {
		const dex = json(first.pokedex);
		dex.SLOWBRO_MEGA.pokeapiMatched = false;
		const r = run(inputs({ prev: { board: null, pokedex: dex, problems: [] } }, { 'pokemon-go-api': [] }));
		expect(ids(r.problems)).toContain('sprite:SLOWBRO_MEGA');
		expect(ids(first.problems)).not.toContain('sprite:SLOWBRO_MEGA');
	});

	it('refuses an end edit on an undated boss, so its id and start hold across runs', () => {
		const edit = [{ action: 'edit', boss: 'PYUKUMUKU', set: { end: '2026-12-16T06:00' }, until: '2026-12-17T00:00' }];
		const pyuk = (r: Out) => r.board.bosses.filter((x) => x.form === 'PYUKUMUKU').map((x) => [x.id, x.start, x.end]);
		const a = run(inputs({ overridesRaw: edit }));
		const b = run(inputs({ overridesRaw: edit, prev: prevOf(a), now: later }));
		expect(pyuk(a)).toEqual([[`raid:3:PYUKUMUKU:${utcMinute(now)}`, utcMinute(now), null]]);
		expect(pyuk(b)).toEqual(pyuk(a));
		expect(ids(b.problems)).toContain('override:edit:PYUKUMUKU');
		expect(b.write).toBe(false);
	});

	it('keeps an undated boss removed by id on later runs, though its first-seen stamp restarts', () => {
		const u = first.board.bosses.find((b) => b.end === null)!;
		const o = [{ action: 'remove', boss: u.id, until: '2026-12-16T12:00' }];
		const twin = (r: Out) => r.board.bosses.filter((b) => b.end === null && b.form === u.form && b.shadow === u.shadow);
		let prev = prevOf(first);
		// The remove's own run, then two more, each against the last output.
		for (const h of [6, 12, 18]) {
			const r = run(inputs({ overridesRaw: o, prev, now: new Date(now.getTime() + h * HOUR) }));
			expect(twin(r)).toEqual([]);
			expect(ids(r.problems).filter((id) => id.startsWith('override:remove:'))).toEqual([]);
			prev = prevOf(r);
		}
	});

	it('alerts on a new problem once', () => {
		const a = run(inputs({}, { 'scrapedduck-raids': missingno }));
		expect(alertOf({ problems: [] }, a)).toContain('Couldn\'t match "Missingno" to a Pokémon, so it\'s missing from the site.');
		const b = run(inputs({ prev: prevOf(a) }, { 'scrapedduck-raids': missingno }));
		expect(alertOf(prevOf(a), b)).toBeNull();
		expect(b.write).toBe(false);
	});

	it('keeps a raid drop open on the next run, when the board it compares against is already low', () => {
		const live = first.board.bosses.filter((b) => b.battle === 'raid' && b.end === null);
		const extra = Array.from({ length: 2 * first.board.bosses.length }, (_, i) => ({ ...live[0], id: `raid:1:EXTRA${i}` }));
		const dropped = run(inputs({ prev: prevOf(first, { ...first.board, bosses: [...first.board.bosses, ...extra] }), now: later }));
		expect(ids(dropped.problems)).toContain('drop:raids');
		const next = run(inputs({ prev: prevOf(dropped), now: new Date(later.getTime() + 6 * HOUR) }));
		expect(next.problems.find((p) => p.id === 'drop:raids')).toEqual(dropped.problems.find((p) => p.id === 'drop:raids'));
		expect(alertOf(prevOf(dropped), next)).toBeNull();
	});
});
