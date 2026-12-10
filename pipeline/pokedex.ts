import type { Stats } from './cp.ts';
import type { Problem } from './problems.ts';

export type PokedexEntry = {
	key: string;
	species: string;
	dex: number;
	name: string;
	ownStats: Stats;
	catchStats: Stats;
	types: string[];
	catchTypes: string[];
	sprite: number;
	pokeapiMatched: boolean;
};

type Raw = {
	id: string;
	dexNr?: number;
	names: { English: string };
	stats: { stamina: number; attack: number; defense: number };
	primaryType: { names: { English: string } };
	secondaryType?: { names: { English: string } } | null;
	regionForms?: Record<string, Raw> | [];
	megaEvolutions?: Record<string, Raw> | [];
	hasGigantamaxEvolution?: boolean;
};

const REGION_WORD: Record<string, string> = { ALOLA: 'Alolan', GALARIAN: 'Galarian', HISUIAN: 'Hisuian', PALDEA: 'Paldean' };
const SPRITE_SUFFIX: Record<string, string> = { GALARIAN: 'galar', HISUIAN: 'hisui', GIGANTAMAX: 'gmax' };

const statsOf = (r: Raw): Stats => ({ atk: r.stats.attack, def: r.stats.defense, sta: r.stats.stamina });
const typesOf = (r: Raw): string[] =>
	[r.primaryType, r.secondaryType].filter((t) => t != null).map((t) => t.names.English);
const entries = (o: Record<string, Raw> | [] | undefined): [string, Raw][] => (o ? Object.entries(o) : []);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** "Dialga (Origin Forme)" becomes "Origin Dialga"; "Kyurem (White Kyurem)" becomes "White Kyurem". */
function formName(key: string, raw: string, base: string): string {
	const region = REGION_WORD[key.split('_').at(-1) ?? ''];
	if (region) return `${region} ${base}`;
	const m = raw.match(/^(.+) \((.+)\)$/);
	if (!m) return raw;
	const forme = m[2].match(/^(Origin|Altered|Therian|Incarnate) Forme$/);
	if (forme) return `${forme[1]} ${m[1]}`;
	return m[2].endsWith(m[1]) ? m[2] : raw;
}

export function buildPokedex(pga: unknown, pokeapi: unknown): Record<string, PokedexEntry> {
	const ids = new Map<string, number>();
	for (const r of (pokeapi as { results: { name: string; url: string }[] }).results) {
		ids.set(r.name, Number(r.url.split('/').at(-2)));
	}
	const spriteName = (key: string) =>
		key
			.split('_')
			.map((p) => SPRITE_SUFFIX[p] ?? p.toLowerCase())
			.join('-');

	const out: Record<string, PokedexEntry> = {};
	for (const sp of pga as Raw[]) {
		const dex = sp.dexNr as number;
		const own = statsOf(sp);
		const types = typesOf(sp);
		const add = (key: string, raw: Raw, over: Partial<PokedexEntry>, genderOk = false) => {
			const found = ids.get(spriteName(key));
			out[key] = {
				key,
				species: sp.id,
				dex,
				name: raw.names.English,
				ownStats: statsOf(raw),
				catchStats: statsOf(raw),
				types: typesOf(raw),
				catchTypes: typesOf(raw),
				sprite: found ?? dex,
				pokeapiMatched: found !== undefined || genderOk,
				...over,
			};
		};
		add(sp.id, sp, {}, true);
		for (const [key, f] of entries(sp.regionForms)) {
			const name = formName(key, f.names.English, sp.names.English);
			if (name === sp.names.English && same(statsOf(f), own) && same(typesOf(f), types)) continue;
			add(key, f, { name }, /_(FEMALE|MALE)$/.test(key));
		}
		for (const [key, m] of entries(sp.megaEvolutions)) {
			add(key, m, { catchStats: own, catchTypes: types });
		}
		if (sp.hasGigantamaxEvolution) {
			add(`${sp.id}_GIGANTAMAX`, sp, {});
		}
	}
	return out;
}

const fmt = (s: Stats) => `${s.atk}/${s.def}/${s.sta}`;

/** Compares the given board keys against PvPoke; keys PvPoke does not list are not checked. */
export function crossCheck(dex: Record<string, PokedexEntry>, pvp: unknown, keys: string[]): Problem[] {
	const byId = new Map(
		(pvp as { pokemon: { speciesId: string; baseStats: { atk: number; def: number; hp: number } }[] }).pokemon.map(
			(p) => [p.speciesId, p.baseStats],
		),
	);
	const problems: Problem[] = [];
	for (const key of keys) {
		const e = dex[key];
		const b = byId.get(key.toLowerCase());
		if (!e || !b) continue;
		const theirs = { atk: b.atk, def: b.def, sta: b.hp };
		if (!same(e.ownStats, theirs)) {
			problems.push({
				id: `stats:${key}`,
				message: `pokemon-go-api and PvPoke disagree on ${e.name}'s stats (${fmt(e.ownStats)} vs ${fmt(theirs)}). Check which is right before trusting its CP.`,
			});
		}
	}
	return problems;
}

export function spriteProblems(dex: Record<string, PokedexEntry>, keys: string[]): Problem[] {
	return keys
		.filter((k) => dex[k] && !dex[k].pokeapiMatched)
		.map((k) => ({ id: `sprite:${k}`, message: `No sprite found for ${dex[k].name}; showing the base form.` }));
}

/** A saved Pokédex is usable when it has entries and every entry has numeric stats. */
export const isPokedex = (x: unknown): x is Record<string, PokedexEntry> =>
	typeof x === 'object' && x !== null && !Array.isArray(x) && Object.keys(x).length > 0
	&& Object.values(x as Record<string, { ownStats?: { atk?: unknown } } | null>).every((e) => typeof e?.ownStats?.atk === 'number');
