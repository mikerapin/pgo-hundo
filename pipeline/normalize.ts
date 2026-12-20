import { PVPOKE_FORMS, type PokedexEntry } from './pokedex.ts';

type Dex = Record<string, PokedexEntry>;

export type Parsed = {
	key: string;
	catchKey: string;
	shadow: boolean;
	max: 'dynamax' | 'gigantamax' | null;
	costume: string | null;
};

const squash = (s: string) =>
	s
		.replace(/♀/g, 'female')
		.replace(/♂/g, 'male')
		.replace(/[^\p{L}\p{N}]/gu, '')
		.toLowerCase();

const COSTUME_WORD = /^(Hat|Cap|Jacket|Bow|Crown|Scarf|Shirt|Costume|Outfit|Glasses|Flower|Clone)$/i;
const isCostumeWord = (w: string) => /['’]s/.test(w) || COSTUME_WORD.test(w);
const FORM_WORD = /^(Shadow|Dynamax|Gigantamax|Mega|Primal|Alolan|Galarian|Hisuian|Paldean|White|Black|Origin|Forme)$/i;
const REGION: Record<string, string> = { Alolan: 'ALOLA', Galarian: 'GALARIAN', Hisuian: 'HISUIAN', Paldean: 'PALDEA' };

/** Top-level species key for an English name, or null. */
export function speciesKey(name: string, dex: Dex): string | null {
	const want = squash(name);
	if (!want) return null;
	for (const e of Object.values(dex)) if (e.key === e.species && squash(e.name) === want) return e.key;
	return null;
}

const PREFIX = /^(Shadow|Dynamax|Gigantamax) /;

/** A source's name without its leading Shadow, Dynamax, or Gigantamax. */
export function baseName(raw: string): string {
	let rest = raw.trim();
	for (let m = PREFIX.exec(rest); m; m = PREFIX.exec(rest)) rest = rest.slice(m[0].length);
	return rest;
}

/** Parses a source's boss name to an exact form key, or null. Never falls back to a base species. */
export function parseName(raw: string, dex: Dex, aliases: Record<string, string>): Parsed | null {
	let rest = raw.trim();
	let shadow = false;
	let max: Parsed['max'] = null;
	let suffix = '';
	let costume: string | null = null;
	let key: string | null = null;

	for (;;) {
		if (Object.prototype.hasOwnProperty.call(aliases, rest)) {
			key = aliases[rest];
			break;
		}
		const prefix = PREFIX.exec(rest)?.[1];
		if (!prefix) break;
		if (prefix === 'Shadow') shadow = true;
		else max = prefix === 'Dynamax' ? 'dynamax' : 'gigantamax';
		rest = rest.slice(prefix.length + 1);
	}

	if (key === null) {
		for (;;) {
			const word = rest.split(' ')[0];
			const after = rest.slice(word.length + 1);
			let add: string | null = null;
			if (word === 'Mega') {
				const m = after.match(/^(.+) ([XY])$/);
				if (m && speciesKey(m[1], dex)) {
					add = `_MEGA_${m[2]}`;
					rest = m[1];
				} else add = '_MEGA';
			} else if (word === 'Primal') add = '_PRIMAL';
			else if (REGION[word]) add = `_${REGION[word]}`;
			else if (word === 'White' || word === 'Black') add = `_${word.toUpperCase()}`;
			else if (word === 'Origin') add = '_ORIGIN';
			if (add === null || !after) break;
			suffix += add;
			if (!add.startsWith('_MEGA_')) rest = word === 'Origin' ? after.replace(/^Forme /, '') : after;
		}

		const paren = rest.match(/^(.+?) \((.+)\)$/);
		let base: string | null;
		if (paren) {
			base = speciesKey(paren[1], dex);
			if (base) suffix += `_${paren[2].replace(/ Forme$/i, '').toUpperCase().replace(/\s+/g, '_')}`;
		} else {
			base = speciesKey(rest, dex);
			if (!base) {
				const words = rest.split(' ');
				for (let i = 1; i < words.length && !base; i++) {
					const lead = words.slice(0, i);
					base = lead.some(isCostumeWord) && !lead.some((w) => FORM_WORD.test(w)) ? speciesKey(words.slice(i).join(' '), dex) : null;
					if (base) costume = lead.join(' ');
				}
			}
		}
		// A form taken from PvPoke, named in full as the Pokédex names it ("Armored Mewtwo").
		const named = base || suffix ? undefined : PVPOKE_FORMS.map((k) => dex[k]).find((e) => e?.name === rest);
		if (named) key = named.key;
		else if (!base) return null;
		else key = base + suffix;
	}

	if (max === 'gigantamax') key += '_GIGANTAMAX';
	const entry = dex[key];
	if (!entry) return null;
	const catchKey = /_(MEGA(_[XY])?|PRIMAL|GIGANTAMAX)$/.test(key) ? entry.species : key;
	return { key, catchKey, shadow, max, costume };
}
