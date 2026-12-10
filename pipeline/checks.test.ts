import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MIN_RECORDS, runChecks, validSource } from './checks.ts';
import { buildBoard } from './board.ts';
import { buildPokedex } from './pokedex.ts';
import type { Boss, PgEvent } from '../src/data/schema.ts';
import type { Problem } from './problems.ts';

const load = (f: string) => JSON.parse(readFileSync(`pipeline/test-data/${f}`, 'utf8'));
const now = new Date(2026, 11, 9, 12, 0);
const board = buildBoard(load('scrapedduck-events.json'), load('scrapedduck-raids.json'), buildPokedex(load('pokedex.json'), load('pokeapi-list.json')), {}, null, now);
const sources = [{ name: 'scrapedduck-events', ok: true }];
const base = { board: { bosses: [] as Boss[], events: [] as PgEvent[], problems: [] }, prevBoard: null, prevProblems: [] as Problem[], sources, scrapedDuckCommit: now.toISOString(), pgaLastModified: null, now };
const ids = (r: ReturnType<typeof runChecks>) => r.map((p) => p.id);
const boss = (id: string, over: Partial<Boss> = {}): Boss => ({ ...board.bosses[0], id, battle: 'raid', start: '2026-12-01T00:00', end: null, eventIds: [], ...over });
const raids = (n: number) => Array.from({ length: n }, (_, i) => boss(`r${i}`));
const event = (id: string, kind: PgEvent['kind'], start: string, end: string): PgEvent => ({ id, name: `Name ${id}`, kind, start, end, featured: true, blocks: [] });
const prevOf = (n: number) => ({ updatedAt: '2026-12-08T00:00', sources: {}, bosses: raids(n), events: [] });
const days = (n: number) => new Date(now.getTime() - n * 864e5).toISOString();
const list = (n: number) => Array.from({ length: n }, (_, i) => ({ i }));

describe('validSource', () => {
	it('accepts the ScrapedDuck snapshots', () => {
		expect(validSource('scrapedduck-events', load('scrapedduck-events.json'))).toBe(true);
		expect(validSource('scrapedduck-raids', load('scrapedduck-raids.json'))).toBe(true);
	});
	it('rejects empty, text, and wrong-shape bodies', () => {
		for (const n of ['scrapedduck-events', 'scrapedduck-raids'] as const)
			for (const b of [[], '<html>', {}, [{ x: 1 }], [{ name: 1 }]]) expect(validSource(n, b)).toBe(false);
		for (const n of ['pokemon-go-api', 'pvpoke', 'pokeapi'] as const) for (const b of [[], '<html>', {}, null]) expect(validSource(n, b)).toBe(false);
	});
	it('accepts a ScrapedDuck feed with a nameless record among named ones', () => {
		for (const n of ['scrapedduck-events', 'scrapedduck-raids'] as const) expect(validSource(n, [{ name: 'A' }, { x: 1 }, null])).toBe(true);
	});
	it('needs more than 900 records', () => {
		expect(MIN_RECORDS).toEqual({ 'pokemon-go-api': 900, pvpoke: 900, pokeapi: 900 });
		expect(validSource('pokemon-go-api', list(901))).toBe(true);
		expect(validSource('pokemon-go-api', list(900))).toBe(false);
		expect(validSource('pvpoke', { pokemon: list(901) })).toBe(true);
		expect(validSource('pvpoke', { pokemon: list(900) })).toBe(false);
		expect(validSource('pvpoke', list(901))).toBe(false);
		expect(validSource('pokeapi', { results: list(901) })).toBe(true);
		expect(validSource('pokeapi', { results: list(900) })).toBe(false);
		expect(validSource('pokeapi', { pokemon: list(901) })).toBe(false);
	});
	it('accepts the trimmed snapshots with a lowered minimum', () => {
		const min = { 'pokemon-go-api': 10, pvpoke: 10, pokeapi: 10 };
		expect(validSource('pokemon-go-api', load('pokedex.json'), min)).toBe(true);
		expect(validSource('pvpoke', load('pvpoke.json'), min)).toBe(true);
		expect(validSource('pokeapi', load('pokeapi-list.json'), min)).toBe(true);
		expect(validSource('pvpoke', load('pvpoke.json'))).toBe(false);
	});
});

describe('runChecks', () => {
	it('reports nothing for a healthy run', () => {
		expect(runChecks({ ...base, board })).toEqual(expect.not.arrayContaining([expect.objectContaining({ id: expect.stringMatching(/^(source|stale|drop)/) })]));
	});
	it('reports a failed source', () => {
		const r = runChecks({ ...base, sources: [{ name: 'pvpoke', ok: false }] });
		expect(r).toEqual([{ id: 'source:pvpoke', message: "Couldn't fetch pvpoke (or it returned unusable data), so the site keeps its last data.\nClears by itself once it's back." }]);
	});
	it('flags stale sources past their limits only', () => {
		expect(ids(runChecks({ ...base, scrapedDuckCommit: days(3) }))).toEqual(['stale:scrapedduck']);
		expect(ids(runChecks({ ...base, scrapedDuckCommit: days(1) }))).toEqual([]);
		expect(ids(runChecks({ ...base, pgaLastModified: new Date(now.getTime() - 46 * 864e5).toUTCString() }))).toEqual(['stale:pokemon-go-api']);
		expect(ids(runChecks({ ...base, pgaLastModified: new Date(now.getTime() - 44 * 864e5).toUTCString() }))).toEqual([]);
	});
	it('flags a freshness date it can’t read', () => {
		const r = runChecks({ ...base, scrapedDuckCommit: 'yesterday', pgaLastModified: 'Not a date' });
		expect(r).toEqual([
			{ id: 'stale:scrapedduck', message: "Couldn't read when ScrapedDuck last updated, so there's no telling whether its data is stale.\nClears by itself once the date can be read." },
			{ id: 'stale:pokemon-go-api', message: "Couldn't read when pokemon-go-api last updated, so there's no telling whether its data is stale.\nClears by itself once the date can be read." },
		]);
		// Without ScrapedDuck's date a frozen feed would look fresh; pokemon-go-api's header is optional.
		expect(ids(runChecks({ ...base, scrapedDuckCommit: null, pgaLastModified: null }))).toEqual(['stale:scrapedduck']);
	});
	it('says override changes wait while ScrapedDuck is down', () => {
		expect(runChecks({ ...base, sources: [{ name: 'scrapedduck', ok: false }] })[0].message).toMatch(/; changes to data\/overrides\.json wait until then\.$/);
	});
	it('flags a drop in live raids', () => {
		const cur = (n: number) => ({ ...base.board, bosses: raids(n) });
		expect(ids(runChecks({ ...base, board: cur(0), prevBoard: prevOf(14) }))).toEqual(['drop:raids']);
		expect(ids(runChecks({ ...base, board: cur(6), prevBoard: prevOf(14) }))).toEqual(['drop:raids']);
		expect(ids(runChecks({ ...base, board: cur(13), prevBoard: prevOf(14) }))).toEqual([]);
		expect(ids(runChecks({ ...base, board: cur(0), prevBoard: null }))).toEqual([]);
		expect(ids(runChecks({ ...base, board: cur(0), prevBoard: prevOf(0) }))).toEqual([]);
	});
	it('keeps a raid drop open, with its count from before the drop, until half the raids are back', () => {
		const cur = (n: number) => ({ ...base.board, bosses: raids(n) });
		const [opened] = runChecks({ ...base, board: cur(3), prevBoard: prevOf(14) });
		expect(opened).toEqual({ id: 'drop:raids', message: 'Live raid bosses fell from 14 to 3.\nCompare the site with Leek Duck; if bosses are missing, fix at a computer: add them in data/overrides.json.', baseline: 14 });
		// The next run compares against a board that's already low; the drop stays open.
		const prevProblems = JSON.parse(JSON.stringify([opened]));
		expect(runChecks({ ...base, board: cur(3), prevBoard: prevOf(3), prevProblems })).toEqual([opened]);
		expect(runChecks({ ...base, board: cur(6), prevBoard: prevOf(3), prevProblems })).toEqual([{ ...opened, message: opened.message.replace('to 3', 'to 6') }]);
		expect(runChecks({ ...base, board: cur(7), prevBoard: prevOf(6), prevProblems })).toEqual([]);
	});
	it('counts only live raids, not max battles or ended ones', () => {
		const bosses = [...raids(2), boss('m', { battle: 'max' }), boss('old', { end: '2026-12-02T00:00' })];
		expect(ids(runChecks({ ...base, board: { ...base.board, bosses }, prevBoard: prevOf(4) }))).toEqual([]);
		expect(ids(runChecks({ ...base, board: { ...base.board, bosses: [boss('m', { battle: 'max' })] }, prevBoard: prevOf(4) }))).toEqual(['drop:raids']);
	});
	it('flags a featured event with no bosses within 14 days', () => {
		const run = (start: string, end: string) =>
			runChecks({ ...base, board: { ...base.board, events: [event('mbd', 'max-battle-day', start, end)] } });
		const r = run('2026-12-20T10:00', '2026-12-20T17:00');
		expect(r).toEqual([{ id: 'tba:mbd', message: 'Name mbd on Sun Dec 20 has no bosses listed yet, so the site shows "Full details not announced yet."\nClears by itself once ScrapedDuck lists them. If it starts with no bosses listed, you get another alert.' }]);
		// Found after it started: only the reminder, not a promise of one. Already flagged before it started: both stay open.
		expect(run('2026-12-09T10:00', '2026-12-09T17:00').map((x) => x.id)).toEqual(['tba-live:mbd']);
		const flagged = runChecks({ ...base, prevProblems: [{ id: 'tba:mbd', message: 'm' }], board: { ...base.board, events: [event('mbd', 'max-battle-day', '2026-12-09T10:00', '2026-12-09T17:00')] } });
		expect(flagged.map((x) => x.id)).toEqual(['tba:mbd', 'tba-live:mbd']);
		expect(r.map((x) => x.id)).toEqual(['tba:mbd']);
		expect(run('2026-12-24T10:00', '2026-12-24T17:00')).toEqual([]);
		expect(run('2026-12-01T10:00', '2026-12-01T17:00')).toEqual([]);
	});
	it('does not flag an event that has bosses, or a non-featured one', () => {
		const e = event('mbd', 'max-battle-day', '2026-12-20T10:00', '2026-12-20T17:00');
		expect(runChecks({ ...base, board: { ...base.board, events: [e], bosses: [boss('b', { eventIds: ['mbd'] })] } })).toEqual([]);
		expect(runChecks({ ...base, board: { ...base.board, events: [{ ...e, kind: 'raid-hour' }] } })).toEqual([]);
	});
	it('flags overlapping featured events once, not back-to-back ones', () => {
		const bs = [boss('b', { eventIds: ['a', 'b', 'c'] })];
		const run = (b: [string, string]) =>
			ids(runChecks({ ...base, board: { ...base.board, bosses: bs, events: [event('b', 'raid-day', b[0], b[1]), event('a', 'go-fest', '2026-12-12T10:00', '2026-12-12T17:00')] } }));
		expect(run(['2026-12-12T16:00', '2026-12-12T20:00'])).toEqual(['overlap:a:b']);
		expect(run(['2026-12-12T17:00', '2026-12-12T20:00'])).toEqual([]);
	});
	it('ignores overlaps with a featured event that has ended', () => {
		const bs = [boss('b', { eventIds: ['a', 'b'] })];
		const run = (a: [string, string], b: [string, string]) =>
			ids(runChecks({ ...base, board: { ...base.board, bosses: bs, events: [event('a', 'raid-day', ...a), event('b', 'go-fest', ...b)] } }));
		expect(run(['2026-12-05T10:00', '2026-12-05T17:00'], ['2026-12-05T16:00', '2026-12-05T20:00'])).toEqual([]);
		expect(run(['2026-12-08T10:00', '2026-12-09T11:00'], ['2026-12-09T10:00', '2026-12-09T20:00'])).toEqual([]);
		expect(run(['2026-12-08T10:00', '2026-12-09T13:00'], ['2026-12-09T10:00', '2026-12-09T20:00'])).toEqual(['overlap:a:b']);
	});
	it('passes board problems through', () => {
		const p = { id: 'name:Foo', message: 'x' };
		expect(runChecks({ ...base, board: { ...base.board, problems: [p] } })).toEqual([p]);
	});
});
