import { render, screen } from '@testing-library/preact';
import { Admin } from './index';

describe('Admin', () => {
  it('renders the page heading', () => {
    render(<Admin />);
    expect(screen.getByRole('heading', { name: 'Event Admin' })).toBeInTheDocument();
  });

  it('renders the description', () => {
    render(<Admin />);
    expect(screen.getByText('Create and manage events.')).toBeInTheDocument();
  });
});
