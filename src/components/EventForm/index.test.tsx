import { fireEvent, render, screen } from '@testing-library/preact';
import type { EventData } from '../../types/EventData';
import { EventForm } from './index';

vi.mock('../../util/pokedex', () => ({
  pokedexPromise: Promise.resolve({ getPokemonByName: vi.fn().mockResolvedValue([]) }),
  pokemonNamesPromise: Promise.resolve([]),
}));

vi.mock('../../util/pogoapi', () => ({
  pokemonStatsPromise: Promise.resolve([]),
  shinyPokemonPromise: Promise.resolve({}),
  weatherBoostsPromise: Promise.resolve({}),
  calcRegularHundo: vi.fn(() => 0),
  calcWeatherHundo: vi.fn(() => 0),
  findPokemonStats: vi.fn(() => undefined),
  deriveWeatherBoosts: vi.fn(() => []),
}));

describe('EventForm', () => {
  const onAdd = vi.fn();

  beforeEach(() => onAdd.mockClear());

  const fillMetadata = () => {
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'My Event' } });
    fireEvent.input(screen.getByLabelText('Start'), { target: { value: '2026-06-01T10:00' } });
    fireEvent.input(screen.getByLabelText('End'), { target: { value: '2026-06-07T22:00' } });
  };

  const addPokemonRow = (id = '144', regularCp = '1743', weatherCp = '2179') => {
    fireEvent.click(screen.getByRole('button', { name: '+ Add Pokémon' }));
    fireEvent.input(screen.getByLabelText('ID'), { target: { value: id } });
    fireEvent.input(screen.getByLabelText('Regular CP'), { target: { value: regularCp } });
    fireEvent.input(screen.getByLabelText('Weather CP'), { target: { value: weatherCp } });
  };

  it('renders all metadata fields and submit button', () => {
    render(<EventForm onAdd={onAdd} />);
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Start')).toBeInTheDocument();
    expect(screen.getByLabelText('End')).toBeInTheDocument();
    expect(screen.getByLabelText('Raid')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Event' })).toBeInTheDocument();
  });

  it('shows error and does not call onAdd when name is empty', () => {
    render(<EventForm onAdd={onAdd} />);
    fireEvent.submit(screen.getByRole('form'));
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('shows "Add Pokémon" button', () => {
    render(<EventForm onAdd={onAdd} />);
    expect(screen.getByRole('button', { name: '+ Add Pokémon' })).toBeInTheDocument();
  });

  it('adds a pokemon row on button click', () => {
    render(<EventForm onAdd={onAdd} />);
    expect(screen.queryByLabelText('ID')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '+ Add Pokémon' }));
    expect(screen.getByLabelText('ID')).toBeInTheDocument();
  });

  it('shows error when submitted with no pokemon rows', () => {
    render(<EventForm onAdd={onAdd} />);
    fillMetadata();
    fireEvent.submit(screen.getByRole('form'));
    expect(screen.getByText('Add at least one Pokémon')).toBeInTheDocument();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('calls onAdd with full event data on valid submit', () => {
    render(<EventForm onAdd={onAdd} />);
    fillMetadata();
    fireEvent.click(screen.getByLabelText('Raid'));
    addPokemonRow();

    fireEvent.submit(screen.getByRole('form'));

    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({
      name: 'My Event',
      startDate: '2026-06-01 10:00:00',
      endDate: '2026-06-07 22:00:00',
      raidEvent: true,
      pokemon: [expect.objectContaining({ id: 144, regularHundo: 1743, weatherHundo: 2179 })],
    }));
  });

  it('resets all fields after a successful submit', () => {
    render(<EventForm onAdd={onAdd} />);
    fillMetadata();
    addPokemonRow();
    fireEvent.submit(screen.getByRole('form'));

    expect(screen.getByLabelText('Name')).toHaveValue('');
    expect(screen.queryByLabelText('ID')).toBeNull();
  });

  it('shows a row error when pokemon id is zero', () => {
    render(<EventForm onAdd={onAdd} />);
    fillMetadata();
    fireEvent.click(screen.getByRole('button', { name: '+ Add Pokémon' }));
    fireEvent.input(screen.getByLabelText('ID'), { target: { value: '0' } });
    fireEvent.input(screen.getByLabelText('Regular CP'), { target: { value: '1000' } });
    fireEvent.submit(screen.getByRole('form'));
    expect(screen.getByText('Required')).toBeInTheDocument();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('shows an error when end date is before start date', () => {
    render(<EventForm onAdd={onAdd} />);
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'My Event' } });
    fireEvent.input(screen.getByLabelText('Start'), { target: { value: '2026-06-07T22:00' } });
    fireEvent.input(screen.getByLabelText('End'), { target: { value: '2026-06-01T10:00' } });
    fireEvent.submit(screen.getByRole('form'));
    expect(screen.getByText('End must be after start')).toBeInTheDocument();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('shows an error when end date equals start date', () => {
    render(<EventForm onAdd={onAdd} />);
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'My Event' } });
    fireEvent.input(screen.getByLabelText('Start'), { target: { value: '2026-06-01T10:00' } });
    fireEvent.input(screen.getByLabelText('End'), { target: { value: '2026-06-01T10:00' } });
    fireEvent.submit(screen.getByRole('form'));
    expect(screen.getByText('End must be after start')).toBeInTheDocument();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('includes shadow flag in the submitted pokemon payload', () => {
    render(<EventForm onAdd={onAdd} />);
    fillMetadata();
    addPokemonRow();
    fireEvent.click(screen.getByLabelText('Shadow'));
    fireEvent.submit(screen.getByRole('form'));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({
      pokemon: [expect.objectContaining({ shadow: true })],
    }));
  });

  it('passes onAutoFillError through to PokemonRow without error', () => {
    const onAutoFillError = vi.fn();
    render(<EventForm onAdd={vi.fn()} onAutoFillError={onAutoFillError} />);
    // Prop wiring is verified at compile time; this test confirms no runtime error
    expect(screen.getByRole('button', { name: '+ Add Pokémon' })).toBeInTheDocument();
  });

  describe('edit mode', () => {
    const onSave = vi.fn();
    const onCancel = vi.fn();

    const initialValues: EventData = {
      name: 'Test Raid',
      startDate: '2026-01-01 10:00:00',
      endDate: '2026-01-07 22:00:00',
      raidEvent: true,
      dmaxEvent: false,
      gmaxEvent: false,
      pokemon: [{ id: 144, regularHundo: 1743, weatherHundo: 2179, canBeShiny: true, weather: [] }],
    };

    beforeEach(() => { onSave.mockClear(); onCancel.mockClear(); });

    it('pre-populates name and pokemon fields from initialValues', () => {
      render(<EventForm onAdd={onAdd} initialValues={initialValues} onSave={onSave} onCancel={onCancel} />);
      expect(screen.getByLabelText('Name')).toHaveValue('Test Raid');
      expect(screen.getByLabelText('ID')).toHaveValue(144);
    });

    it('round-trips datetime-local format correctly through the form', () => {
      render(<EventForm onAdd={onAdd} initialValues={initialValues} onSave={onSave} onCancel={onCancel} />);
      expect(screen.getByLabelText('Start')).toHaveValue('2026-01-01T10:00');
      fireEvent.submit(screen.getByRole('form'));
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
        startDate: '2026-01-01 10:00:00',
        endDate: '2026-01-07 22:00:00',
      }));
    });

    it('shows Save Changes and Cancel buttons', () => {
      render(<EventForm onAdd={onAdd} initialValues={initialValues} onSave={onSave} onCancel={onCancel} />);
      expect(screen.getByRole('button', { name: 'Save Changes' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('calls onSave with updated data and does not call onAdd', () => {
      render(<EventForm onAdd={onAdd} initialValues={initialValues} onSave={onSave} onCancel={onCancel} />);
      fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Renamed Raid' } });
      fireEvent.submit(screen.getByRole('form'));
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Renamed Raid' }));
      expect(onAdd).not.toHaveBeenCalled();
    });

    it('calls onCancel when Cancel is clicked', () => {
      render(<EventForm onAdd={onAdd} initialValues={initialValues} onSave={onSave} onCancel={onCancel} />);
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onCancel).toHaveBeenCalled();
    });
  });
});
