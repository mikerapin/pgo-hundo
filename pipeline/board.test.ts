import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildPokedex } from './pokedex.ts';
import { buildBoard, isFeatured, kindFor, makeBoss } from './board.ts';
import { BossesFileSchema } from '../src/data/schema.ts';
import type { BossesFile } from '../src/data/schema.ts';

const load = (f: string) => JSON.parse(readFileSync(`pipeline/test-data/${f}`, 'utf8'));
const dex = buildPokedex(load('pokedex.json'), load('pokeapi-list.json'));
const events = load('scrapedduck-events.json');
const raids = load('scrapedduck-raids.json');
const now = new Date(2026, 11, 9, 12, 0);
const board = buildBoard(events, raids, dex, {}, null, now);
const ofForm = (form: string) => board.bosses.filter((b) => b.form === form);
const inEvent = (id: string, b = board) => b.bosses.filter((x) => x.eventIds.includes(id));
const ev = (id: string) => board.events.find((e) => e.id === id);
const sdEvent = (eventID: string, name: string, eventType: string, start: string, end: string, bosses?: string[]) => ({
	eventID,
	name,
	eventType,
	start,
	end,
	extraData: bosses ? { raidbattles: { bosses: bosses.map((n) => ({ name: n, canBeShiny: false })) } } : null,
});

describe('kindFor', () => {
	it('maps ScrapedDuck types and names to kinds', () => {
		expect(kindFor('Lugia Raid Hour', 'raid-hour', false)).toBe('raid-hour');
		expect(kindFor('Dynamax Deino during Max Monday', 'max-mondays', false)).toBe('max-monday');
		expect(kindFor('Clone Special Raid Day', 'raid-day', false)).toBe('raid-day');
		expect(kindFor('Super Mega Raid Day', 'raid-day', false)).toBe('super-mega-raid-day');
		expect(kindFor('Shadow Raid Day', 'raid-day', false)).toBe('shadow-raid-day');
		expect(kindFor('Max Battle Day', 'max-battles', false)).toBe('max-battle-day');
		expect(kindFor('Max Battle Weekend', 'max-battles', true)).toBe('max-battle-weekend');
		expect(kindFor('Pokémon GO Tour: Alola - Global 2027', 'pokemon-go-tour', true)).toBe('go-tour');
		expect(kindFor('Pokémon GO Tour: Alola - Los Angeles 2027', 'pokemon-go-tour', true)).toBe('other');
		expect(kindFor('Road to Alola', 'pokemon-go-tour', true)).toBe('other');
		expect(kindFor('Pokémon GO Fest 2027: Global', 'pokemon-go-fest', true)).toBe('go-fest');
		expect(kindFor('Pokémon GO Fest 2027: Osaka', 'pokemon-go-fest', true)).toBeNull();
		expect(kindFor('Pokémon GO Wild Area 2026: Global', 'pokemon-go-wild-area', true)).toBe('wild-area');
		expect(kindFor('Mega Slowbro in Mega Raids', 'raid-battles', true)).toBe('other');
		expect(kindFor('Tropical Paradise', 'event', true)).toBe('other');
		expect(kindFor('December Community Day 2026', 'community-day', true)).toBeNull();
		expect(kindFor('Starly Spotlight Hour', 'pokemon-spotlight-hour', false)).toBeNull();
	});
	it('reads the kind from the name alone when there is no type (overrides)', () => {
		expect(kindFor('Max Battle Day', '', false)).toBe('max-battle-day');
		expect(kindFor('Super Mega Raid Day', '', false)).toBe('super-mega-raid-day');
		expect(kindFor('Something Else', '', false)).toBeNull();
	});
	it('features the big days only', () => {
		expect(isFeatured('raid-day')).toBe(true);
		expect(isFeatured('go-tour')).toBe(true);
		expect(isFeatured('max-battle-weekend')).toBe(true);
		expect(isFeatured('raid-hour')).toBe(false);
		expect(isFeatured('max-monday')).toBe(false);
		expect(isFeatured('other')).toBe(false);
	});
});

describe('makeBoss', () => {
	it('names Gigantamax bosses and computes Max Battle CP without weather boost', () => {
		const b = makeBoss(
			{ key: 'INTELEON_GIGANTAMAX', catchKey: 'INTELEON', shadow: false, max: 'gigantamax', costume: null },
			{ battle: 'max', tier: 6, start: '2027-01-23T14:00', end: '2027-01-23T17:00', eventIds: ['x'], shiny: true },
			dex,
		);
		expect(b).toMatchObject({
			id: 'max:6:INTELEON_GIGANTAMAX:2027-01-23T14:00',
			name: 'Gigantamax Inteleon',
			catchName: null,
			form: 'INTELEON_GIGANTAMAX',
			catchForm: 'INTELEON',
			sprite: 10211,
			weather: ['rain'],
			source: 'auto',
			blockId: null,
			region: null,
		});
		expect(b.cp.boostedMin).toBeNull();
		expect(b.cp.boostedMax).toBeNull();
	});
	it('puts the costume in the id and leaves Super Mega without a floor', () => {
		const b = makeBoss(
			{ key: 'PIKACHU', catchKey: 'PIKACHU', shadow: false, max: null, costume: "Calem's Hat" },
			{ battle: 'raid', tier: 'super-mega', start: '2026-12-09T17:00Z', end: null, eventIds: [], shiny: false, region: 'Europe only', blockId: 'b1' },
			dex,
		);
		expect(b).toMatchObject({ id: "raid:super-mega:PIKACHU:calems-hat:2026-12-09T17:00Z", costume: "Calem's Hat", region: 'Europe only', blockId: 'b1' });
		expect(b.cp.min).toBeNull();
		expect(b.cp.boostedMin).toBeNull();
		expect(b.cp.boostedMax).not.toBeNull();
	});
});

describe('buildBoard on the 2026-12-09 snapshot', () => {
	it('publishes exactly one Mega Slowbro, dated from its rotation', () => {
		const s = ofForm('SLOWBRO_MEGA');
		expect(s).toHaveLength(1);
		expect(s[0]).toMatchObject({
			id: 'raid:mega:SLOWBRO_MEGA:2026-12-02T06:00',
			battle: 'raid',
			tier: 'mega',
			shadow: false,
			name: 'Mega Slowbro',
			catchForm: 'SLOWBRO',
			catchName: 'Slowbro',
			start: '2026-12-02T06:00',
			end: '2026-12-08T22:00',
			eventIds: ['mega-slowbro-in-mega-raids-december-2026'],
		});
		expect(s[0].cp.max).toBe(1454);
	});

	it('takes Shadow from the event name and shiny from raids.json', () => {
		const d = ofForm('DIALGA');
		expect(d).toHaveLength(1);
		expect(d[0]).toMatchObject({
			id: 'raid:5:SHADOW_DIALGA:2026-12-02T06:00',
			shadow: true,
			name: 'Shadow Dialga',
			tier: 5,
			start: '2026-12-02T06:00',
			end: '2027-01-05T22:00',
			shiny: true,
		});
		expect(d[0].cp.min).toBe(2145);
	});

	it('turns Max Monday titles into Max Battle bosses', () => {
		const d = inEvent('max-mondays-2026-12-07');
		expect(d).toHaveLength(1);
		expect(d[0]).toMatchObject({
			battle: 'max',
			tier: 1,
			max: 'dynamax',
			form: 'DEINO',
			name: 'Dynamax Deino',
			start: '2026-12-07T06:00',
			end: '2026-12-07T21:00',
			shiny: false,
			eventIds: ['max-mondays-2026-12-07'],
		});
		expect(d[0].cp.boostedMax).toBeNull();
		expect(d[0].cp.boostedMin).toBeNull();
	});

	it('attaches the Raid Hour to the overlapping rotation, once per boss', () => {
		const rh = inEvent('raidhour20261209');
		expect(rh.map((b) => b.form).sort()).toEqual([
			'COBALION', 'HEATRAN', 'LATIAS', 'LATIOS', 'REGIDRAGO', 'REGIELEKI', 'TERRAKION', 'VIRIZION',
		]);
		for (const b of rh) {
			expect(b.eventIds).toEqual(['pokemon-champions-celebration-5-star-raid-battles-december-2026', 'raidhour20261209']);
		}
		expect(board.bosses.filter((b) => b.start === '2026-12-09T18:00')).toHaveLength(0);
		expect(inEvent('raidhour20261230').map((b) => b.form).sort()).toEqual([
			'LANDORUS_THERIAN', 'THUNDURUS_THERIAN', 'TORNADUS_THERIAN',
		]);
	});

	it('creates tier-5 bosses for a Raid Hour with no rotation', () => {
		const extra = sdEvent('raidhour-test', 'Palkia and Giratina (Origin Forme) Raid Hour', 'raid-hour', '2027-03-03T18:00:00.000', '2027-03-03T19:00:00.000');
		const b = buildBoard([...events, extra], raids, dex, {}, null, now);
		const rh = inEvent('raidhour-test', b);
		expect(rh.map((x) => x.form).sort()).toEqual(['GIRATINA_ORIGIN', 'PALKIA']);
		for (const x of rh) {
			expect(x).toMatchObject({ battle: 'raid', tier: 5, start: '2027-03-03T18:00', end: '2027-03-03T19:00', eventIds: ['raidhour-test'], shiny: false });
		}
	});

	it('gives events their kinds', () => {
		expect(ev('clone-special-raid-day-2026')).toMatchObject({ kind: 'raid-day', featured: true, start: '2026-12-19T00:00', end: '2026-12-19T23:59', blocks: [] });
		expect(ev('super-mega-raid-day-january-2027')).toMatchObject({ kind: 'super-mega-raid-day', featured: true });
		expect(ev('max-battle-day-january-2027')).toMatchObject({ kind: 'max-battle-day', featured: true });
		expect(inEvent('max-battle-day-january-2027')).toHaveLength(0);
		expect(board.events.filter((e) => e.kind === 'go-tour').map((e) => e.id)).toEqual([
			'pokemon-go-tour-alola-global-2027-2027-02-27',
			'pokemon-go-tour-alola-global-2027-2027-02-28',
		]);
		expect(board.events.filter((e) => /kaohsiung|los-angeles/.test(e.id))).toEqual([]);
	});

	it('skips events without raids and never splits a rotation', () => {
		expect(ev('december-communityday2026')).toBeUndefined();
		expect(ev('pokemonspotlighthour2026-12-10')).toBeUndefined();
		expect(ev('tropical-paradise-2026')).toBeUndefined();
		expect(ev('mega-slowbro-in-mega-raids-december-2026')).toMatchObject({
			kind: 'other',
			featured: false,
			start: '2026-12-02T06:00',
			end: '2026-12-08T22:00',
		});
		expect(board.events.filter((e) => e.id.startsWith('mega-slowbro'))).toHaveLength(1);
		expect(ev('gbl-daydream-destinations_great-league-mega-edition_mountain-cup-great-league-edition')).toBeUndefined();
	});

	it('splits a featured event with daily hours into one event per day', () => {
		const extra = sdEvent('mbw-test', 'Max Battle Weekend', 'max-battles', '2027-03-06T14:00:00.000', '2027-03-07T17:00:00.000');
		const b = buildBoard([...events, extra], raids, dex, {}, null, now);
		expect(b.events.filter((e) => e.id.startsWith('mbw-test'))).toEqual([
			{ id: 'mbw-test-2027-03-06', name: 'Max Battle Weekend', kind: 'max-battle-weekend', start: '2027-03-06T14:00', end: '2027-03-06T17:00', featured: true, blocks: [] },
			{ id: 'mbw-test-2027-03-07', name: 'Max Battle Weekend', kind: 'max-battle-weekend', start: '2027-03-07T14:00', end: '2027-03-07T17:00', featured: true, blocks: [] },
		]);
	});

	it('copies a split event’s bosses to each day', () => {
		const extra = sdEvent('srd-test', 'Shadow Raid Day', 'raid-day', '2027-03-13T14:00:00.000', '2027-03-14T17:00:00.000', ['Ho-Oh']);
		const b = buildBoard([...events, extra], raids, dex, {}, null, now);
		const hooh = b.bosses.filter((x) => x.form === 'HO_OH' && x.shadow);
		expect(hooh.map((x) => [x.tier, x.start, x.end, x.eventIds])).toEqual([
			[5, '2027-03-13T14:00', '2027-03-13T17:00', ['srd-test-2027-03-13']],
			[5, '2027-03-14T14:00', '2027-03-14T17:00', ['srd-test-2027-03-14']],
		]);
	});

	it('starts undated bosses now, in UTC, and keeps a previous start', () => {
		const p = ofForm('PYUKUMUKU');
		expect(p).toHaveLength(1);
		expect(p[0]).toMatchObject({ id: 'raid:3:PYUKUMUKU:2026-12-09T17:00Z', tier: 3, start: '2026-12-09T17:00Z', end: null, eventIds: [] });

		const ended = { ...p[0], id: 'raid:3:PYUKUMUKU:2026-11-01T00:00Z', start: '2026-11-01T00:00Z', end: '2026-11-05T00:00Z' };
		const kept = { ...p[0], id: 'raid:3:PYUKUMUKU:2026-12-03T11:00Z', start: '2026-12-03T11:00Z' };
		const prev: BossesFile = { updatedAt: '2026-12-03T11:00Z', sources: {}, events: [], bosses: [ended, kept] };
		const again = buildBoard(events, raids, dex, {}, prev, now).bosses.filter((b) => b.form === 'PYUKUMUKU');
		expect(again).toHaveLength(1);
		expect(again[0]).toMatchObject({ id: 'raid:3:PYUKUMUKU:2026-12-03T11:00Z', start: '2026-12-03T11:00Z', end: null });
	});

	it('opens one name problem for an unparseable boss and leaves it out', () => {
		const mewtwo = 'Totally New Form Mewtwo';
		const ev2 = structuredClone(events);
		ev2.find((e: { eventID: string }) => e.eventID === 'lugia-in-5-star-raid-battles-december-2026').extraData.raidbattles.bosses.push({ name: mewtwo, canBeShiny: false });
		const raids2 = [...raids, { name: mewtwo, tier: '5-Star Raids', canBeShiny: false }];
		const b = buildBoard(ev2, raids2, dex, {}, null, now);
		expect(b.problems.filter((p) => p.id === `name:${mewtwo}`)).toEqual([
			{ id: `name:${mewtwo}`, message: `Couldn't match "${mewtwo}" to a Pokémon. Add an alias in data/overrides.json.` },
		]);
		expect(b.bosses.filter((x) => x.form.startsWith('MEWTWO'))).toEqual([]);
		expect(b.bosses.length).toBe(board.bosses.length);
	});

	it('uses an alias for a name the normalizer can’t read', () => {
		const extra = sdEvent('alias-test', 'Mystery in 5-star Raid Battles', 'raid-battles', '2027-03-03T06:00:00.000', '2027-03-09T22:00:00.000', ['Mystery Bird']);
		const b = buildBoard([...events, extra], raids, dex, { 'Mystery Bird': 'SLOWBRO_GALARIAN' }, null, now);
		expect(inEvent('alias-test', b).map((x) => [x.form, x.tier, x.name])).toEqual([['SLOWBRO_GALARIAN', 5, 'Galarian Slowbro']]);
	});

	it('publishes an otherwise skipped event type when it lists raid bosses', () => {
		const extra = sdEvent('cd-test', 'March Community Day', 'community-day', '2027-03-20T14:00:00.000', '2027-03-20T17:00:00.000', ['Mega Slowbro']);
		const b = buildBoard([...events, extra], raids, dex, {}, null, now);
		expect(b.events.find((e) => e.id === 'cd-test')).toMatchObject({ kind: 'other', featured: false });
		expect(inEvent('cd-test', b).map((x) => [x.form, x.tier])).toEqual([['SLOWBRO_MEGA', 'mega']]);
	});

	it('merges a boss listed twice in the same window into one boss', () => {
		const extra = sdEvent('dup-test', 'Regidrago Encore', 'raid-battles', '2026-12-02T06:00:00.000', '2026-12-08T22:00:00.000', ['Regidrago']);
		const b = buildBoard([...events, extra], raids, dex, {}, null, now);
		const r = b.bosses.filter((x) => x.id === 'raid:5:REGIDRAGO:2026-12-02T06:00');
		expect(r.map((x) => x.eventIds)).toEqual([['regidrago-in-5-star-raid-battles-december-2026', 'dup-test']]);
	});

	it('has no problems on the snapshot and lists board keys once', () => {
		expect(board.problems).toEqual([]);
		expect(board.boardKeys).toEqual(expect.arrayContaining(['SLOWBRO_MEGA', 'SLOWBRO', 'DIALGA', 'DEINO', 'PYUKUMUKU']));
		expect(new Set(board.boardKeys).size).toBe(board.boardKeys.length);
	});

	it('parses with BossesFileSchema', () => {
		expect(() =>
			BossesFileSchema.parse({
				updatedAt: '2026-12-09T17:00Z',
				sources: { scrapedduck: { fetchedAt: '2026-12-09T17:00Z' } },
				bosses: board.bosses,
				events: board.events,
			}),
		).not.toThrow();
	});
});
