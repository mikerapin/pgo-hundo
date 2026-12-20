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

/** Forms pokemon-go-api leaves out, keyed as PvPoke's id in upper case. Their stats and types come from PvPoke. */
export const PVPOKE_FORMS = ['MEWTWO_ARMORED'];

export function buildPokedex(pga: unknown, pokeapi: unknown, pvp: unknown = null): Record<string, PokedexEntry> {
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

	const mons = (pvp as { pokemon?: unknown } | null)?.pokemon;
	for (const key of PVPOKE_FORMS) {
		const m = Array.isArray(mons) ? (mons as PvpMon[]).find((x) => x?.speciesId === key.toLowerCase()) : null;
		const sp = m && Object.values(out).find((e) => e.key === e.species && e.dex === m.dex);
		if (!m || !sp || out[key]) continue;
		// Number(null) is 0, which finite() passes, so only a positive number counts.
		const num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : NaN);
		const stats = { atk: num(m.baseStats?.atk), def: num(m.baseStats?.def), sta: num(m.baseStats?.hp) };
		const types = Array.isArray(m.types)
			? m.types.filter((t): t is string => typeof t === 'string' && t !== '' && t !== 'none').map((t) => t[0].toUpperCase() + t.slice(1))
			: [];
		if (!finite(stats) || !typeList(types) || typeof m.speciesName !== 'string') continue;
		// "Mewtwo (Armored)" becomes "Armored Mewtwo".
		const name = m.speciesName.replace(/^(.+) \((.+)\)$/, '$2 $1');
		out[key] = { ...sp, key, name, ownStats: stats, catchStats: stats, types, catchTypes: types, pokeapiMatched: false };
	}
	return out;
}

const fmt = (s: Stats) => `${s.atk}/${s.def}/${s.sta}`;

type PvpMon = {
	speciesId?: unknown;
	speciesName?: unknown;
	dex?: unknown;
	types?: unknown[];
	baseStats?: { atk?: unknown; def?: unknown; hp?: unknown };
} | null;
const REGIONS: [RegExp, string][] = [
	[/_alola(?=_|$)/, '_alolan'],
	[/_galar(?=_|$)/, '_galarian'],
	[/_hisui(?=_|$)/, '_hisuian'],
	[/_paldea(?=_|$)/, '_paldean'],
];

/**
 * Compares the given board keys against PvPoke. PvPoke names forms its own way, so a key is tried in lower case with
 * regional adjectives (sandshrew_alolan), then without a Gigantamax or female suffix, each also with underscores
 * ignored (chien_pao),
 * and a default forme (GIRATINA) passes if it matches any of PvPoke's formes. Throws when no key matches at all, so a
 * renamed PvPoke field marks the source unusable instead of reading as "all stats agree."
 */
export function crossCheck(dex: Record<string, PokedexEntry>, pvp: unknown, keys: string[]): Problem[] {
	const byId = new Map<string, Stats>();
	for (const p of (pvp as { pokemon: PvpMon[] }).pokemon) {
		const b = p?.baseStats;
		const s = { atk: Number(b?.atk), def: Number(b?.def), sta: Number(b?.hp) };
		if (typeof p?.speciesId === 'string' && finite(s)) byId.set(p.speciesId, s);
	}
	// Two ids that differ only in underscores are ambiguous, so neither matches that way.
	const flat = new Map<string, Stats | null>();
	for (const [id, s] of byId) {
		const f = id.replace(/_/g, '');
		flat.set(f, flat.has(f) ? null : s);
	}
	const lookup = (key: string): Stats[] => {
		let k = key.toLowerCase();
		for (const [re, to] of REGIONS) k = k.replace(re, to);
		// The full id first: PvPoke lists oinkologne_female apart from oinkologne, with different stats.
		const base = k.replace(/_(gigantamax|female)$/, '');
		for (const id of [k, base]) {
			const hit = byId.get(id) ?? flat.get(id.replace(/_/g, ''));
			if (hit) return [hit];
		}
		return [...byId].filter(([id]) => id.startsWith(`${base}_`)).map(([, s]) => s);
	};

	const problems: Problem[] = [];
	const unmatched: string[] = [];
	let matched = 0;
	for (const key of keys) {
		const e = dex[key];
		if (!e) continue;
		const all = lookup(key);
		if (!all.length) {
			unmatched.push(key);
			continue;
		}
		matched++;
		const theirs = all.find((s) => same(e.ownStats, s)) ?? all[0];
		if (!same(e.ownStats, theirs)) {
			problems.push({
				id: `stats:${key}`,
				message: `pokemon-go-api and PvPoke disagree on ${e.name}'s stats (${fmt(e.ownStats)} vs ${fmt(theirs)}), and the site uses pokemon-go-api's, so its CP may be off.\nCheck another source; if pokemon-go-api is wrong, fix on the edit page: override the boss's CP.`,
			});
		}
	}
	if (keys.length && !matched) throw new Error("PvPoke matched none of the board's Pokémon; its ids or stats fields may have changed.");
	if (unmatched.length) console.log(`Not in PvPoke, so not cross-checked: ${unmatched.join(', ')}`);
	return problems;
}

export function spriteProblems(dex: Record<string, PokedexEntry>, keys: string[]): Problem[] {
	return keys
		.filter((k) => dex[k] && !dex[k].pokeapiMatched)
		.map((k) => ({ id: `sprite:${k}`, message: `No sprite found for ${dex[k].name}, so the site shows the base form's picture.\nCosmetic: the numbers are right.` }));
}

type Loose = { name?: unknown; ownStats?: Stats; catchStats?: Stats; types?: unknown; catchTypes?: unknown; sprite?: unknown } | null;
// Stats from untrusted JSON: any field may be missing or not a number.
const finite = (s: Stats | undefined) => !!s && [s.atk, s.def, s.sta].every(Number.isFinite);
const typeList = (t: unknown) => Array.isArray(t) && t.length > 0 && t.every((x) => typeof x === 'string' && x !== '');

/**
 * Why a Pokédex (built or saved) can't be used, or null when it can: it needs entries, and every entry needs a name,
 * finite stats, types, and a positive whole-number sprite. A renamed field upstream would otherwise publish NaN CPs,
 * or bosses with no weather boost.
 */
export function pokedexIssue(x: unknown): string | null {
	if (typeof x !== 'object' || x === null || Array.isArray(x) || !Object.keys(x).length) return 'no entries';
	for (const [key, e] of Object.entries(x as Record<string, Loose>)) {
		if (typeof e?.name !== 'string') return `${key} has no name`;
		if (!finite(e.ownStats) || !finite(e.catchStats)) return `${key} has no numeric stats`;
		if (!typeList(e.types) || !typeList(e.catchTypes)) return `${key} has no types`;
		if (!Number.isInteger(e.sprite) || Number(e.sprite) <= 0) return `${key} has no sprite number`;
	}
	return null;
}

export const validPokedex = (x: unknown): x is Record<string, PokedexEntry> => pokedexIssue(x) === null;
