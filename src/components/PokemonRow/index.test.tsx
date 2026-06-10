import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { Weather } from '../../const/weather';
import { PokemonRow, emptyPokemonDraft } from './index';

const mockGetPokemonByName = vi.hoisted(() => vi.fn());

vi.mock('../../util/pokedex', () => ({
  pokedexPromise: Promise.resolve({ getPokemonByName: mockGetPokemonByName }),
  pokemonNamesPromise: Promise.resolve(['articuno', 'zapdos', 'moltres', 'tapu-bulu']),
}));

// Getter-based mock so individual tests can flip rejectStats/rejectShiny
// without needing vi.doMock or module resets.
let rejectStats = false;
let rejectShiny = false;
let rejectWeatherBoosts = false;

const MOCK_STATS = [
  { pokemon_id: 144, pokemon_name: 'Articuno', form: 'Normal', base_attack: 192, base_defense: 249, base_stamina: 180 },
  { pokemon_id: 144, pokemon_name: 'Articuno', form: 'Galarian', base_attack: 198, base_defense: 189, base_stamina: 190 },
];
const MOCK_SHINY: Record<string, { id: number; name: string; found_raid: boolean }> = {
  '144': { id: 144, name: 'Articuno', found_raid: true },
};

const MOCK_WEATHER_BOOSTS: Record<string, string[]> = {
  'Clear': ['Grass', 'Ground', 'Fire'],
  'Fog': ['Dark', 'Ghost'],
  'Overcast': ['Fairy', 'Fighting', 'Poison'],
  'Partly Cloudy': ['Normal', 'Rock'],
  'Rainy': ['Water', 'Electric', 'Bug'],
  'Snow': ['Ice', 'Steel'],
  'Windy': ['Dragon', 'Flying', 'Psychic'],
};

vi.mock('../../util/pogoapi', () => ({
  get pokemonStatsPromise() {
    return rejectStats ? Promise.reject(new Error('network')) : Promise.resolve(MOCK_STATS);
  },
  get shinyPokemonPromise() {
    return rejectShiny ? Promise.reject(new Error('network')) : Promise.resolve(MOCK_SHINY);
  },
  get weatherBoostsPromise() {
    return rejectWeatherBoosts ? Promise.reject(new Error('network')) : Promise.resolve(MOCK_WEATHER_BOOSTS);
  },
  calcRegularHundo: (a: number, d: number, s: number) =>
    Math.floor(((a + 15) * Math.sqrt(d + 15) * Math.sqrt(s + 15) * 0.5974 * 0.5974) / 10),
  calcWeatherHundo: (a: number, d: number, s: number) =>
    Math.floor(((a + 15) * Math.sqrt(d + 15) * Math.sqrt(s + 15) * 0.667934 * 0.667934) / 10),
  findPokemonStats: (
    stats: { pokemon_id: number; form: string; base_attack: number; base_defense: number; base_stamina: number }[],
    dexId: number,
    searchKey: string,
  ) => {
    const form = searchKey.includes('-galar') ? 'Galarian' : 'Normal';
    return (
      stats.find((s) => s.pokemon_id === dexId && s.form === form) ??
      stats.find((s) => s.pokemon_id === dexId && s.form === 'Normal')
    );
  },
  deriveWeatherBoosts: (types: string[], boosts: Record<string, string[]>) => {
    const typeToWeather: Record<string, string> = {
      'fire': 'clear', 'grass': 'clear', 'ground': 'clear',
      'water': 'rain', 'electric': 'rain', 'bug': 'rain',
      'dragon': 'windy', 'flying': 'windy', 'psychic': 'windy',
      'ice': 'snow', 'steel': 'snow',
      'dark': 'fog', 'ghost': 'fog',
      'fairy': 'cloudy', 'fighting': 'cloudy', 'poison': 'cloudy',
      'normal': 'partly cloudy', 'rock': 'partly cloudy',
    };
    const result = new Set<string>();
    for (const type of types) {
      const w = typeToWeather[type.toLowerCase()];
      if (w) result.add(w);
    }
    return [...result];
  },
}));

const ARTICUNO_RESULT = [{
  id: 144,
  name: 'articuno',
  sprites: { front_default: 'https://example.com/144.png' },
  species: { url: 'https://pokeapi.co/api/v2/pokemon-species/144/' },
  types: [{ slot: 1, type: { name: 'ice', url: '' } }, { slot: 2, type: { name: 'flying', url: '' } }],
}];

const TAPU_BULU_RESULT = [{
  id: 788,
  name: 'tapu-bulu',
  sprites: { front_default: 'https://example.com/788.png' },
  species: { url: 'https://pokeapi.co/api/v2/pokemon-species/788/' },
  types: [{ slot: 1, type: { name: 'grass', url: '' } }, { slot: 2, type: { name: 'fairy', url: '' } }],
}];

describe('PokemonRow', () => {
  const onChange = vi.fn();
  const onRemove = vi.fn();
  const defaultValue = emptyPokemonDraft();

  beforeEach(() => {
    onChange.mockClear();
    onRemove.mockClear();
    mockGetPokemonByName.mockClear();
    rejectStats = false;
    rejectShiny = false;
    rejectWeatherBoosts = false;
  });

  it('renders search input, all fields, and remove button', () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    expect(screen.getByPlaceholderText('Search Pokémon…')).toBeInTheDocument();
    expect(screen.getByLabelText('ID')).toBeInTheDocument();
    expect(screen.getByLabelText('Regular CP')).toBeInTheDocument();
    expect(screen.getByLabelText('Weather CP')).toBeInTheDocument();
    expect(screen.getByLabelText('Shiny')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
  });

  it('calls onChange with updated id on manual input', () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    fireEvent.input(screen.getByLabelText('ID'), { target: { value: '144' } });
    expect(onChange).toHaveBeenCalledWith(0, { ...defaultValue, id: '144' });
  });

  it('calls onRemove with the correct index', () => {
    render(<PokemonRow index={2} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onRemove).toHaveBeenCalledWith(2);
  });

  it('toggles a weather option on click', () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    fireEvent.click(screen.getByLabelText(Weather.CLEAR, { exact: false }));
    expect(onChange).toHaveBeenCalledWith(0, { ...defaultValue, weather: [Weather.CLEAR] });
  });

  it('removes a weather option when already selected', () => {
    const withWeather = { ...defaultValue, weather: [Weather.CLEAR] };
    render(<PokemonRow index={0} value={withWeather} onChange={onChange} onRemove={onRemove} />);
    fireEvent.click(screen.getByLabelText(Weather.CLEAR, { exact: false }));
    expect(onChange).toHaveBeenCalledWith(0, { ...withWeather, weather: [] });
  });

  it('prefixes weather checkbox labels with an emoji icon', async () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    const label = await screen.findByLabelText('clear', { exact: false });
    expect(label.closest('label')?.textContent).toMatch(/☀️/);
  });

  it('toggles shadow when Shadow checkbox is clicked', () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    fireEvent.click(screen.getByLabelText('Shadow'));
    expect(onChange).toHaveBeenCalledWith(0, { ...defaultValue, shadow: true });
  });

  it('toggles primal when Primal checkbox is clicked', () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    fireEvent.click(screen.getByLabelText('Primal'));
    expect(onChange).toHaveBeenCalledWith(0, { ...defaultValue, primal: true });
  });

  it('toggles origin when Origin checkbox is clicked', () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    fireEvent.click(screen.getByLabelText('Origin'));
    expect(onChange).toHaveBeenCalledWith(0, { ...defaultValue, origin: true });
  });

  it('shows error text when errors prop is set', () => {
    render(<PokemonRow index={0} value={defaultValue} errors={{ id: 'Required' }} onChange={onChange} onRemove={onRemove} />);
    expect(screen.getByText('Required')).toBeInTheDocument();
  });

  it('fills id, name, and sprite after a successful search', async () => {
    mockGetPokemonByName.mockResolvedValueOnce(ARTICUNO_RESULT);
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    fireEvent.input(screen.getByPlaceholderText('Search Pokémon…'), { target: { value: 'articuno' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(0, expect.objectContaining({
        id: '144',
        name: 'articuno',
        spriteUrl: 'https://example.com/144.png',
        searchKey: '',
      }))
    );
  });

  it('shows an error alert when the pokemon is not found', async () => {
    mockGetPokemonByName.mockRejectedValueOnce(new Error('not found'));
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    fireEvent.input(screen.getByPlaceholderText('Search Pokémon…'), { target: { value: 'fakemon' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Pokémon not found')
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it('disables the Search button while a search is in flight', async () => {
    let resolve!: (v: typeof ARTICUNO_RESULT) => void;
    mockGetPokemonByName.mockReturnValueOnce(new Promise((res) => { resolve = res; }));
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    fireEvent.input(screen.getByPlaceholderText('Search Pokémon…'), { target: { value: 'articuno' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => expect(screen.getByRole('button', { name: '…' })).toBeDisabled());
    resolve(ARTICUNO_RESULT);
  });

  it('shows suggestions matching the typed query', async () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    const input = screen.getByPlaceholderText('Search Pokémon…');
    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: 'ar' } });

    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());
    expect(screen.getByRole('option', { name: 'articuno' })).toBeInTheDocument();
  });

  it('does not show suggestions for fewer than 2 characters', async () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    const input = screen.getByPlaceholderText('Search Pokémon…');
    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: 'a' } });

    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('clicking a suggestion searches for that pokemon', async () => {
    mockGetPokemonByName.mockResolvedValueOnce(ARTICUNO_RESULT);
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    const input = screen.getByPlaceholderText('Search Pokémon…');
    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: 'ar' } });

    await waitFor(() => expect(screen.getByRole('option', { name: 'articuno' })).toBeInTheDocument());
    fireEvent.mouseDown(screen.getByRole('option', { name: 'articuno' }));

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(0, expect.objectContaining({ name: 'articuno' }))
    );
  });

  it('normalizes spaces to hyphens before calling the API', async () => {
    mockGetPokemonByName.mockResolvedValueOnce(TAPU_BULU_RESULT);
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    fireEvent.input(screen.getByPlaceholderText('Search Pokémon…'), { target: { value: 'tapu bulu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => expect(mockGetPokemonByName).toHaveBeenCalledWith(['tapu-bulu']));
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(0, expect.objectContaining({ name: 'tapu-bulu' }))
    );
  });

  it('shows suggestions for space-separated query matching hyphenated names', async () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    const input = screen.getByPlaceholderText('Search Pokémon…');
    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: 'tapu b' } });

    await waitFor(() => expect(screen.getByRole('option', { name: 'tapu-bulu' })).toBeInTheDocument());
  });

  it('auto-fetches sprite and name when mounted with an id but no name', async () => {
    mockGetPokemonByName.mockResolvedValueOnce(ARTICUNO_RESULT);
    const prePopulated = { ...defaultValue, id: '144' };
    render(<PokemonRow index={0} value={prePopulated} onChange={onChange} onRemove={onRemove} />);

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(0, expect.objectContaining({
        name: 'articuno',
        spriteUrl: 'https://example.com/144.png',
      }))
    );
  });

  it('ArrowDown highlights the first suggestion', async () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    const input = screen.getByPlaceholderText('Search Pokémon…');
    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: 'ar' } });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: 'articuno' })).toHaveAttribute('aria-selected', 'true');
  });

  it('ArrowDown twice highlights the second suggestion', async () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    const input = screen.getByPlaceholderText('Search Pokémon…');
    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: 'ar' } });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());

    // only one match for 'ar' in the mock list (articuno), so second ArrowDown should stay at index 0
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: 'articuno' })).toHaveAttribute('aria-selected', 'true');
  });

  it('ArrowUp from the first suggestion removes the highlight', async () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    const input = screen.getByPlaceholderText('Search Pokémon…');
    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: 'ar' } });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(screen.getByRole('option', { name: 'articuno' })).toHaveAttribute('aria-selected', 'false');
  });

  it('Enter on a highlighted suggestion searches for that pokemon', async () => {
    mockGetPokemonByName.mockResolvedValueOnce(ARTICUNO_RESULT);
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    const input = screen.getByPlaceholderText('Search Pokémon…');
    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: 'ar' } });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(mockGetPokemonByName).toHaveBeenCalledWith(['articuno']));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(0, expect.objectContaining({ name: 'articuno' })));
  });

  it('Escape closes the suggestion list', async () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    const input = screen.getByPlaceholderText('Search Pokémon…');
    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: 'ar' } });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('sets searchKey when species id differs from pokemon id (regional forms)', async () => {
    mockGetPokemonByName.mockResolvedValueOnce([{
      id: 10192, // form id
      name: 'articuno-galar',
      sprites: { front_default: 'https://example.com/10192.png' },
      species: { url: 'https://pokeapi.co/api/v2/pokemon-species/144/' }, // species id = 144
      types: [{ slot: 1, type: { name: 'psychic', url: '' } }, { slot: 2, type: { name: 'flying', url: '' } }],
    }]);
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    fireEvent.input(screen.getByPlaceholderText('Search Pokémon…'), { target: { value: 'articuno-galar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(0, expect.objectContaining({
        id: '144',
        searchKey: 'articuno-galar',
      }))
    );
  });

  it('auto-fills regularHundo and weatherHundo after a successful search', async () => {
    mockGetPokemonByName.mockResolvedValueOnce(ARTICUNO_RESULT);
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    fireEvent.input(screen.getByPlaceholderText('Search Pokémon…'), { target: { value: 'articuno' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    // Articuno GO stats: 192 atk, 249 def, 180 stamina
    const expectedRegular = Math.floor(((192 + 15) * Math.sqrt(249 + 15) * Math.sqrt(180 + 15) * 0.5974 * 0.5974) / 10);
    const expectedWeather = Math.floor(((192 + 15) * Math.sqrt(249 + 15) * Math.sqrt(180 + 15) * 0.667934 * 0.667934) / 10);

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(0, expect.objectContaining({
        regularHundo: String(expectedRegular),
        weatherHundo: String(expectedWeather),
      }))
    );
  });

  it('sets canBeShiny true when found_raid is true', async () => {
    mockGetPokemonByName.mockResolvedValueOnce(ARTICUNO_RESULT);
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    fireEvent.input(screen.getByPlaceholderText('Search Pokémon…'), { target: { value: 'articuno' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(0, expect.objectContaining({ canBeShiny: true }))
    );
  });

  it('sets canBeShiny false when the species is not in the shiny dataset', async () => {
    // Zapdos (145) is in MOCK_STATS but NOT in MOCK_SHINY, so shinyResult.value['145'] is
    // undefined → found_raid ?? false → false
    const ZAPDOS_RESULT = [{
      id: 145,
      name: 'zapdos',
      sprites: { front_default: 'https://example.com/145.png' },
      species: { url: 'https://pokeapi.co/api/v2/pokemon-species/145/' },
      types: [{ slot: 1, type: { name: 'electric', url: '' } }, { slot: 2, type: { name: 'flying', url: '' } }],
    }];
    mockGetPokemonByName.mockResolvedValueOnce(ZAPDOS_RESULT);
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    fireEvent.input(screen.getByPlaceholderText('Search Pokémon…'), { target: { value: 'zapdos' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(0, expect.objectContaining({ canBeShiny: false }))
    );
  });

  it('calls onAutoFillError when pokemonStatsPromise rejects', async () => {
    rejectStats = true;
    const onAutoFillError = vi.fn();
    mockGetPokemonByName.mockResolvedValueOnce(ARTICUNO_RESULT);
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} onAutoFillError={onAutoFillError} />);

    fireEvent.input(screen.getByPlaceholderText('Search Pokémon…'), { target: { value: 'articuno' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => expect(onAutoFillError).toHaveBeenCalledTimes(1));
    // sprite/name/ID still populate despite the error
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(0, expect.objectContaining({ name: 'articuno', id: '144' }))
    );
  });

  it('still populates id/name/sprite when both pogoapi promises reject', async () => {
    rejectStats = true;
    rejectShiny = true;
    mockGetPokemonByName.mockResolvedValueOnce(ARTICUNO_RESULT);
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} onAutoFillError={vi.fn()} />);

    fireEvent.input(screen.getByPlaceholderText('Search Pokémon…'), { target: { value: 'articuno' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(0, expect.objectContaining({
        id: '144',
        name: 'articuno',
        spriteUrl: 'https://example.com/144.png',
      }))
    );
  });

  it('auto-fills weather boosts after a successful search', async () => {
    mockGetPokemonByName.mockResolvedValueOnce(ARTICUNO_RESULT);
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);

    fireEvent.input(screen.getByPlaceholderText('Search Pokémon…'), { target: { value: 'articuno' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    // Articuno is Ice/Flying → Snow + Windy
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(0, expect.objectContaining({
        weather: expect.arrayContaining(['snow', 'windy']),
      }))
    );
  });
});
