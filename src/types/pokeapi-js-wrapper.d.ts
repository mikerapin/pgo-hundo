declare module 'pokeapi-js-wrapper' {
  interface NamedAPIResource {
    name: string;
    url: string;
    [property: string]: any;
  }

  interface PokemonSprites {
    front_default: string;
    front_shiny: string | null;
    [property: string]: any;
  }

  interface PokemonType {
    slot: number;
    type: { name: string; url: string };
  }

  interface Pokemon {
    id: number;
    name: string;
    species: NamedAPIResource;
    sprites: PokemonSprites;
    types: PokemonType[];
    [property: string]: any;
  }

  interface NamedAPIResourceList {
    count: number;
    next: string | null;
    previous: string | null;
    results: NamedAPIResource[];
  }

  class Pokedex {
    static init(config?: object): Promise<Pokedex>;
    getPokemonByName(nameOrId: string | number): Promise<Pokemon>;
    getPokemonByName(namesOrIds: (string | number)[]): Promise<Pokemon[]>;
    getPokemonsList(options?: { limit?: number; offset?: number }): Promise<NamedAPIResourceList>;
    resource(path: string): Promise<any>;
    resource(paths: string[]): Promise<any[]>;
  }
}
