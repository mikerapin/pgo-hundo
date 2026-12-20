import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildPokedex, crossCheck, pokedexIssue, spriteProblems, validPokedex } from './pokedex.ts';

const load = (f: string) => JSON.parse(readFileSync(`pipeline/test-data/${f}`, 'utf8'));
const pga = load('pokedex.json');
const pvp = load('pvpoke.json');
const pokeapi = load('pokeapi-list.json');
const dex = buildPokedex(pga, pokeapi);

describe('buildPokedex', () => {
	it('names and stats Origin Dialga from its own record', () => {
		const e = dex.DIALGA_ORIGIN;
		const p = pvp.pokemon.find((x: { speciesId: string }) => x.speciesId === 'dialga_origin').baseStats;
		expect(e.name).toBe('Origin Dialga');
		expect(e.ownStats).toEqual({ atk: p.atk, def: p.def, sta: p.hp });
		expect(e.sprite).toBe(10245);
	});

	it('gives Mega entries the base species catch stats and parent dex', () => {
		const e = dex.SLOWBRO_MEGA;
		expect(e.catchStats).toEqual(dex.SLOWBRO.ownStats);
		expect(e.ownStats).not.toEqual(dex.SLOWBRO.ownStats);
		expect(e.catchTypes).toEqual(dex.SLOWBRO.types);
		expect(e.dex).toBe(80);
		expect(e.name).toBe('Mega Slowbro');
		expect(e.sprite).toBe(10071);
	});

	it('names region forms and finds their sprite', () => {
		expect(dex.DIGLETT_ALOLA.name).toBe('Alolan Diglett');
		expect(dex.DIGLETT_ALOLA.sprite).toBe(10105);
		expect(dex.SLOWBRO_GALARIAN.name).toBe('Galarian Slowbro');
		expect(dex.SLOWBRO_GALARIAN.sprite).toBe(10165);
	});

	it('adds a Gigantamax entry with the base name and gmax sprite', () => {
		const e = dex.INTELEON_GIGANTAMAX;
		expect(e.name).toBe('Inteleon');
		expect(e.sprite).toBe(10211);
		expect(e.ownStats).toEqual(dex.INTELEON.ownStats);
		expect(dex.PIKACHU_GIGANTAMAX).toBeUndefined();
	});

	it('catches a Gigantamax boss as the base species, with its stats and types', () => {
		const e = dex.INTELEON_GIGANTAMAX;
		expect([e.species, e.dex]).toEqual(['INTELEON', 818]);
		expect(e.catchStats).toEqual({ atk: 262, def: 142, sta: 172 });
		expect(e.catchTypes).toEqual(['Water']);
		expect(e.types).toEqual(['Water']);
	});

	it('gives a Primal its own stats and the base species catch stats and types', () => {
		const e = dex.KYOGRE_PRIMAL;
		expect([e.name, e.species, e.dex, e.sprite, e.pokeapiMatched]).toEqual(['Primal Kyogre', 'KYOGRE', 382, 10077, true]);
		expect(e.ownStats).toEqual({ atk: 353, def: 268, sta: 218 });
		expect(e.catchStats).toEqual({ atk: 270, def: 228, sta: 205 });
		expect(e.catchTypes).toEqual(['Water']);
	});

	it('keeps Mega X and Mega Y apart, each caught as the base species', () => {
		const [x, y] = [dex.CHARIZARD_MEGA_X, dex.CHARIZARD_MEGA_Y];
		expect([x.name, x.sprite, y.name, y.sprite]).toEqual(['Mega Charizard X', 10034, 'Mega Charizard Y', 10035]);
		expect(x.ownStats).toEqual({ atk: 273, def: 213, sta: 186 });
		expect(y.ownStats).toEqual({ atk: 319, def: 212, sta: 186 });
		expect(x.types).toEqual(['Fire', 'Dragon']);
		expect(y.types).toEqual(['Fire', 'Flying']);
		for (const e of [x, y]) {
			expect(e.catchStats).toEqual({ atk: 223, def: 173, sta: 186 });
			expect(e.catchTypes).toEqual(['Fire', 'Flying']);
		}
	});

	it('rewrites parenthetical forme names', () => {
		expect(dex.KYUREM_WHITE.name).toBe('White Kyurem');
		expect(dex.GIRATINA_ALTERED.name).toBe('Altered Giratina');
		expect(dex.TORNADUS_THERIAN.name).toBe('Therian Tornadus');
		expect(dex.TORNADUS_INCARNATE.name).toBe('Incarnate Tornadus');
	});

	it('skips internal-suffix forms with the species stats but keeps the species', () => {
		expect(dex.HO_OH_S).toBeUndefined();
		expect(dex.LATIAS_S).toBeUndefined();
		expect(dex.LATIAS.name).toBe('Latias');
	});

	it('matches a top-level species with no form-named sprite by dex number', () => {
		expect(dex.TORNADUS.pokeapiMatched).toBe(true);
		expect(dex.TORNADUS.sprite).toBe(641);
	});

	it('takes gender forms from the dex-number sprite and counts them matched', () => {
		expect(dex.FRILLISH_FEMALE.sprite).toBe(592);
		expect(dex.FRILLISH_FEMALE.pokeapiMatched).toBe(true);
	});

	it('flags a non-gender form with no sprite as unmatched, using the species sprite', () => {
		expect(dex.MINIOR_METEOR.pokeapiMatched).toBe(false);
		expect(dex.MINIOR_METEOR.sprite).toBe(774);
	});

	it('keeps English type names', () => {
		expect(dex.SLOWBRO.types).toEqual(['Water', 'Psychic']);
		expect(dex.ONIX.types).toEqual(['Rock', 'Ground']);
		expect(dex.MAGIKARP.types).toEqual(['Water']);
	});

	it('takes Armored Mewtwo, which pokemon-go-api lacks, from PvPoke', () => {
		expect(dex.MEWTWO_ARMORED).toBeUndefined();
		const e = buildPokedex(pga, pokeapi, pvp).MEWTWO_ARMORED;
		expect(e).toMatchObject({ species: 'MEWTWO', dex: 150, name: 'Armored Mewtwo', types: ['Psychic'], catchTypes: ['Psychic'] });
		expect(e.ownStats).toEqual({ atk: 182, def: 278, sta: 214 });
		expect(e.catchStats).toEqual(e.ownStats);
		expect(pokedexIssue(buildPokedex(pga, pokeapi, pvp))).toBeNull();
	});

	it('skips a PvPoke form with unusable stats rather than spoiling the Pokédex', () => {
		const bad = { pokemon: pvp.pokemon.map((m: { speciesId: string }) => (m.speciesId === 'mewtwo_armored' ? { ...m, baseStats: {} } : m)) };
		expect(buildPokedex(pga, pokeapi, bad).MEWTWO_ARMORED).toBeUndefined();
		const nullAtk = { pokemon: pvp.pokemon.map((m: { speciesId: string; baseStats: object }) => (m.speciesId === 'mewtwo_armored' ? { ...m, baseStats: { ...m.baseStats, atk: null } } : m)) };
		expect(buildPokedex(pga, pokeapi, nullAtk).MEWTWO_ARMORED).toBeUndefined();
		expect(buildPokedex(pga, pokeapi, {}).MEWTWO_ARMORED).toBeUndefined();
	});
});

describe('crossCheck', () => {
	it('reports only the keys that disagree', () => {
		const out = crossCheck(dex, pvp, ['DIALGA', 'SLOWBRO_MEGA', 'DUGTRIO']);
		expect(out).toEqual([
			{
				id: 'stats:DUGTRIO',
				message:
					"pokemon-go-api and PvPoke disagree on Dugtrio's stats (167/134/111 vs 167/136/111), and the site uses pokemon-go-api's, so its CP may be off.\nCheck another source; if pokemon-go-api is wrong, fix on the edit page: override the boss's CP.",
			},
		]);
	});

	it('does not check keys that are not asked for', () => {
		expect(crossCheck(dex, pvp, ['DIALGA'])).toEqual([]);
	});

	it('follows PvPoke’s names for regional forms, ids with underscores, and default formes', () => {
		const s = (atk: number) => ({ atk, def: 100, sta: 100 });
		const entry = (key: string, atk: number) => ({ ...dex.DIALGA, key, name: key, ownStats: s(atk) });
		const d = { SANDSHREW_ALOLA: entry('SANDSHREW_ALOLA', 1), CHIENPAO: entry('CHIENPAO', 2), GIRATINA: entry('GIRATINA', 3), LAPRAS_GIGANTAMAX: entry('LAPRAS_GIGANTAMAX', 4) };
		const mon = (speciesId: string, atk: number) => ({ speciesId, baseStats: { atk, def: 100, hp: 100 } });
		const theirs = { pokemon: [mon('sandshrew_alolan', 1), mon('chien_pao', 2), mon('giratina_altered', 3), mon('giratina_origin', 9), mon('lapras', 4)] };
		expect(crossCheck(d, theirs, Object.keys(d))).toEqual([]);
		// Each one is really compared: a wrong stat is caught under PvPoke's name too.
		const off = { pokemon: theirs.pokemon.map((m) => ({ ...m, baseStats: { ...m.baseStats, atk: m.baseStats.atk + 50 } })) };
		expect(crossCheck(d, off, Object.keys(d)).map((p) => p.id)).toEqual(Object.keys(d).map((k) => `stats:${k}`));
	});

	it('checks a female form against PvPoke’s female id when it has one, not the male’s', () => {
		const female = { ...dex.DIALGA, key: 'OINKOLOGNE_FEMALE', name: 'Oinkologne (Female)', ownStats: { atk: 169, def: 162, sta: 251 } };
		const theirs = { pokemon: [{ speciesId: 'oinkologne', baseStats: { atk: 186, def: 153, hp: 242 } }, { speciesId: 'oinkologne_female', baseStats: { atk: 169, def: 162, hp: 251 } }] };
		expect(crossCheck({ OINKOLOGNE_FEMALE: female }, theirs, ['OINKOLOGNE_FEMALE'])).toEqual([]);
	});

	it('throws when PvPoke matches none of the keys, so a renamed field marks it unusable', () => {
		const renamed = { pokemon: pvp.pokemon.map(({ speciesId, ...m }: { speciesId: string }) => ({ ...m, id: speciesId })) };
		expect(() => crossCheck(dex, renamed, ['DIALGA', 'DUGTRIO'])).toThrow(/PvPoke matched none/);
		const noStats = { pokemon: pvp.pokemon.map(({ baseStats, ...m }: { baseStats: unknown }) => ({ ...m, stats: baseStats })) };
		expect(() => crossCheck(dex, noStats, ['DIALGA', 'DUGTRIO'])).toThrow(/PvPoke matched none/);
	});
});

describe('spriteProblems', () => {
	it('flags a board key whose sprite is missing', () => {
		const slim = { results: pokeapi.results.filter((r: { name: string }) => r.name !== 'diglett-alola') };
		const d = buildPokedex(pga, slim);
		expect(spriteProblems(d, ['DIGLETT_ALOLA'])).toEqual([
			{ id: 'sprite:DIGLETT_ALOLA', message: "No sprite found for Alolan Diglett, so the site shows the base form's picture.\nCosmetic: the numbers are right." },
		]);
		expect(spriteProblems(d, ['DIGLETT'])).toEqual([]);
		expect(spriteProblems(dex, ['DIGLETT_ALOLA'])).toEqual([]);
	});
});

describe('validPokedex', () => {
	const copy = () => JSON.parse(JSON.stringify(dex));
	it('accepts a built Pokédex, also after a JSON round trip', () => {
		expect(validPokedex(dex)).toBe(true);
		expect(validPokedex(copy())).toBe(true);
	});
	it('rejects empty, wrong-shape, and stat-less ones', () => {
		for (const bad of [null, [], {}, 'x', { A: null }, { A: { ownStats: { atk: '1' } } }, { ...dex, X: {} }]) expect(validPokedex(bad)).toBe(false);
	});
	it('names the first entry with a missing stat, a NaN sprite, or no name', () => {
		const statless = copy();
		delete statless.SLOWBRO_MEGA.catchStats.sta;
		expect(pokedexIssue(statless)).toBe('SLOWBRO_MEGA has no numeric stats');
		const nan = copy();
		nan.DIALGA.sprite = Number.NaN;
		expect(pokedexIssue(nan)).toBe('DIALGA has no sprite number');
		for (const sprite of [0, 1.5, '6']) expect(validPokedex({ ...dex, CHARIZARD: { ...dex.CHARIZARD, sprite } })).toBe(false);
		expect(pokedexIssue({ ...dex, CHARIZARD: { ...dex.CHARIZARD, name: undefined } })).toBe('CHARIZARD has no name');
		expect(pokedexIssue(null)).toBe('no entries');
		// A renamed type field would publish bosses with no weather boost.
		for (const types of [[], [undefined], undefined, ['']]) expect(pokedexIssue({ ...dex, CHARIZARD: { ...dex.CHARIZARD, types } })).toBe('CHARIZARD has no types');
		expect(pokedexIssue({ ...dex, CHARIZARD: { ...dex.CHARIZARD, catchTypes: [] } })).toBe('CHARIZARD has no types');
	});
});
