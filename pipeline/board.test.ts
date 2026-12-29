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
		expect(kindFor('Pokémon GO Wild Area 2026: Global', 'event', true)).toBe('wild-area');
		expect(kindFor('Mega Slowbro in Mega Raids', 'raid-battles', true)).toBe('other');
		expect(kindFor('Tropical Paradise', 'event', true)).toBe('other');
		expect(kindFor('December Community Day 2026', 'community-day', true)).toBeNull();
		expect(kindFor('Starly Spotlight Hour', 'pokemon-spotlight-hour', false)).toBeNull();
	});
	it('reads GO Fest and Wild Area names only on event-like types', () => {
		expect(kindFor('GO Fest Global Cup: Great League', 'go-battle-league', false)).toBeNull();
		expect(kindFor('GO Wild Area 2026: Global Timed Research', 'research', true)).toBeNull();
		expect(kindFor('Pokémon GO Fest 2027: Global', 'event', true)).toBe('go-fest');
		expect(kindFor('Pokémon GO Fest 2027: Global', '', true)).toBe('go-fest');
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

	it('publishes a costumed raid boss with its species\' CP, beside the plain one', () => {
		const costumed = ['Delibird wearing a holiday ribbon', 'Delibird'].map((name) => ({ name, tier: '1-Star Raids', canBeShiny: true }));
		const b = buildBoard(events, [...raids, ...costumed], dex, {}, null, now);
		const [worn, plain] = b.bosses.filter((x) => x.form === 'DELIBIRD');
		expect(worn).toMatchObject({
			id: 'raid:1:DELIBIRD:holiday-ribbon:2026-12-09T17:00Z', name: 'Delibird', costume: 'Holiday Ribbon', sprite: 225, shiny: true,
		});
		expect(plain).toMatchObject({ id: 'raid:1:DELIBIRD:2026-12-09T17:00Z', costume: null });
		expect(worn.cp).toEqual(plain.cp);
		expect(b.problems.filter((x) => x.id.startsWith('name:'))).toEqual([]);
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
			{ id: `name:${mewtwo}`, message: `Couldn't match "${mewtwo}" to a Pokémon, so it's missing from the site.\nFix on the edit page: Match to a Pokémon.` },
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

	it('has no problems on the snapshot', () => {
		expect(board.problems).toEqual([]);
	});

	it('parses with BossesFileSchema', () => {
		expect(() => BossesFileSchema.parse(wrap(board))).not.toThrow();
	});
});

const wrap = (b: { bosses: unknown[]; events: unknown[] }) => ({
	updatedAt: '2026-12-09T17:00Z',
	sources: { scrapedduck: { fetchedAt: '2026-12-09T17:00Z' } },
	bosses: b.bosses,
	events: b.events,
});
const record = (id: string, label: string) => ({
	id: `record:${id}`,
	message: `Skipped a ScrapedDuck event with unusable data ("${label}"), so it's missing from the site.\nFix on the edit page if it matters: add its bosses with Add a boss.`,
});
const nameProblem = (raw: string) => ({ id: `name:${raw}`, message: `Couldn't match "${raw}" to a Pokémon, so it's missing from the site.\nFix on the edit page: Match to a Pokémon.` });

describe('buildBoard with bad or tricky records', () => {
	it('skips unusable records with a problem, and never throws', () => {
		const at = { start: '2027-03-06T14:00:00.000', end: '2027-03-06T17:00:00.000' };
		const nullBoss = sdEvent('null-boss', 'Ho-Oh in 5-star Raid Battles', 'raid-battles', '2027-03-03T06:00:00.000', '2027-03-09T22:00:00.000', ['Ho-Oh']);
		(nullBoss.extraData!.raidbattles.bosses as unknown[]).unshift(null, { name: null }, { name: 7 });
		const probes = [
			{ eventID: 'no-start', name: 'No Start', eventType: 'raid-day', end: at.end },
			{ eventID: 'null-start', name: 'Null Start', eventType: 'raid-day', start: null, end: at.end },
			{ eventID: 'bad-name', name: 42, eventType: 'raid-day', ...at },
			{ eventID: 'no-type', name: 'No Type', ...at },
			{ eventID: 'empty-start', name: 'Empty Start', eventType: 'raid-day', start: '', end: at.end },
			{ eventID: 'backwards', name: 'Backwards', eventType: 'raid-day', start: at.end, end: at.start },
			{ eventID: 'soon', name: 'Max Battle Weekend', eventType: 'max-battles', start: at.start, end: 'Coming soon' },
			{ name: 'No Id', eventType: 'raid-day', ...at },
			nullBoss,
		];
		const raids2 = [...raids, { name: 'Shadow Ho-Oh', canBeShiny: true }, { name: 'Sandshrew', tier: 3 }, { name: null, tier: '1-Star Raids' }];
		const b = buildBoard([...events, ...probes], raids2, dex, {}, null, now);
		expect(() => BossesFileSchema.parse(wrap(b))).not.toThrow();
		expect(b.problems).toEqual([
			record('no-start', 'No Start'),
			record('null-start', 'Null Start'),
			record('bad-name', 'bad-name'),
			record('no-type', 'No Type'),
			record('empty-start', 'Empty Start'),
			record('backwards', 'Backwards'),
			record('soon', 'Max Battle Weekend'),
			record('No Id', 'No Id'),
			{ id: 'tier:Shadow Ho-Oh', message: `Couldn't tell which raid tier "Shadow Ho-Oh" is, so it's missing from the site.\nFix on the edit page: add it with Add a boss.` },
			{ id: 'tier:Sandshrew', message: `Couldn't tell which raid tier "Sandshrew" is, so it's missing from the site.\nFix on the edit page: add it with Add a boss.` },
		]);
		expect(b.events.filter((e) => !board.events.some((x) => x.id === e.id)).map((e) => e.id)).toEqual(['null-boss']);
		expect(inEvent('null-boss', b).map((x) => x.form)).toEqual(['HO_OH']);
	});

	it('drops an other event when none of its bosses make the board', () => {
		const extra = sdEvent('unknown-test', 'Mystery in 5-star Raid Battles', 'raid-battles', '2027-03-03T06:00:00.000', '2027-03-09T22:00:00.000', ['Mystery Bird']);
		const b = buildBoard([...events, extra], raids, dex, {}, null, now);
		expect(b.events.find((e) => e.id === 'unknown-test')).toBeUndefined();
		expect(b.problems).toEqual([nameProblem('Mystery Bird')]);
	});

	it('ends an event at midnight on its last day, so it stays one day', () => {
		const local = sdEvent('mbd-local', 'Max Battle Day', 'max-battles', '2027-03-06T14:00:00.000', '2027-03-07T00:00:00.000');
		const utc = sdEvent('mbd-utc', 'Max Battle Day', 'max-battles', '2027-03-13T14:00:00.000Z', '2027-03-14T00:00:00.000Z');
		const b = buildBoard([...events, local, utc], raids, dex, {}, null, now);
		expect(b.events.filter((e) => e.id.startsWith('mbd-'))).toEqual([
			{ id: 'mbd-local', name: 'Max Battle Day', kind: 'max-battle-day', start: '2027-03-06T14:00', end: '2027-03-07T00:00', featured: true, blocks: [] },
			{ id: 'mbd-utc', name: 'Max Battle Day', kind: 'max-battle-day', start: '2027-03-13T14:00Z', end: '2027-03-14T00:00Z', featured: true, blocks: [] },
		]);
	});

	it('splits a featured event in Z time into Z windows', () => {
		const extra = sdEvent('tour-z', 'Pokémon GO Tour: Test - Global', 'pokemon-go-tour', '2027-03-06T10:00:00.000Z', '2027-03-07T18:00:00.000Z');
		const b = buildBoard([...events, extra], raids, dex, {}, null, now);
		expect(b.events.filter((e) => e.id.startsWith('tour-z')).map((e) => [e.id, e.kind, e.start, e.end])).toEqual([
			['tour-z-2027-03-06', 'go-tour', '2027-03-06T10:00Z', '2027-03-06T18:00Z'],
			['tour-z-2027-03-07', 'go-tour', '2027-03-07T10:00Z', '2027-03-07T18:00Z'],
		]);
	});

	it('opens a name problem for a Raid Hour or Max Monday title it can’t read', () => {
		const rh = sdEvent('rh-odd', 'Raid Hour: Legendary Surprise', 'raid-hour', '2027-03-03T18:00:00.000', '2027-03-03T19:00:00.000');
		const mm = sdEvent('mm-odd', 'Gigantamax Lapras during Max Monday', 'max-mondays', '2027-03-08T06:00:00.000', '2027-03-08T21:00:00.000');
		const b = buildBoard([...events, rh, mm], raids, dex, {}, null, now);
		expect(b.problems).toEqual([nameProblem('Raid Hour: Legendary Surprise'), nameProblem('Gigantamax Lapras during Max Monday')]);
		expect(b.events.filter((e) => e.id.endsWith('-odd')).map((e) => [e.id, inEvent(e.id, b).length])).toEqual([
			['rh-odd', 0],
			['mm-odd', 0],
		]);
	});

	it('keeps today’s undated boss when its dated window hasn’t started', () => {
		const extra = sdEvent('pyuk-test', 'Pyukumuku in 3-star Raid Battles', 'raid-battles', '2027-01-06T06:00:00.000', '2027-01-12T22:00:00.000', ['Pyukumuku']);
		const b = buildBoard([...events, extra], raids, dex, {}, null, now);
		expect(b.bosses.filter((x) => x.form === 'PYUKUMUKU').map((x) => [x.tier, x.start, x.end])).toEqual([
			[3, '2027-01-06T06:00', '2027-01-12T22:00'],
			[3, '2026-12-09T17:00Z', null],
		]);
	});

	it('leaves out bosses from in-person events', () => {
		const la = sdEvent('tour-la', 'Pokémon GO Tour: Alola - Los Angeles 2027', 'pokemon-go-tour', '2027-02-19T17:00:00.000Z', '2027-02-22T01:00:00.000Z', ['Mega Slowbro']);
		const osaka = sdEvent('fest-osaka', 'Pokémon GO Fest 2027: Osaka', 'pokemon-go-fest', '2027-05-29T00:00:00.000Z', '2027-05-31T09:00:00.000Z', ['Mega Slowbro']);
		const global = sdEvent('tour-global', 'Pokémon GO Tour: Test - Global', 'pokemon-go-tour', '2027-03-20T10:00:00.000', '2027-03-20T18:00:00.000', ['Mega Slowbro']);
		const b = buildBoard([...events, la, osaka, global], raids, dex, {}, null, now);
		expect(b.events.filter((e) => /^(tour|fest)-/.test(e.id)).map((e) => e.id)).toEqual(['tour-global']);
		expect(b.bosses.filter((x) => x.eventIds.some((id) => /^(tour|fest)-/.test(id))).map((x) => [x.form, x.eventIds])).toEqual([
			['SLOWBRO_MEGA', ['tour-global']],
		]);
	});

	it('leaves out bosses from an in-person Wild Area, and keeps the global one', () => {
		const city = sdEvent('wild-city', 'Pokémon GO Wild Area 2027: Fukuoka', 'event', '2027-04-10T10:00:00.000', '2027-04-10T18:00:00.000', ['Mega Slowbro']);
		const global = sdEvent('wild-global', 'Pokémon GO Wild Area 2027: Global', 'event', '2027-04-17T10:00:00.000', '2027-04-17T18:00:00.000', ['Mega Slowbro']);
		const b = buildBoard([...events, city, global], raids, dex, {}, null, now);
		expect(b.events.filter((e) => e.id.startsWith('wild-')).map((e) => [e.id, e.kind])).toEqual([['wild-global', 'wild-area']]);
		expect(b.bosses.filter((x) => x.eventIds.some((id) => id.startsWith('wild-'))).map((x) => [x.form, x.eventIds])).toEqual([
			['SLOWBRO_MEGA', ['wild-global']],
		]);
	});

	it('attaches a raid day to the rotation it falls inside', () => {
		const srd = sdEvent('srd-dialga', 'Shadow Raid Day', 'raid-day', '2026-12-13T14:00:00.000', '2026-12-13T17:00:00.000', ['Dialga']);
		const b = buildBoard([srd, ...events], raids, dex, {}, null, now);
		expect(b.bosses.filter((x) => x.form === 'DIALGA').map((x) => [x.start, x.end, x.eventIds])).toEqual([
			['2026-12-02T06:00', '2027-01-05T22:00', ['shadow-dialga-in-shadow-raids-december-2026', 'srd-dialga']],
		]);
	});

	it('keeps an undated start when an override changed the tier', () => {
		const p = ofForm('PYUKUMUKU')[0];
		const edited = { ...p, tier: 5 as const, id: 'raid:5:PYUKUMUKU:2026-12-03T11:00Z', start: '2026-12-03T11:00Z', source: 'override' as const };
		const prev: BossesFile = { updatedAt: '2026-12-03T11:00Z', sources: {}, events: [], bosses: [edited] };
		const again = buildBoard(events, raids, dex, {}, prev, now).bosses.filter((b) => b.form === 'PYUKUMUKU');
		expect(again.map((b) => [b.id, b.start, b.tier])).toEqual([['raid:3:PYUKUMUKU:2026-12-03T11:00Z', '2026-12-03T11:00Z', 3]]);
	});
});

describe('null-dated ScrapedDuck records', () => {
	it('skips them silently unless they list bosses', () => {
		const past = { eventID: 'past', name: 'Dynamax Deino during Max Monday', eventType: 'max-mondays', start: null, end: null, extraData: null };
		const listed = { ...past, eventID: 'past-listed', extraData: { raidbattles: { bosses: [{ name: 'Deino', canBeShiny: false }] } } };
		const b = buildBoard([...events, past, listed], raids, dex, {}, null, now);
		expect(b.problems.map((p) => p.id)).toEqual(['record:past-listed']);
		expect(b.bosses).toEqual(board.bosses);
	});
});
