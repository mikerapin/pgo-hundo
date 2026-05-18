import { Pokedex, Pokemon } from 'pokeapi-js-wrapper';
import { useEffect, useState } from 'preact/hooks';
import { LogoLink } from '../components/LogoLink';
import { randomPokemonPokedexId } from '../util/random';

// Module-level singleton shared with any other Pokedex consumers in this page context
const pokedexPromise = Pokedex.init();

export function NotFound() {
  const [pokemon, setPokemon] = useState<Pokemon | null>(null);
  const [cssFilter, setCssFilter] = useState(0);

  useEffect(() => {
    let cancelled = false;
    pokedexPromise
      .then(pokedex => pokedex.getPokemonByName(randomPokemonPokedexId()))
      .then(res => { if (!cancelled) setPokemon(res); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  if (!pokemon) {
    return null;
  }

  return (
    <>
      <header style={{ textAlign: 'center', marginTop: '1rem' }}>
        <LogoLink />
      </header>
      <section style={{ textAlign: 'center', marginTop: '5em' }}>

        <h1>404: Not Found</h1>
        <h3>Who's that Pokémon??</h3>
        <img style={{ height: '275px', filter: `brightness(${cssFilter})` }}
             src={pokemon.sprites.other['official-artwork'].front_default} alt={pokemon.species.name}
             onClick={() => {
               setCssFilter(1);
             }} />
        {cssFilter ?
          <p style={{ marginTop: '1em', textTransform: 'capitalize' }}><em>It's {pokemon.species.name}!</em></p> :
          <p style={{ marginTop: '1.5em', fontSize: '.75em' }}><em>Click to reveal</em></p>}
      </section>
    </>
  );
}
