import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildPokedex, crossCheck, isPokedex, spriteProblems } from './pokedex.ts';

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
});

describe('crossCheck', () => {
	it('reports only the keys that disagree', () => {
		const out = crossCheck(dex, pvp, ['DIALGA', 'SLOWBRO_MEGA', 'DUGTRIO']);
		expect(out).toEqual([
			{
				id: 'stats:DUGTRIO',
				message:
					"pokemon-go-api and PvPoke disagree on Dugtrio's stats (167/134/111 vs 167/136/111). Check which is right before trusting its CP.",
			},
		]);
	});

	it('does not check keys that are not asked for', () => {
		expect(crossCheck(dex, pvp, ['DIALGA'])).toEqual([]);
	});
});

describe('spriteProblems', () => {
	it('flags a board key whose sprite is missing', () => {
		const slim = { results: pokeapi.results.filter((r: { name: string }) => r.name !== 'diglett-alola') };
		const d = buildPokedex(pga, slim);
		expect(spriteProblems(d, ['DIGLETT_ALOLA'])).toEqual([
			{ id: 'sprite:DIGLETT_ALOLA', message: 'No sprite found for Alolan Diglett; showing the base form.' },
		]);
		expect(spriteProblems(d, ['DIGLETT'])).toEqual([]);
		expect(spriteProblems(dex, ['DIGLETT_ALOLA'])).toEqual([]);
	});
});

describe('isPokedex', () => {
	it('accepts a built Pokédex, also after a JSON round trip', () => {
		expect(isPokedex(dex)).toBe(true);
		expect(isPokedex(JSON.parse(JSON.stringify(dex)))).toBe(true);
	});
	it('rejects empty, wrong-shape, and stat-less ones', () => {
		for (const bad of [null, [], {}, 'x', { A: null }, { A: { ownStats: { atk: '1' } } }, { ...dex, X: {} }]) expect(isPokedex(bad)).toBe(false);
	});
});
