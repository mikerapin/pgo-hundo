import { Pokedex } from 'pokeapi-js-wrapper';

// Module-level singleton — shared IndexedDB cache across all consumers
export const pokedexPromise = Pokedex.init();
