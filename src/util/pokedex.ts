import { Pokedex } from 'pokeapi-js-wrapper';

// Module-level singleton — shared IndexedDB cache across all consumers
export const pokedexPromise = Pokedex.init();

// Fetched once at startup; all PokemonRow instances share this promise
export const pokemonNamesPromise: Promise<string[]> = pokedexPromise.then((pokedex) =>
  pokedex.getPokemonsList({ limit: 2000, offset: 0 }).then((res) =>
    res.results.map((r) => r.name)
  )
);
