import { render, screen } from '@testing-library/preact';
import { Admin } from './index';

vi.mock('../../hooks/getEvents', () => ({
  getEvents: () => ({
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
  }),
}));

describe('Admin', () => {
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

  it('shows correct type labels', () => {
    render(<Admin />);
    expect(screen.getByText('Raid')).toBeInTheDocument();
    expect(screen.getByText('Dmax')).toBeInTheDocument();
  });

  it('shows pokemon count per event row', () => {
    render(<Admin />);
    const rows = screen.getAllByRole('row');
    // rows[0] = header, rows[1] = Test Raid (2 pokemon), rows[2] = Dmax Event (1 pokemon)
    expect(rows[1]).toHaveTextContent('2');
    expect(rows[2]).toHaveTextContent('1');
  });
});
