import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { Weather } from '../../const/weather';
import { PokemonRow, emptyPokemonDraft } from './index';

const mockGetPokemonByName = vi.hoisted(() => vi.fn());

vi.mock('../../util/pokedex', () => ({
  pokedexPromise: Promise.resolve({ getPokemonByName: mockGetPokemonByName }),
  pokemonNamesPromise: Promise.resolve(['articuno', 'zapdos', 'moltres', 'tapu-bulu']),
}));

const ARTICUNO_RESULT = [{
  id: 144,
  name: 'articuno',
  sprites: { front_default: 'https://example.com/144.png' },
  species: { url: 'https://pokeapi.co/api/v2/pokemon-species/144/' },
}];

const TAPU_BULU_RESULT = [{
  id: 788,
  name: 'tapu-bulu',
  sprites: { front_default: 'https://example.com/788.png' },
  species: { url: 'https://pokeapi.co/api/v2/pokemon-species/788/' },
}];

describe('PokemonRow', () => {
  const onChange = vi.fn();
  const onRemove = vi.fn();
  const defaultValue = emptyPokemonDraft();

  beforeEach(() => {
    onChange.mockClear();
    onRemove.mockClear();
    mockGetPokemonByName.mockClear();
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
});
