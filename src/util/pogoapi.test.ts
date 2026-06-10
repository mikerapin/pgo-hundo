import { describe, expect, it } from 'vitest';
import { Weather } from '../const/weather';
import { calcHundoCP, calcRegularHundo, calcWeatherHundo, deriveFormName, deriveWeatherBoosts, findPokemonStats } from './pogoapi';
import type { PokemonStat } from './pogoapi';

describe('deriveFormName', () => {
  it('returns Normal for empty searchKey', () => {
    expect(deriveFormName('')).toBe('Normal');
  });

  it('returns Galarian for -galar suffix', () => {
    expect(deriveFormName('articuno-galar')).toBe('Galarian');
  });

  it('returns Alolan for -alola suffix', () => {
    expect(deriveFormName('rattata-alola')).toBe('Alolan');
  });

  it('returns Hisuian for -hisui suffix', () => {
    expect(deriveFormName('typhlosion-hisui')).toBe('Hisuian');
  });

  it('returns Paldean for -paldea suffix', () => {
    expect(deriveFormName('tauros-paldea-combat')).toBe('Paldean');
  });

  it('returns Normal for unrecognized suffix', () => {
    expect(deriveFormName('pikachu-hat-2024')).toBe('Normal');
  });
});

describe('calcHundoCP', () => {
  it('applies the GO CP formula correctly', () => {
    // floor(((100+15) * sqrt(100+15) * sqrt(100+15) * 0.5974^2) / 10)
    // = floor((115 * 115 * 0.35689276) / 10)
    // = floor(4719.39 / 10) = 471
    expect(calcHundoCP(100, 100, 100, 0.5974)).toBe(471);
  });
});

describe('calcRegularHundo', () => {
  it('uses L20 CPM (0.5974)', () => {
    expect(calcRegularHundo(100, 100, 100)).toBe(471);
  });
});

describe('calcWeatherHundo', () => {
  it('uses L25 CPM (0.667934)', () => {
    // floor((115 * 115 * 0.667934^2) / 10)
    // = floor((13225 * 0.44613) / 10) = floor(590.0) = 590
    expect(calcWeatherHundo(100, 100, 100)).toBe(590);
  });
});

describe('findPokemonStats', () => {
  const stats: PokemonStat[] = [
    { pokemon_id: 144, pokemon_name: 'Articuno', form: 'Normal', base_attack: 192, base_defense: 249, base_stamina: 180 },
    { pokemon_id: 144, pokemon_name: 'Articuno', form: 'Galarian', base_attack: 198, base_defense: 189, base_stamina: 190 },
    { pokemon_id: 145, pokemon_name: 'Zapdos', form: 'Normal', base_attack: 253, base_defense: 188, base_stamina: 185 },
  ];

  it('returns the Normal form for a plain searchKey', () => {
    const result = findPokemonStats(stats, 144, '');
    expect(result?.form).toBe('Normal');
    expect(result?.base_attack).toBe(192);
  });

  it('returns the Galarian form when searchKey ends in -galar', () => {
    const result = findPokemonStats(stats, 144, 'articuno-galar');
    expect(result?.form).toBe('Galarian');
    expect(result?.base_attack).toBe(198);
  });

  it('falls back to Normal when the named form does not exist', () => {
    const result = findPokemonStats(stats, 144, 'articuno-hisui');
    expect(result?.form).toBe('Normal');
  });

  it('returns undefined when the dex ID is not present at all', () => {
    expect(findPokemonStats(stats, 999, '')).toBeUndefined();
  });
});

describe('deriveWeatherBoosts', () => {
  const boosts: Record<string, string[]> = {
    'Clear': ['Grass', 'Ground', 'Fire'],
    'Fog': ['Dark', 'Ghost'],
    'Overcast': ['Fairy', 'Fighting', 'Poison'],
    'Partly Cloudy': ['Normal', 'Rock'],
    'Rainy': ['Water', 'Electric', 'Bug'],
    'Snow': ['Ice', 'Steel'],
    'Windy': ['Dragon', 'Flying', 'Psychic'],
  };

  it('returns correct weather for a single-type pokemon', () => {
    expect(deriveWeatherBoosts(['fire'], boosts)).toEqual([Weather.CLEAR]);
  });

  it('returns multiple weathers for a dual-type pokemon', () => {
    const result = deriveWeatherBoosts(['fire', 'flying'], boosts);
    expect(result).toContain(Weather.CLEAR);
    expect(result).toContain(Weather.WINDY);
    expect(result).toHaveLength(2);
  });

  it('handles uppercase type names (case-insensitive)', () => {
    expect(deriveWeatherBoosts(['Fire'], boosts)).toEqual([Weather.CLEAR]);
  });

  it('returns empty array for unknown types', () => {
    expect(deriveWeatherBoosts(['unknown'], boosts)).toEqual([]);
  });

  it('returns empty array for empty types array', () => {
    expect(deriveWeatherBoosts([], boosts)).toEqual([]);
  });
});
