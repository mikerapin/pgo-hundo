import './style.css';
import { Pokedex } from 'pokeapi-js-wrapper';
import { useContext, useEffect, useState } from 'preact/hooks';
import { ModifiedPokemon } from 'types';
import { Header } from '../../components/Header';
import { HundoText } from '../../components/HundoText';
import { PokemonImage } from '../../components/PokemonImage';
import { CurrentEventContext } from '../../context/EventContext';
import { getPokemonName } from '../../util/pokemonName';

// Module-level singleton — initialized once so the IndexedDB cache persists across renders
const pokedexPromise = Pokedex.init();

export function Home() {
  const { currentEvent } = useContext(CurrentEventContext);
  const [pokemon, setPokemon] = useState<ModifiedPokemon[]>([]);

  useEffect(() => {
    if (!currentEvent) return;
    let cancelled = false;

    const ids = currentEvent.pokemon.map(p => p.searchKey ?? p.id);

    pokedexPromise
      .then(pokedex => pokedex.getPokemonByName(ids))
      .then(res => {
        if (cancelled) return;
        const updatedPokemon: ModifiedPokemon[] = res.map(resultPokemon => {
          const found = currentEvent.pokemon.find(ep =>
            resultPokemon.species.url.includes(`/${ep.id}/`)
          );
          return {
            ...resultPokemon,
            regularHundo: found?.regularHundo ?? 0,
            weatherHundo: found?.weatherHundo ?? 0,
            canBeShiny: found?.canBeShiny ?? false,
            weather: found?.weather ?? [],
            primal: found?.primal ?? false,
            shadow: found?.shadow ?? false,
            origin: found?.origin ?? false,
          } as ModifiedPokemon;
        });
        setPokemon(updatedPokemon);
      })
      .catch(err => {
        if (cancelled) return;
        console.error('Failed to fetch Pokémon data:', err);
      });

    return () => { cancelled = true; };
  }, [currentEvent]);

  if (!currentEvent) return <Header />;

  return (<>
      <Header />
      <div style={{ textAlign: 'center' }}>
        <h3>Selected Event:</h3>
        <h2>{currentEvent.name}</h2>
        <h5>{new Date(currentEvent.startDate).toLocaleDateString()}</h5>
        <div className="pokemon-list">
          {pokemon.map((modifiedPokemon => {
            return (
              <div className="pokemon-item">
                <h2 className={'pokemon-name'}>{getPokemonName(modifiedPokemon)}</h2>
                <div>
                  <PokemonImage pokemon={modifiedPokemon} />
                </div>
                <div>
                  <HundoText pokemon={modifiedPokemon} />
                  <div>
                    <a
                      href={`https://db.pokemongohub.net/pokemon/${modifiedPokemon.id}/iv-chart`}
                      target="_blank"
                      rel="noreferrer nofollow"
                    >
                      See full IV details
                    </a>
                  </div>
                </div>
              </div>
            );
          }))}
        </div>
      </div>
    </>
  );
}
