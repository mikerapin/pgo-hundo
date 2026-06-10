import { useEffect, useState } from 'preact/hooks';
import { Weather } from '../../const/weather';
import { pokedexPromise, pokemonNamesPromise } from '../../util/pokedex';
import { calcRegularHundo, calcWeatherHundo, deriveWeatherBoosts, findPokemonStats, pokemonStatsPromise, shinyPokemonPromise, weatherBoostsPromise } from '../../util/pogoapi';
import './style.css';

export type PokemonDraft = {
  rowId: string;
  id: string;
  name: string;
  searchKey: string;
  spriteUrl: string;
  regularHundo: string;
  weatherHundo: string;
  canBeShiny: boolean;
  shadow: boolean;
  primal: boolean;
  origin: boolean;
  weather: Weather[];
};

export type RowError = { id?: string; regularHundo?: string };

export const emptyPokemonDraft = (): PokemonDraft => ({
  rowId: crypto.randomUUID(),
  id: '',
  name: '',
  searchKey: '',
  spriteUrl: '',
  regularHundo: '',
  weatherHundo: '',
  canBeShiny: false,
  shadow: false,
  primal: false,
  origin: false,
  weather: [],
});

const WEATHER_OPTIONS = Object.values(Weather);

const WEATHER_ICONS: Record<Weather, string> = {
  [Weather.CLEAR]: '☀️',
  [Weather.CLOUDY]: '☁️',
  [Weather.FOG]: '🌫️',
  [Weather.PARTLY_CLOUDY]: '⛅',
  [Weather.RAIN]: '🌧️',
  [Weather.SNOW]: '❄️',
  [Weather.WINDY]: '💨',
};

type Props = {
  index: number;
  value: PokemonDraft;
  errors?: RowError;
  onChange: (index: number, value: PokemonDraft) => void;
  onRemove: (index: number) => void;
  onAutoFillError?: () => void;
};

export const PokemonRow = ({ index, value, errors, onChange, onRemove, onAutoFillError }: Props) => {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [allNames, setAllNames] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  useEffect(() => {
    pokemonNamesPromise.then(setAllNames);
  }, []);

  useEffect(() => {
    if (!value.id || value.name) return;
    const lookup = value.searchKey || value.id;
    pokedexPromise.then((pokedex) => {
      pokedex.getPokemonByName([String(lookup)]).then((results) => {
        if (!results?.length) return;
        const result = results[0];
        onChange(index, { ...value, name: result.name, spriteUrl: result.sprites.front_default ?? '' });
      }).catch(() => {});
    });
  }, []);

  const normalizeQuery = (q: string) => q.toLowerCase().trim().replace(/\s+/g, '-');

  const suggestions = query.length >= 2
    ? allNames.filter((n) => n.startsWith(normalizeQuery(query))).slice(0, 8)
    : [];

  const update = (patch: Partial<PokemonDraft>) => onChange(index, { ...value, ...patch });

  const handleSearch = async (nameOverride?: string) => {
    const term = normalizeQuery(nameOverride ?? query);
    if (!term || searching) return;
    setSearching(true);
    setShowSuggestions(false);
    setSearchError('');
    try {
      const pokedex = await pokedexPromise;
      const results = await pokedex.getPokemonByName([term]);
      if (!results?.length) throw new Error();
      const result = results[0];
      const speciesIdMatch = result.species.url.match(/\/(\d+)\/$/);
      const speciesId = speciesIdMatch ? speciesIdMatch[1] : String(result.id);
      const searchKey = String(result.id) !== speciesId ? result.name : '';

      const patch: Partial<PokemonDraft> = {
        id: speciesId,
        name: result.name,
        searchKey,
        spriteUrl: result.sprites.front_default ?? '',
      };

      const [statsResult, shinyResult, weatherResult] = await Promise.allSettled([
        pokemonStatsPromise,
        shinyPokemonPromise,
        weatherBoostsPromise,
      ]);

      let autoFillFailed = false;

      if (statsResult.status === 'fulfilled') {
        const entry = findPokemonStats(statsResult.value, parseInt(speciesId), searchKey);
        if (entry) {
          patch.regularHundo = String(calcRegularHundo(entry.base_attack, entry.base_defense, entry.base_stamina));
          patch.weatherHundo = String(calcWeatherHundo(entry.base_attack, entry.base_defense, entry.base_stamina));
        }
      } else {
        autoFillFailed = true;
      }

      if (shinyResult.status === 'fulfilled') {
        patch.canBeShiny = shinyResult.value[speciesId]?.found_raid ?? false;
      } else {
        autoFillFailed = true;
      }

      if (weatherResult.status === 'fulfilled') {
        const pokemonTypes = result.types.map((t) => t.type.name);
        patch.weather = deriveWeatherBoosts(pokemonTypes, weatherResult.value);
      } else {
        autoFillFailed = true;
      }

      update(patch);
      if (autoFillFailed) onAutoFillError?.();
    } catch {
      setSearchError('Pokémon not found');
    } finally {
      setSearching(false);
    }
  };

  const toggleWeather = (w: Weather) => {
    const weather = value.weather.includes(w)
      ? value.weather.filter((x) => x !== w)
      : [...value.weather, w];
    update({ weather });
  };

  return (
    <div class="pokemon-row">
      <div class="pokemon-search">
        <div class="pokemon-search-input-wrap">
          <input
            type="search"
            placeholder="Search Pokémon…"
            value={query}
            onInput={(e) => { setQuery((e.target as HTMLInputElement).value); setShowSuggestions(true); setActiveIndex(null); }}
            onFocus={() => setShowSuggestions(true)}
            onBlur={() => { setShowSuggestions(false); setActiveIndex(null); }}
            aria-activedescendant={activeIndex !== null ? `ps-opt-${index}-${activeIndex}` : undefined}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (suggestions.length > 0) {
                  setShowSuggestions(true);
                  setActiveIndex((prev) => prev === null ? 0 : Math.min(prev + 1, suggestions.length - 1));
                }
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) => (prev === null || prev === 0) ? null : prev - 1);
              } else if (e.key === 'Escape') {
                setShowSuggestions(false);
                setActiveIndex(null);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                if (activeIndex !== null && suggestions[activeIndex]) {
                  handleSearch(suggestions[activeIndex]);
                  setActiveIndex(null);
                } else {
                  handleSearch();
                }
              }
            }}
          />
          {showSuggestions && suggestions.length > 0 && (
            <ul class="pokemon-suggestions" role="listbox">
              {suggestions.map((name, idx) => (
                <li
                  key={name}
                  id={`ps-opt-${index}-${idx}`}
                  role="option"
                  aria-selected={activeIndex === idx}
                  class={activeIndex === idx ? 'pokemon-suggestion-active' : undefined}
                  onMouseDown={() => handleSearch(name)}
                >
                  {name}
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" onClick={() => handleSearch()} disabled={searching}>
          {searching ? '…' : 'Search'}
        </button>
        {searchError && <span class="event-form-error" role="alert">{searchError}</span>}
      </div>
      {value.spriteUrl && (
        <div class="pokemon-search-result">
          <img class="pokemon-search-sprite" src={value.spriteUrl} alt={value.name} />
          <span class="pokemon-search-name">{value.name}</span>
        </div>
      )}
      <div class="pokemon-row-fields">
        <div class="pokemon-row-field">
          <label for={`pr-id-${index}`}>ID</label>
          <input
            id={`pr-id-${index}`}
            type="number"
            min="1"
            value={value.id}
            onInput={(e) => update({ id: (e.target as HTMLInputElement).value })}
            aria-invalid={!!errors?.id}
          />
          {errors?.id && <span class="event-form-error">{errors.id}</span>}
        </div>
        <div class="pokemon-row-field">
          <label for={`pr-rh-${index}`}>Regular CP</label>
          <input
            id={`pr-rh-${index}`}
            type="number"
            min="1"
            value={value.regularHundo}
            onInput={(e) => update({ regularHundo: (e.target as HTMLInputElement).value })}
            aria-invalid={!!errors?.regularHundo}
          />
          {errors?.regularHundo && <span class="event-form-error">{errors.regularHundo}</span>}
        </div>
        <div class="pokemon-row-field">
          <label for={`pr-wh-${index}`}>Weather CP</label>
          <input
            id={`pr-wh-${index}`}
            type="number"
            min="0"
            value={value.weatherHundo}
            onInput={(e) => update({ weatherHundo: (e.target as HTMLInputElement).value })}
          />
        </div>
      </div>
      {value.searchKey && (
        <div class="pokemon-row-field pokemon-row-searchkey">
          <label for={`pr-sk-${index}`}>Search key</label>
          <input
            id={`pr-sk-${index}`}
            type="text"
            value={value.searchKey}
            onInput={(e) => update({ searchKey: (e.target as HTMLInputElement).value })}
          />
        </div>
      )}
      <div class="pokemon-row-checks">
        <label><input type="checkbox" checked={value.canBeShiny} onChange={(e) => update({ canBeShiny: (e.target as HTMLInputElement).checked })} /> Shiny</label>
        <label><input type="checkbox" checked={value.shadow} onChange={(e) => update({ shadow: (e.target as HTMLInputElement).checked })} /> Shadow</label>
        <label><input type="checkbox" checked={value.primal} onChange={(e) => update({ primal: (e.target as HTMLInputElement).checked })} /> Primal</label>
        <label><input type="checkbox" checked={value.origin} onChange={(e) => update({ origin: (e.target as HTMLInputElement).checked })} /> Origin</label>
      </div>
      <div class="pokemon-row-weather">
        <span class="pokemon-row-label">Weather:</span>
        <div class="pokemon-row-weather-options">
          {WEATHER_OPTIONS.map((w) => (
            <label key={w}>
              <input type="checkbox" checked={value.weather.includes(w)} onChange={() => toggleWeather(w)} />
              {WEATHER_ICONS[w]} {w}
            </label>
          ))}
        </div>
      </div>
      <button type="button" class="pokemon-row-remove" onClick={() => onRemove(index)}>
        Remove
      </button>
    </div>
  );
};
