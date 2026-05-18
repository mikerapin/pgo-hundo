import { fireEvent, render, screen } from '@testing-library/preact';
import { AdminAuth } from './index';

const SECRET = <div>Secret Content</div>;

describe('AdminAuth', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.stubEnv('VITE_ADMIN_PASSWORD', 'testpassword');
  });

  afterEach(() => vi.unstubAllEnvs());

  it('shows a login form and hides children when not authenticated', () => {
    render(<AdminAuth>{SECRET}</AdminAuth>);
    expect(screen.getByRole('form', { name: 'Admin login' })).toBeInTheDocument();
    expect(screen.queryByText('Secret Content')).toBeNull();
  });

  it('shows children after correct password is submitted', () => {
    render(<AdminAuth>{SECRET}</AdminAuth>);
    fireEvent.input(screen.getByLabelText('Password'), { target: { value: 'testpassword' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Admin login' }));
    expect(screen.getByText('Secret Content')).toBeInTheDocument();
  });

  it('shows an error and hides children on wrong password', () => {
    render(<AdminAuth>{SECRET}</AdminAuth>);
    fireEvent.input(screen.getByLabelText('Password'), { target: { value: 'wrong' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Admin login' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Secret Content')).toBeNull();
  });

  it('retains the typed value in the password field after a failed attempt', () => {
    render(<AdminAuth>{SECRET}</AdminAuth>);
    fireEvent.input(screen.getByLabelText('Password'), { target: { value: 'wrong' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Admin login' }));
    expect(screen.getByLabelText('Password')).toHaveValue('wrong');
  });

  it('shows children immediately when sessionStorage has auth flag', () => {
    sessionStorage.setItem('admin_auth', 'true');
    render(<AdminAuth>{SECRET}</AdminAuth>);
    expect(screen.getByText('Secret Content')).toBeInTheDocument();
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('persists auth to sessionStorage after correct password', () => {
    render(<AdminAuth>{SECRET}</AdminAuth>);
    fireEvent.input(screen.getByLabelText('Password'), { target: { value: 'testpassword' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Admin login' }));
    expect(sessionStorage.getItem('admin_auth')).toBe('true');
  });

  it('shows a configuration message instead of login form when env var is not set', () => {
    vi.stubEnv('VITE_ADMIN_PASSWORD', '');
    render(<AdminAuth>{SECRET}</AdminAuth>);
    expect(screen.getByText(/is not configured/)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Admin login' })).toBeNull();
    expect(screen.queryByText('Secret Content')).toBeNull();
  });
});
