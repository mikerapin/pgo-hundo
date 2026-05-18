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

  interface Pokemon {
    id: number;
    name: string;
    species: NamedAPIResource;
    sprites: PokemonSprites;
    [property: string]: any;
  }

  class Pokedex {
    static init(config?: object): Promise<Pokedex>;
    getPokemonByName(nameOrId: string | number): Promise<Pokemon>;
    getPokemonByName(namesOrIds: (string | number)[]): Promise<Pokemon[]>;
    resource(path: string): Promise<any>;
    resource(paths: string[]): Promise<any[]>;
  }
}
