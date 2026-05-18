import { fireEvent, render, screen } from '@testing-library/preact';
import { EventForm } from './index';

describe('EventForm', () => {
  const onAdd = vi.fn();

  beforeEach(() => onAdd.mockClear());

  it('renders all form fields and submit button', () => {
    render(<EventForm onAdd={onAdd} />);
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Start')).toBeInTheDocument();
    expect(screen.getByLabelText('End')).toBeInTheDocument();
    expect(screen.getByLabelText('Raid')).toBeInTheDocument();
    expect(screen.getByLabelText('Dmax')).toBeInTheDocument();
    expect(screen.getByLabelText('Gmax')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Event' })).toBeInTheDocument();
  });

  it('shows an error and does not call onAdd when name is empty', () => {
    render(<EventForm onAdd={onAdd} />);
    fireEvent.submit(screen.getByRole('form'));
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('calls onAdd with correct data on valid submit', () => {
    render(<EventForm onAdd={onAdd} />);

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'My Event' } });
    fireEvent.input(screen.getByLabelText('Start'), { target: { value: '2026-06-01T10:00' } });
    fireEvent.input(screen.getByLabelText('End'), { target: { value: '2026-06-07T22:00' } });
    fireEvent.click(screen.getByLabelText('Raid'));

    fireEvent.submit(screen.getByRole('form'));

    expect(onAdd).toHaveBeenCalledWith({
      name: 'My Event',
      startDate: '2026-06-01 10:00:00',
      endDate: '2026-06-07 22:00:00',
      raidEvent: true,
      dmaxEvent: false,
      gmaxEvent: false,
      pokemon: [],
    });
  });

  it('resets all fields after a successful submit', () => {
    render(<EventForm onAdd={onAdd} />);

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'My Event' } });
    fireEvent.input(screen.getByLabelText('Start'), { target: { value: '2026-06-01T10:00' } });
    fireEvent.input(screen.getByLabelText('End'), { target: { value: '2026-06-07T22:00' } });
    fireEvent.click(screen.getByLabelText('Raid'));

    fireEvent.submit(screen.getByRole('form'));

    expect(screen.getByLabelText('Name')).toHaveValue('');
    expect(screen.getByLabelText('Raid')).not.toBeChecked();
  });
});
