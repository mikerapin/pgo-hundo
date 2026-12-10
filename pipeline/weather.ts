import type { Weather } from '../src/data/schema.ts';

const BOOSTS: [Weather, string[]][] = [
	['sunny', ['fire', 'grass', 'ground']],
	['rain', ['water', 'electric', 'bug']],
	['partly-cloudy', ['normal', 'rock']],
	['cloudy', ['fairy', 'fighting', 'poison']],
	['windy', ['dragon', 'flying', 'psychic']],
	['snow', ['ice', 'steel']],
	['fog', ['dark', 'ghost']],
];

/** Weather that boosts any of the given English type names, in canonical order. */
export function weatherFor(types: string[]): Weather[] {
	const t = new Set(types.map((x) => x.toLowerCase()));
	return BOOSTS.filter(([, boosted]) => boosted.some((b) => t.has(b))).map(([w]) => w);
}
