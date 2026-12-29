import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildPokedex } from './pokedex.ts';
import { baseName, parseName, speciesKey } from './normalize.ts';

const load = (f: string) => JSON.parse(readFileSync(`pipeline/test-data/${f}`, 'utf8'));
const dex = buildPokedex(load('pokedex.json'), load('pokeapi-list.json'));
const p = (raw: string, aliases: Record<string, string> = {}) => parseName(raw, dex, aliases);
// Costumed bosses that the snapshot's Pokédex lacks. Only their names matter here.
const holiday = {
	...dex,
	...Object.fromEntries(
		['Dedenne', 'Wooloo', 'Sudowoodo', 'Tangrowth', 'Charjabug', 'Clodsire', 'Jigglypuff', 'Hoothoot'].map((name) => {
			const key = name.toUpperCase();
			return [key, { ...dex.PIKACHU, key, species: key, name }];
		}),
	),
};
const plain = { shadow: false, max: null, costume: null };

describe('parseName', () => {
	it('reads Shadow', () => {
		expect(p('Shadow Dialga')).toEqual({ key: 'DIALGA', catchKey: 'DIALGA', ...plain, shadow: true });
	});
	it('reads Mega X with the base species as catchKey', () => {
		expect(p('Mega Charizard X')).toEqual({ key: 'CHARIZARD_MEGA_X', catchKey: 'CHARIZARD', ...plain });
	});
	it('reads region prefixes', () => {
		expect(p('Alolan Diglett')?.key).toBe('DIGLETT_ALOLA');
	});
	it('reads parenthetical forms', () => {
		expect(p('Frillish (Female)')?.key).toBe('FRILLISH_FEMALE');
		expect(p('Tornadus (Therian)')?.key).toBe('TORNADUS_THERIAN');
		expect(p('Tornadus (Therian Forme)')?.key).toBe('TORNADUS_THERIAN');
	});
	it('reads Origin Forme and White Kyurem', () => {
		expect(p('Origin Forme Dialga')?.key).toBe('DIALGA_ORIGIN');
		expect(p('White Kyurem')?.key).toBe('KYUREM_WHITE');
	});
	it('reads Dynamax and Gigantamax', () => {
		expect(p('Dynamax Deino')).toEqual({ key: 'DEINO', catchKey: 'DEINO', ...plain, max: 'dynamax' });
		expect(p('Gigantamax Inteleon')).toEqual({
			key: 'INTELEON_GIGANTAMAX',
			catchKey: 'INTELEON',
			...plain,
			max: 'gigantamax',
		});
	});
	it('reads costumes', () => {
		expect(p("Calem's Hat Pikachu")).toEqual({ key: 'PIKACHU', catchKey: 'PIKACHU', ...plain, costume: "Calem's Hat" });
		expect(p('Calem’s Hat Pikachu')?.costume).toBe('Calem’s Hat');
		expect(p('Modern Jacket Machamp')).toMatchObject({ key: 'MACHAMP', costume: 'Modern Jacket' });
		expect(p('Clone Charizard')).toEqual({ key: 'CHARIZARD', catchKey: 'CHARIZARD', ...plain, costume: 'Clone' });
	});
	it('reads a costume named after the Pokémon', () => {
		const wearing = (raw: string) => parseName(raw, holiday, {});
		// Winter Holiday 2026, as ScrapedDuck wrote them.
		expect(wearing('Dedenne wearing Holiday Attire')).toEqual({ key: 'DEDENNE', catchKey: 'DEDENNE', ...plain, costume: 'Holiday Attire' });
		expect(wearing('Wooloo wearing Holiday Attire')).toMatchObject({ key: 'WOOLOO', costume: 'Holiday Attire' });
		expect(wearing('Sudowoodo wearing winter attire')).toMatchObject({ key: 'SUDOWOODO', costume: 'Winter Attire' });
		expect(wearing('Tangrowth wearing holiday attire')).toMatchObject({ key: 'TANGROWTH', costume: 'Holiday Attire' });
		expect(wearing('Charjabug wearing winter attire')).toMatchObject({ key: 'CHARJABUG', costume: 'Winter Attire' });
		expect(wearing('Clodsire wearing holiday attire')).toMatchObject({ key: 'CLODSIRE', costume: 'Holiday Attire' });
		// New Year's 2027, Halloween 2026, and PokémonXP 2026.
		expect(wearing('Jigglypuff wearing a ribbon')).toMatchObject({ key: 'JIGGLYPUFF', costume: 'Ribbon' });
		expect(wearing("Hoothoot wearing a New Year's outfit")).toMatchObject({ key: 'HOOTHOOT', costume: "New Year's Outfit" });
		expect(wearing('Pikachu wearing a hat and capelet')).toMatchObject({ key: 'PIKACHU', costume: 'Hat and Capelet' });
		expect(wearing('Pikachu wearing a Cosmog-themed spacesuit')).toMatchObject({ key: 'PIKACHU', costume: 'Cosmog-themed Spacesuit' });
		expect(wearing('Gengar wearing a Tricks & Treats costume')).toMatchObject({ key: 'GENGAR', costume: 'Tricks & Treats Costume' });
	});
	it.each([
		['Winter Attire Sudowoodo', 'SUDOWOODO', 'Winter Attire'],
		['Holiday Pikachu', 'PIKACHU', 'Holiday'],
		['Ribbon Jigglypuff', 'JIGGLYPUFF', 'Ribbon'],
		['New Years Hat Hoothoot', 'HOOTHOOT', 'New Years Hat'],
		['Halloween Pikachu', 'PIKACHU', 'Halloween'],
		['Trick or Treat Gengar', 'GENGAR', 'Trick or Treat'],
		['Fashionable Diglett', 'DIGLETT', 'Fashionable'],
		['Winter Beanie Pikachu', 'PIKACHU', 'Winter Beanie'],
		['Headband Pikachu', 'PIKACHU', 'Headband'],
		['World Championships 2024 Pikachu', 'PIKACHU', 'World Championships 2024'],
	])('reads the costume in "%s"', (raw, key, costume) => {
		expect(parseName(raw, holiday, {})).toMatchObject({ key, costume });
	});
	it('keeps the form of a costumed Pokémon', () => {
		expect(p('Shadow Stantler wearing holiday bells')).toMatchObject({ key: 'STANTLER', shadow: true, costume: 'Holiday Bells' });
		expect(p('Dynamax Pikachu wearing a party hat')).toMatchObject({ key: 'PIKACHU', max: 'dynamax', costume: 'Party Hat' });
		expect(p('Alolan Diglett wearing a scarf')).toMatchObject({ key: 'DIGLETT_ALOLA', costume: 'Scarf' });
		expect(p('Frillish (Female) wearing a crown')).toMatchObject({ key: 'FRILLISH_FEMALE', costume: 'Crown' });
		expect(p('Diglett wearing a scarf (Alola)')).toMatchObject({ key: 'DIGLETT_ALOLA', costume: 'Scarf' });
		expect(p('Mega Slowbro wearing a scarf')).toMatchObject({ key: 'SLOWBRO_MEGA', catchKey: 'SLOWBRO', costume: 'Scarf' });
	});
	it('never reads a form with its own stats or types as a costume', () => {
		const withArmored = buildPokedex(load('pokedex.json'), load('pokeapi-list.json'), load('pvpoke.json'));
		for (const d of [dex, withArmored]) {
			expect(parseName('Mewtwo wearing armor', d, {})).toBeNull();
			expect(parseName('Mewtwo wearing a suit of armor', d, {})).toBeNull();
			expect(parseName('Armored Costume Mewtwo', d, {})).toBeNull();
		}
		expect(p('Diglett wearing an Alolan shirt')).toBeNull();
		expect(p('Pikachu wearing a bow (Phony Form)')).toBeNull();
		expect(p('mega Slowbro wearing a scarf')).toBeNull();
		expect(p('Mega Diglett wearing a scarf')).toBeNull();
		expect(p('Rapid Strike Style Pikachu')).toBeNull();
	});
	it('returns null for a costumed name whose Pokémon is unknown', () => {
		expect(p('Missingno wearing holiday attire')).toBeNull();
		expect(p('Holiday Attire Missingno')).toBeNull();
		expect(p('Pikachu wearing')).toBeNull();
		expect(p('wearing a hat')).toBeNull();
	});
	it('lets an alias win over the costume, and reads an aliased Pokémon in one', () => {
		expect(p('Mewtwo wearing armor', { 'Mewtwo wearing armor': 'MEWTWO' })).toEqual({ key: 'MEWTWO', catchKey: 'MEWTWO', ...plain });
		expect(p('Shadow Pika wearing a hat', { Pika: 'PIKACHU' })).toMatchObject({ key: 'PIKACHU', shadow: true, costume: 'Hat' });
	});
	it('reads a form by its full name when no rule covers it', () => {
		const withArmored = buildPokedex(load('pokedex.json'), load('pokeapi-list.json'), load('pvpoke.json'));
		const q = (raw: string) => parseName(raw, withArmored, {});
		expect(q('Armored Mewtwo')).toEqual({ key: 'MEWTWO_ARMORED', catchKey: 'MEWTWO_ARMORED', ...plain });
		expect(q('Shadow Armored Mewtwo')).toMatchObject({ key: 'MEWTWO_ARMORED', shadow: true });
		expect(q('armored Mewtwo')).toBeNull();
		expect(q('Mewtwo')?.key).toBe('MEWTWO');
		expect(q('Charizard')?.key).toBe('CHARIZARD');
		expect(q('Gigantamax Charizard')?.key).toBe('CHARIZARD_GIGANTAMAX');
	});
	it('never lets costume words swallow a form word', () => {
		expect(dex.DIGLETT_ALOLA).toBeDefined();
		expect(dex.SLOWBRO_MEGA).toBeDefined();
		expect(p("Calem's Hat Alolan Diglett")).toBeNull();
		expect(p('Hat Mega Slowbro')).toBeNull();
		expect(p('Hat mega Slowbro')).toBeNull();
		expect(p("calem's hat alolan diglett")).toBeNull();
	});
	it('never falls back to the base species on lowercase form words', () => {
		for (const raw of ['mega Slowbro', 'alolan Diglett', 'shadow Dialga', 'origin forme Dialga', 'white Kyurem'])
			expect(p(raw), raw).toBeNull();
		expect(p('Tornadus (therian forme)')?.key).toBe('TORNADUS_THERIAN');
	});
	it('matches names with punctuation', () => {
		expect(p('Ho-Oh')?.key).toBe('HO_OH');
		expect(p('Ting-Lu')?.key).toBe('TINGLU');
		expect(p("Farfetch'd")?.key).toBe('FARFETCHD');
	});
	it('returns null for unknown form words with the species present', () => {
		expect(dex.MEWTWO).toBeDefined();
		expect(p('Totally New Form Mewtwo')).toBeNull();
		expect(p('Mewtwo (Armored Mewtwo)')).toBeNull();
		expect(p('Mega Diglett')).toBeNull();
		expect(p('Gigantamax Deino')).toBeNull();
	});
	it('lets an alias win, prefixes still apply', () => {
		const a = { 'Frillish (Female)': 'FRILLISH' };
		expect(p('Frillish (Female)', a)?.key).toBe('FRILLISH');
		expect(p('Shadow Frillish (Female)', a)).toMatchObject({ key: 'FRILLISH', shadow: true });
	});
});

describe('speciesKey', () => {
	it('maps gender symbols', () => {
		const fake = {
			NIDORAN_FEMALE: { key: 'NIDORAN_FEMALE', species: 'NIDORAN_FEMALE', name: 'Nidoran♀' },
			NIDORAN_MALE: { key: 'NIDORAN_MALE', species: 'NIDORAN_MALE', name: 'Nidoran♂' },
		} as unknown as typeof dex;
		expect(speciesKey('Nidoran♀', fake)).toBe('NIDORAN_FEMALE');
		expect(speciesKey('Nidoran♂', fake)).toBe('NIDORAN_MALE');
	});
	it('returns null for unknown names', () => {
		expect(speciesKey('Nope', dex)).toBeNull();
	});
});

describe('baseName', () => {
	it('strips every leading Shadow, Dynamax, and Gigantamax', () => {
		expect(baseName('Shadow Zorua (Hisui)')).toBe('Zorua (Hisui)');
		expect(baseName(' Gigantamax Lapras ')).toBe('Lapras');
		expect(baseName('Mega Slowbro')).toBe('Mega Slowbro');
	});
});
