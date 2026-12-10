import { describe, expect, it } from 'vitest';
import { bossCp, cpAt } from './cp.ts';
import { weatherFor } from './weather.ts';
import pvpoke from './test-data/pvpoke.json' with { type: 'json' };

const dialga = { atk: 275, def: 211, sta: 205 };
const regidrago = { atk: 202, def: 101, sta: 400 };
const eevee = { atk: 104, def: 114, sta: 146 };

describe('cpAt', () => {
	it('computes Dialga hundo CP', () => {
		expect(cpAt(dialga, 15, 20)).toBe(2307);
		expect(cpAt(dialga, 15, 25)).toBe(2884);
	});
	it('computes Origin Dialga from the PvPoke snapshot', () => {
		const b = pvpoke.pokemon.find((p) => p.speciesId === 'dialga_origin')!.baseStats;
		expect(cpAt({ atk: b.atk, def: b.def, sta: b.hp }, 15, 20)).toBe(2337);
	});
	it('clamps to 10', () => {
		expect(cpAt({ atk: 1, def: 1, sta: 1 }, 0, 20)).toBe(10);
	});
});

describe('bossCp', () => {
	it('computes a boosted raid range', () => {
		expect(bossCp(regidrago, { floor: 10, boosted: true })).toEqual({ min: 1614, max: 1699, boostedMin: 2017, boostedMax: 2124 });
	});
	it('honors a floor of 6', () => {
		const r = bossCp(dialga, { floor: 6, boosted: true });
		expect(r.min).toBe(2145);
		expect(r.boostedMin).toBe(2682);
	});
	it('omits boosted when not boosted', () => {
		expect(bossCp(eevee, { floor: 10, boosted: false })).toEqual({ min: 565, max: 612, boostedMin: null, boostedMax: null });
	});
	it('returns null mins for a null floor', () => {
		const r = bossCp(dialga, { floor: null, boosted: true });
		expect(r.min).toBeNull();
		expect(r.boostedMin).toBeNull();
		expect(r.max).toBe(2307);
	});
});

describe('weatherFor', () => {
	it('maps types to weather in canonical order', () => {
		expect(weatherFor(['Water', 'Psychic'])).toEqual(['rain', 'windy']);
		expect(weatherFor(['ghost', 'dark'])).toEqual(['fog']);
	});
});
