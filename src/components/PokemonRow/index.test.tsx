import { fireEvent, render, screen } from '@testing-library/preact';
import { Weather } from '../../const/weather';
import { PokemonRow, emptyPokemonDraft } from './index';

describe('PokemonRow', () => {
  const onChange = vi.fn();
  const onRemove = vi.fn();
  const defaultValue = emptyPokemonDraft();

  beforeEach(() => {
    onChange.mockClear();
    onRemove.mockClear();
  });

  it('renders all fields and remove button', () => {
    render(<PokemonRow index={0} value={defaultValue} onChange={onChange} onRemove={onRemove} />);
    expect(screen.getByLabelText('ID')).toBeInTheDocument();
    expect(screen.getByLabelText('Regular CP')).toBeInTheDocument();
    expect(screen.getByLabelText('Weather CP')).toBeInTheDocument();
    expect(screen.getByLabelText('Shiny')).toBeInTheDocument();
    expect(screen.getByLabelText('Shadow')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
  });

  it('calls onChange with updated id', () => {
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
    fireEvent.click(screen.getByLabelText(Weather.CLEAR));
    expect(onChange).toHaveBeenCalledWith(0, { ...defaultValue, weather: [Weather.CLEAR] });
  });

  it('removes a weather option when already selected', () => {
    const withWeather = { ...defaultValue, weather: [Weather.CLEAR] };
    render(<PokemonRow index={0} value={withWeather} onChange={onChange} onRemove={onRemove} />);
    fireEvent.click(screen.getByLabelText(Weather.CLEAR));
    expect(onChange).toHaveBeenCalledWith(0, { ...withWeather, weather: [] });
  });

  it('shows error text when errors prop is set', () => {
    render(<PokemonRow index={0} value={defaultValue} errors={{ id: 'Required' }} onChange={onChange} onRemove={onRemove} />);
    expect(screen.getByText('Required')).toBeInTheDocument();
  });
});
