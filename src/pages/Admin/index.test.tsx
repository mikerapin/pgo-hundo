import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { downloadJson } from '../../util/download';
import { Admin } from './index';

const mockGetEvents = vi.hoisted(() => vi.fn());
const mockAdminGetPokemonByName = vi.hoisted(() => vi.fn().mockResolvedValue([]));

vi.mock('../../util/pokedex', () => ({
  pokedexPromise: Promise.resolve({ getPokemonByName: mockAdminGetPokemonByName }),
  pokemonNamesPromise: Promise.resolve([]),
}));

let adminRejectStats = false;
let adminRejectShiny = false;

vi.mock('../../util/pogoapi', () => ({
  get pokemonStatsPromise() {
    return adminRejectStats ? Promise.reject(new Error('network')) : Promise.resolve([]);
  },
  get shinyPokemonPromise() {
    return adminRejectShiny ? Promise.reject(new Error('network')) : Promise.resolve({});
  },
  get weatherBoostsPromise() {
    return Promise.resolve({});
  },
  calcRegularHundo: vi.fn(() => 0),
  calcWeatherHundo: vi.fn(() => 0),
  findPokemonStats: vi.fn(() => undefined),
  deriveWeatherBoosts: vi.fn(() => []),
}));

vi.mock('../../util/download', () => ({ downloadJson: vi.fn() }));

vi.mock('../../hooks/getEvents', () => ({ getEvents: mockGetEvents }));

const ADMIN_ARTICUNO_RESULT = [{
  id: 144,
  name: 'articuno',
  sprites: { front_default: 'https://example.com/144.png' },
  species: { url: 'https://pokeapi.co/api/v2/pokemon-species/144/' },
  types: [{ slot: 1, type: { name: 'ice', url: '' } }, { slot: 2, type: { name: 'flying', url: '' } }],
}];

const DEFAULT_EVENTS = {
  lastUpdate: '2026-01-01',
  events: [
    {
      name: 'Test Raid',
      startDate: '2026-01-01 10:00:00',
      endDate: '2026-01-07 22:00:00',
      raidEvent: true,
      dmaxEvent: false,
      gmaxEvent: false,
      pokemon: [
        { id: 144, regularHundo: 1743, weatherHundo: 2179, canBeShiny: true, weather: [] },
        { id: 145, regularHundo: 1902, weatherHundo: 2378, canBeShiny: true, weather: [] },
      ],
    },
    {
      name: 'Dmax Event',
      startDate: '2026-02-01 10:00:00',
      endDate: '2026-02-07 22:00:00',
      raidEvent: false,
      dmaxEvent: true,
      gmaxEvent: false,
      pokemon: [
        { id: 1, regularHundo: 1000, weatherHundo: 1250, canBeShiny: false, weather: [] },
      ],
    },
  ],
};

describe('Admin', () => {
  beforeEach(() => mockGetEvents.mockReturnValue(DEFAULT_EVENTS));

  beforeEach(() => {
    mockAdminGetPokemonByName.mockResolvedValue([]);
    adminRejectStats = false;
    adminRejectShiny = false;
  });

  it('renders the page heading', () => {
    render(<Admin />);
    expect(screen.getByRole('heading', { name: 'Event Admin' })).toBeInTheDocument();
  });

  it('shows event count in meta line', () => {
    render(<Admin />);
    expect(screen.getByText(/2 events/)).toBeInTheDocument();
  });

  it('renders table column headers', () => {
    render(<Admin />);
    for (const header of ['Name', 'Start', 'End', 'Type', 'Pokémon']) {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
  });

  it('renders a row for each event', () => {
    render(<Admin />);
    expect(screen.getByText('Test Raid')).toBeInTheDocument();
    expect(screen.getByText('Dmax Event')).toBeInTheDocument();
  });

  it('shows correct type labels in the events table', () => {
    render(<Admin />);
    const table = screen.getByRole('table');
    expect(within(table).getByText('Raid')).toBeInTheDocument();
    expect(within(table).getByText('Dmax')).toBeInTheDocument();
  });

  it('shows pokemon count per event row', () => {
    render(<Admin />);
    const rows = screen.getAllByRole('row');
    // rows[0] = header, rows[1] = Test Raid (2 pokemon), rows[2] = Dmax Event (1 pokemon)
    expect(rows[1]).toHaveTextContent('2');
    expect(rows[2]).toHaveTextContent('1');
  });

  it('renders the event creation form', () => {
    render(<Admin />);
    expect(screen.getByRole('form', { name: 'New event' })).toBeInTheDocument();
  });

  it('renders the export button', () => {
    render(<Admin />);
    expect(screen.getByRole('button', { name: 'Export events.json ↓' })).toBeInTheDocument();
  });

  it('calls downloadJson with validated data when export is clicked', () => {
    render(<Admin />);
    fireEvent.click(screen.getByRole('button', { name: 'Export events.json ↓' }));
    expect(downloadJson).toHaveBeenCalledWith(
      expect.objectContaining({
        lastUpdate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        events: expect.arrayContaining([
          expect.objectContaining({ name: 'Test Raid' }),
        ]),
      }),
      'events.json'
    );
  });

  it('renders table column headers including Actions', () => {
    render(<Admin />);
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
  });

  it('clicking Delete shows inline confirmation', () => {
    render(<Admin />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0], { bubbles: false });
    expect(screen.getByText('Sure?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Yes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No' })).toBeInTheDocument();
  });

  it('confirming delete removes the event', () => {
    render(<Admin />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0], { bubbles: false });
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(screen.queryByText('Test Raid')).toBeNull();
    expect(screen.getByText(/1 event/)).toBeInTheDocument();
  });

  it('canceling delete keeps the event', () => {
    render(<Admin />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0], { bubbles: false });
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(screen.getByText('Test Raid')).toBeInTheDocument();
    expect(screen.queryByText('Sure?')).toBeNull();
  });

  it('clicking an event row populates the form with that event', () => {
    render(<Admin />);
    fireEvent.click(screen.getByText('Test Raid').closest('tr')!);
    expect(screen.getByLabelText('Name')).toHaveValue('Test Raid');
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeInTheDocument();
  });

  it('saving an edited event updates the row without adding a new one', () => {
    render(<Admin />);
    fireEvent.click(screen.getByText('Test Raid').closest('tr')!);
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Renamed Raid' } });
    fireEvent.submit(screen.getByRole('form', { name: 'New event' }));
    expect(screen.getByText('Renamed Raid')).toBeInTheDocument();
    expect(screen.queryByText('Test Raid')).toBeNull();
    expect(screen.getByText(/2 events/)).toBeInTheDocument();
  });

  it('canceling edit returns form to add mode', () => {
    render(<Admin />);
    fireEvent.click(screen.getByText('Test Raid').closest('tr')!);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Add Event' })).toBeInTheDocument();
  });

  it('adds a new event to the table when form is submitted', () => {
    render(<Admin />);

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'New Raid' } });
    fireEvent.input(screen.getByLabelText('Start'), { target: { value: '2026-03-01T10:00' } });
    fireEvent.input(screen.getByLabelText('End'), { target: { value: '2026-03-07T22:00' } });

    fireEvent.click(screen.getByRole('button', { name: '+ Add Pokémon' }));
    fireEvent.input(screen.getByLabelText('ID'), { target: { value: '144' } });
    fireEvent.input(screen.getByLabelText('Regular CP'), { target: { value: '1743' } });
    fireEvent.input(screen.getByLabelText('Weather CP'), { target: { value: '2179' } });

    fireEvent.submit(screen.getByRole('form', { name: 'New event' }));

    expect(screen.getByText('New Raid')).toBeInTheDocument();
    expect(screen.getByText(/3 events/)).toBeInTheDocument();
  });

  it('renders the import button', () => {
    render(<Admin />);
    expect(screen.getByRole('button', { name: 'Import events.json ↑' })).toBeInTheDocument();
  });

  it('shows a confirmation prompt before replacing events on import', async () => {
    const { container } = render(<Admin />);
    const importData = {
      lastUpdate: '2026-04-01',
      events: [{
        name: 'Imported Event',
        startDate: '2026-04-01 10:00:00',
        endDate: '2026-04-07 22:00:00',
        raidEvent: true,
        dmaxEvent: false,
        gmaxEvent: false,
        pokemon: [{ id: 1, regularHundo: 1000, weatherHundo: 1250, canBeShiny: false, weather: [] }],
      }],
    };
    const file = new File([JSON.stringify(importData)], 'events.json', { type: 'application/json' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file] });
    fireEvent.change(input);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Yes, replace' })).toBeInTheDocument());
    expect(screen.getByText('Test Raid')).toBeInTheDocument();
  });

  it('imports events after confirming', async () => {
    const { container } = render(<Admin />);
    const importData = {
      lastUpdate: '2026-04-01',
      events: [{
        name: 'Imported Event',
        startDate: '2026-04-01 10:00:00',
        endDate: '2026-04-07 22:00:00',
        raidEvent: true,
        dmaxEvent: false,
        gmaxEvent: false,
        pokemon: [{ id: 1, regularHundo: 1000, weatherHundo: 1250, canBeShiny: false, weather: [] }],
      }],
    };
    const file = new File([JSON.stringify(importData)], 'events.json', { type: 'application/json' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file] });
    fireEvent.change(input);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Yes, replace' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Yes, replace' }));

    expect(screen.getByText('Imported Event')).toBeInTheDocument();
    expect(screen.queryByText('Test Raid')).toBeNull();
    expect(screen.getByText(/1 event/)).toBeInTheDocument();
  });

  it('cancels import without replacing events', async () => {
    const { container } = render(<Admin />);
    const importData = {
      lastUpdate: '2026-04-01',
      events: [{
        name: 'Imported Event',
        startDate: '2026-04-01 10:00:00',
        endDate: '2026-04-07 22:00:00',
        raidEvent: true,
        dmaxEvent: false,
        gmaxEvent: false,
        pokemon: [{ id: 1, regularHundo: 1000, weatherHundo: 1250, canBeShiny: false, weather: [] }],
      }],
    };
    const file = new File([JSON.stringify(importData)], 'events.json', { type: 'application/json' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file] });
    fireEvent.change(input);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('Test Raid')).toBeInTheDocument();
    expect(screen.queryByText('Imported Event')).toBeNull();
  });

  it('shows an error for invalid JSON content', async () => {
    const { container } = render(<Admin />);
    const file = new File([JSON.stringify({ foo: 'bar' })], 'events.json', { type: 'application/json' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file] });
    fireEvent.change(input);

    await waitFor(() => expect(screen.getByText(/Invalid events\.json/)).toBeInTheDocument());
    expect(screen.getByText('Test Raid')).toBeInTheDocument();
  });

  it('shows an export error when events data fails schema validation', () => {
    mockGetEvents.mockReturnValueOnce({
      lastUpdate: '2026-01-01',
      events: [{ ...DEFAULT_EVENTS.events[0], pokemon: [{ id: 0, regularHundo: 1743, weatherHundo: 2179, canBeShiny: true, weather: [] }] }],
    });
    render(<Admin />);
    fireEvent.click(screen.getByRole('button', { name: 'Export events.json ↓' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Cannot export');
  });

  it('shows an error when the imported file contains malformed JSON', async () => {
    const { container } = render(<Admin />);
    const file = new File(['{ invalid json'], 'events.json', { type: 'application/json' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file] });
    fireEvent.change(input);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not read or parse'));
  });

  it('keeps the correct event in the form when a preceding event is deleted', () => {
    render(<Admin />);
    fireEvent.click(screen.getByText('Dmax Event').closest('tr')!);
    expect(screen.getByLabelText('Name')).toHaveValue('Dmax Event');

    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));

    expect(screen.getByLabelText('Name')).toHaveValue('Dmax Event');
    expect(screen.getByText(/1 event/)).toBeInTheDocument();
  });

  it('shows "—" as event type when no type flags are set', () => {
    mockGetEvents.mockReturnValueOnce({
      ...DEFAULT_EVENTS,
      events: [{ ...DEFAULT_EVENTS.events[0], raidEvent: false, dmaxEvent: false, gmaxEvent: false }],
    });
    render(<Admin />);
    expect(within(screen.getByRole('table')).getByText('—')).toBeInTheDocument();
  });

  it('shows combined type label for events with multiple flags', () => {
    mockGetEvents.mockReturnValueOnce({
      ...DEFAULT_EVENTS,
      events: [{ ...DEFAULT_EVENTS.events[0], raidEvent: true, dmaxEvent: true, gmaxEvent: false }],
    });
    render(<Admin />);
    expect(within(screen.getByRole('table')).getByText('Raid, Dmax')).toBeInTheDocument();
  });

  it('renders ↑ ↓ and ⧉ buttons in each event row', () => {
    render(<Admin />);
    expect(screen.getAllByTitle('Move up')).toHaveLength(2);
    expect(screen.getAllByTitle('Move down')).toHaveLength(2);
    expect(screen.getAllByTitle('Duplicate')).toHaveLength(2);
  });

  it('disables ↑ for the first row and ↓ for the last row', () => {
    render(<Admin />);
    const upButtons = screen.getAllByTitle('Move up');
    const downButtons = screen.getAllByTitle('Move down');
    expect(upButtons[0]).toBeDisabled();
    expect(upButtons[1]).not.toBeDisabled();
    expect(downButtons[0]).not.toBeDisabled();
    expect(downButtons[1]).toBeDisabled();
  });

  it('moves an event up when ↑ is clicked', () => {
    render(<Admin />);
    const rows = () => screen.getAllByRole('row');
    expect(rows()[1]).toHaveTextContent('Test Raid');
    fireEvent.click(screen.getAllByTitle('Move up')[1]);
    expect(rows()[1]).toHaveTextContent('Dmax Event');
    expect(rows()[2]).toHaveTextContent('Test Raid');
  });

  it('moves an event down when ↓ is clicked', () => {
    render(<Admin />);
    const rows = () => screen.getAllByRole('row');
    expect(rows()[1]).toHaveTextContent('Test Raid');
    fireEvent.click(screen.getAllByTitle('Move down')[0]);
    expect(rows()[1]).toHaveTextContent('Dmax Event');
    expect(rows()[2]).toHaveTextContent('Test Raid');
  });

  it('duplicates an event when ⧉ is clicked', () => {
    render(<Admin />);
    fireEvent.click(screen.getAllByTitle('Duplicate')[0]);
    expect(screen.getAllByText('Test Raid')).toHaveLength(2);
    expect(screen.getByText(/3 events/)).toBeInTheDocument();
  });

  it('deleting one duplicated event leaves the other copy intact', () => {
    render(<Admin />);
    fireEvent.click(screen.getAllByTitle('Duplicate')[0]);
    expect(screen.getAllByText('Test Raid')).toHaveLength(2);

    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));

    expect(screen.getAllByText('Test Raid')).toHaveLength(1);
    expect(screen.getByText(/2 events/)).toBeInTheDocument();
  });

  it('shows confirm dialog when switching events with unsaved changes', () => {
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    render(<Admin />);
    fireEvent.click(screen.getByText('Test Raid').closest('tr')!);
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Modified' } });
    fireEvent.click(screen.getByText('Dmax Event').closest('tr')!);
    expect(window.confirm).toHaveBeenCalled();
    expect(screen.getByLabelText('Name')).toHaveValue('Modified');
    vi.restoreAllMocks();
  });

  it('switches to the new event when confirm returns true', () => {
    vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
    render(<Admin />);
    fireEvent.click(screen.getByText('Test Raid').closest('tr')!);
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Modified' } });
    fireEvent.click(screen.getByText('Dmax Event').closest('tr')!);
    expect(screen.getByLabelText('Name')).toHaveValue('Dmax Event');
    vi.restoreAllMocks();
  });

  it('does not show a toast on initial render', () => {
    render(<Admin />);
    expect(screen.queryByText(/Couldn't load Pokémon data/)).toBeNull();
  });

  it('shows a toast when pogoapi fetch fails during a Pokémon search', async () => {
    adminRejectStats = true;
    mockAdminGetPokemonByName.mockResolvedValueOnce(ADMIN_ARTICUNO_RESULT);
    render(<Admin />);

    fireEvent.click(screen.getByRole('button', { name: '+ Add Pokémon' }));
    const searchInput = screen.getByPlaceholderText('Search Pokémon…');
    fireEvent.input(searchInput, { target: { value: 'articuno' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(await screen.findByText(/Couldn't load Pokémon data from pogoapi\.net/)).toBeInTheDocument();
  });

  it('dismisses the toast when the Dismiss button is clicked', async () => {
    adminRejectStats = true;
    mockAdminGetPokemonByName.mockResolvedValueOnce(ADMIN_ARTICUNO_RESULT);
    render(<Admin />);

    fireEvent.click(screen.getByRole('button', { name: '+ Add Pokémon' }));
    fireEvent.input(screen.getByPlaceholderText('Search Pokémon…'), { target: { value: 'articuno' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await screen.findByRole('button', { name: 'Dismiss' });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/Couldn't load Pokémon data/)).toBeNull();
  });
});
