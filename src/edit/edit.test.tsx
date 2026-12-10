import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { route } from '../route';
import board from './test-board.json';
import { EditApp } from './EditApp';
import { GitHubError, type Session } from './github';
import { TOKEN_KEY, rememberToken } from './token';

const TOKEN = 'github_pat_SECRET123';
const NOW = new Date(2026, 11, 10, 12, 0);
const OVERRIDES_URL = 'https://github.com/mikerapin/pgo-hundo/blob/main/data/overrides.json';

type Files = Record<string, string | Error>;
function fake(files: Files = {}, verify: () => Promise<void> = async () => {}) {
  const s = {
    verify: vi.fn(verify),
    read: vi.fn(async (path: string) => {
      const f = { 'data/overrides.json': '[]', 'data/problems.json': '[]', ...files }[path];
      if (typeof f !== 'string') throw f;
      return { text: f, sha: 'sha1' };
    }),
    writeOverrides: vi.fn(),
    close: vi.fn(),
  };
  return s satisfies Session;
}

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => board });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const mount = (s: ReturnType<typeof fake>) => {
  const make = vi.fn(() => s);
  render(<EditApp session={make} now={() => NOW} />);
  return make;
};
const unlock = (token = TOKEN) => {
  fireEvent.input(screen.getByLabelText('GitHub token'), { target: { value: token } });
  fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
};
// The board's own Add button: it renders only once the board does.
const ready = () => screen.findByRole('button', { name: '+ Add a boss' });
const boardShown = () => screen.queryByRole('button', { name: '+ Add a boss' });

describe('route', () => {
  it('sends /edit and /edit/ to the edit page', () => {
    expect(route('/edit')).toBe('edit');
    expect(route('/edit/')).toBe('edit');
  });
  it('sends everything else home', () => {
    for (const p of ['/', '/index.html', '/editor', '/edit/x', '/x/edit']) expect(route(p)).toBe('home');
  });
});

describe('EditApp', () => {
  it('reaches the gate and unlocks when the browser blocks storage', async () => {
    // Safari with all cookies blocked throws on every Storage call, reads included.
    const blocked = () => { throw new DOMException('blocked', 'SecurityError'); };
    const store = { getItem: blocked, setItem: blocked, removeItem: blocked, clear: blocked };
    vi.stubGlobal('localStorage', store);
    vi.stubGlobal('sessionStorage', store);
    mount(fake());
    expect(screen.getByLabelText('GitHub token')).toBeInTheDocument();
    unlock();
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByLabelText('GitHub token')).toBeInTheDocument();
  });
  it('starts at the gate and shows no board text', () => {
    mount(fake());
    expect(screen.getByRole('heading', { name: 'Edit PGo Hundo' })).toBeInTheDocument();
    expect(screen.getByLabelText('GitHub token')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('link', { name: /how to make a token/i })).toHaveAttribute(
      'href',
      'https://github.com/mikerapin/pgo-hundo#edit-page',
    );
    expect(boardShown()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the error under the input for a wrong token and stores nothing', async () => {
    const s = fake({}, async () => {
      throw new GitHubError('auth', "GitHub didn't accept this token.");
    });
    mount(s);
    unlock('github_pat_WRONG');
    expect(await screen.findByText("GitHub didn't accept this token.")).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(boardShown()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    // A rejected token isn't left in the field for the next paste to land on.
    expect(screen.getByLabelText('GitHub token')).toHaveValue('');
  });

  it('keeps a typed token in the field after a network failure', async () => {
    let fail = true;
    mount(fake({}, async () => {
      if (fail) throw new GitHubError('network', "Couldn't reach GitHub.");
    }));
    unlock();
    expect(await screen.findByText("Couldn't reach GitHub.")).toBeInTheDocument();
    expect(screen.getByLabelText('GitHub token')).toHaveValue(TOKEN);
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(await ready()).toBeInTheDocument();
  });

  it('reaches Ready with a good token and shows no board text before verify finishes', async () => {
    let release = () => {};
    const s = fake({}, () => new Promise<void>((r) => (release = r)));
    const make = mount(s);
    unlock();
    expect(make).toHaveBeenCalledWith(TOKEN);
    expect(await screen.findByText('Checking your token…')).toBeInTheDocument();
    expect(boardShown()).toBeNull();
    release();
    expect(await ready()).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View site' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain(TOKEN);
  });

  it('forgets a saved token the server rejects and says so', async () => {
    rememberToken(TOKEN, NOW);
    mount(fake({}, async () => {
      throw new GitHubError('forbidden', 'This token cannot read.');
    }));
    expect(await screen.findByText('Your saved token no longer works. Paste a new one.')).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(screen.getByLabelText('GitHub token')).toBeInTheDocument();
  });

  it('sends a token GitHub stops accepting after the check back to the gate, and forgets it', async () => {
    rememberToken(TOKEN, NOW);
    mount(fake({ 'data/overrides.json': new GitHubError('auth', "GitHub didn't accept this token.") }));
    expect(await screen.findByText('Your saved token no longer works. Paste a new one.')).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(screen.getByLabelText('GitHub token')).toHaveValue('');
  });

  it('keeps a saved token on a network failure and offers Try again', async () => {
    rememberToken(TOKEN, NOW);
    let fail = true;
    mount(fake({}, async () => {
      if (fail) throw new GitHubError('network', "Couldn't reach GitHub.");
    }));
    expect(await screen.findByText("Couldn't reach GitHub.")).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).not.toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await ready()).toBeInTheDocument();
  });

  it('Sign out closes the session, forgets the token, clears pending changes, and returns to the gate', async () => {
    rememberToken(TOKEN, NOW);
    const s = fake();
    mount(s);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(s.close).toHaveBeenCalled();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(screen.getByLabelText('GitHub token')).toBeInTheDocument();
    expect(boardShown()).toBeNull();
  });

  it('shows the unreadable-overrides copy with a link to the file', async () => {
    mount(fake({ 'data/overrides.json': '[{"action":"nope"}]' }));
    unlock();
    expect(await screen.findByText(/data\/overrides\.json can't be read here \(.+\)\. Fix it on GitHub at a computer; this page can't edit a file it can't read\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /overrides\.json on GitHub/ })).toHaveAttribute('href', OVERRIDES_URL);
    expect(boardShown()).toBeNull();
  });

  it('treats overrides that are not JSON as unreadable too', async () => {
    mount(fake({ 'data/overrides.json': '{oops' }));
    unlock();
    expect(await screen.findByText(/can't be read here/)).toBeInTheDocument();
  });

  it('still reaches Ready when the problems read fails, and warns', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount(fake({ 'data/problems.json': new GitHubError('other', 'GitHub returned an error (HTTP 500).') }));
    unlock();
    expect(await ready()).toBeInTheDocument();
    expect(screen.getByText("Couldn't load the open problems. Reload the page to try again.")).toBeInTheDocument();
    expect(warn).toHaveBeenCalled();
    expect(warn.mock.calls.flat().join(' ')).not.toContain(TOKEN);
    warn.mockRestore();
  });

  it('shows a retry when the board fails to load', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    mount(fake());
    unlock();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await ready()).toBeInTheDocument();
  });
});

describe('?boss= links', () => {
  afterEach(() => history.replaceState(null, '', '/'));
  const visit = async (id: string) => {
    history.replaceState(null, '', `/edit?boss=${encodeURIComponent(id)}`);
    rememberToken(TOKEN, NOW);
    mount(fake());
    await ready();
  };

  it('opens the editor for a known boss, and Cancel closes it', async () => {
    await visit('raid:5:SHADOW_DIALGA:2026-12-02T06:00');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    // Used once: a reload or a later load doesn't reopen it.
    expect(location.search).toBe('');
    expect(screen.getByLabelText('Pokémon')).toHaveValue('Shadow Dialga');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so for an unknown boss and opens no editor', async () => {
    await visit('raid:5:NOPE:2026-01-01T00:00');
    expect(screen.getByText("That boss isn't on the board anymore.")).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the editor from a row Edit button', async () => {
    rememberToken(TOKEN, NOW);
    mount(fake());
    await ready();
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
