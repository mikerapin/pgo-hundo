// Data sourced from pogoapi.net (https://pogoapi.net) — community-maintained Pokémon GO data
import { Weather } from '../const/weather';

export type PokemonStat = {
  pokemon_id: number;
  pokemon_name: string;
  form: string;
  base_attack: number;
  base_defense: number;
  base_stamina: number;
};

export type ShinyEntry = {
  id: number;
  name: string;
  found_wild?: boolean;
  found_raid?: boolean;
  found_egg?: boolean;
  found_evolution?: boolean;
  found_research?: boolean;
  found_photobomb?: boolean;
};

const FORM_MAP: Record<string, string> = {
  '-galar': 'Galarian',
  '-alola': 'Alolan',
  '-hisui': 'Hisuian',
  '-paldea': 'Paldean',
};

export function deriveFormName(searchKey: string): string {
  if (!searchKey) return 'Normal';
  for (const [suffix, form] of Object.entries(FORM_MAP)) {
    if (searchKey.includes(suffix)) return form;
  }
  return 'Normal';
}

const CPM_L20 = 0.5974;
const CPM_L25 = 0.667934;

export function calcHundoCP(baseAtk: number, baseDef: number, baseStamina: number, cpm: number): number {
  return Math.floor(((baseAtk + 15) * Math.sqrt(baseDef + 15) * Math.sqrt(baseStamina + 15) * cpm * cpm) / 10);
}

export function calcRegularHundo(baseAtk: number, baseDef: number, baseStamina: number): number {
  return calcHundoCP(baseAtk, baseDef, baseStamina, CPM_L20);
}

export function calcWeatherHundo(baseAtk: number, baseDef: number, baseStamina: number): number {
  return calcHundoCP(baseAtk, baseDef, baseStamina, CPM_L25);
}

export function findPokemonStats(stats: PokemonStat[], dexId: number, searchKey: string): PokemonStat | undefined {
  const formName = deriveFormName(searchKey);
  return (
    stats.find((s) => s.pokemon_id === dexId && s.form === formName) ??
    stats.find((s) => s.pokemon_id === dexId && s.form === 'Normal')
  );
}

const BASE = 'https://pogoapi.net/api/v1';

export const pokemonStatsPromise: Promise<PokemonStat[]> =
  fetch(`${BASE}/pokemon_stats.json`).then((r) => r.json());

export const shinyPokemonPromise: Promise<Record<string, ShinyEntry>> =
  fetch(`${BASE}/shiny_pokemon.json`).then((r) => r.json());

const POGOAPI_WEATHER_MAP: Record<string, Weather> = {
  'Clear': Weather.CLEAR,
  'Fog': Weather.FOG,
  'Overcast': Weather.CLOUDY,
  'Partly Cloudy': Weather.PARTLY_CLOUDY,
  'Rainy': Weather.RAIN,
  'Snow': Weather.SNOW,
  'Windy': Weather.WINDY,
};

export function deriveWeatherBoosts(
  pokemonTypes: string[],
  boosts: Record<string, string[]>,
): Weather[] {
  const typeToWeather: Record<string, Weather> = {};
  for (const [weatherKey, types] of Object.entries(boosts)) {
    const weather = POGOAPI_WEATHER_MAP[weatherKey];
    if (!weather) continue;
    for (const type of types) {
      typeToWeather[type.toLowerCase()] = weather;
    }
  }
  const result = new Set<Weather>();
  for (const type of pokemonTypes) {
    const weather = typeToWeather[type.toLowerCase()];
    if (weather) result.add(weather);
  }
  return [...result];
}

export const weatherBoostsPromise: Promise<Record<string, string[]>> =
  fetch(`${BASE}/weather_boosts.json`).then((r) => r.json());
