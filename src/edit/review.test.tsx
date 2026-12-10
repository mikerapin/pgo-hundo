import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import board from './test-board.json';
import { EditApp } from './EditApp';
import { FixesPanel } from './FixesPanel';
import { Review } from './Review';
import { formatOverrides, type Change } from './changes';
import { GitHubError, githubSession, type Session } from './github';
import { TOKEN_KEY, rememberToken } from './token';

const TOKEN = 'github_pat_SECRET123';
const NOW = new Date(2026, 11, 10, 12, 0);
const PENDING_KEY = 'pgo-hundo-edit-pending';
const ENTRY = { action: 'remove' as const, boss: 'ZZTEST', until: '2099-01-01T00:00' };
const FILE = formatOverrides([ENTRY]);
const del: Change = { kind: 'delete', entry: ENTRY, label: 'Delete: Remove ZZTEST' };

function fake(file = FILE) {
  let text = file;
  const s = {
    verify: vi.fn(async () => {}),
    close: vi.fn(),
    read: vi.fn(async (path: string) => ({ text: path === 'data/overrides.json' ? text : '[]', sha: 'sha1' })),
    writeOverrides: vi.fn(async (t: string) => {
      text = t;
    }),
  };
  return { s: s satisfies Session, set: (t: string) => (text = t) };
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => board })));
  vi.stubGlobal('confirm', vi.fn(() => true));
});
afterEach(() => vi.unstubAllGlobals());

const mount = (s: Session, session?: (t: string) => Session) => {
  rememberToken(TOKEN, NOW);
  return render(<EditApp session={session ?? (() => s)} now={() => NOW} />);
};
// The board's own Add button: it renders only once the board does.
const ready = () => screen.findByRole('button', { name: '+ Add a boss' });
const boardShown = () => screen.queryByRole('button', { name: '+ Add a boss' });
const FINE_GRAINED = 'Use a fine-grained token made for pgo-hundo only. It starts with github_pat_.';
const openFixes = async () => {
  await ready();
  fireEvent.click(screen.getByText(/Your fixes/));
};
const queueDelete = async () => {
  await openFixes();
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
};

describe('Review', () => {
  it('counts changes, lists labels with Undo, and starts one save on a double tap', async () => {
    let release = () => {};
    const onSave = vi.fn(() => new Promise<void>((r) => (release = r)));
    const onUndo = vi.fn();
    render(<Review pending={[del, { ...del, label: 'Second' }]} onUndo={onUndo} onSave={onSave} />);
    expect(screen.getByText('2 changes not saved')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.getByText('Second')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Undo' })[1]);
    expect(onUndo).toHaveBeenCalledWith(1);
    const save = screen.getByRole('button', { name: 'Save 2 changes' });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);
    // A change can't be undone while it's being saved.
    for (const undo of screen.getAllByRole('button', { name: 'Undo' })) expect(undo).toBeDisabled();
    await act(async () => release());
    expect(screen.getAllByRole('button', { name: 'Undo' })[0]).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save 2 changes' })).toBeEnabled();
  });
});

describe('Your fixes', () => {
  const props = { problems: [], nameOf: (s: string) => s, open: true, onToggle: () => {}, onChange: () => {} };
  it('swaps Delete for "Deleted when you save" on an entry with a pending delete', () => {
    render(<FixesPanel entries={[ENTRY]} pending={[del]} {...props} />);
    expect(screen.getByText('Deleted when you save')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });
  it('draws one box around the fold summary, not a second box around the whole fold', () => {
    render(<FixesPanel entries={[ENTRY]} pending={[]} {...props} />);
    expect(document.querySelector('details.fold')).not.toHaveClass('box');
    expect(document.querySelector('details.fold .box .fix')).not.toBeNull();
  });
  it('still shows Delete when the pending delete has its keys in another order', () => {
    const reordered = { until: ENTRY.until, boss: ENTRY.boss, action: ENTRY.action };
    render(<FixesPanel entries={[ENTRY]} pending={[{ ...del, entry: reordered }]} {...props} />);
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });
});

describe('saving from the edit page', () => {
  it('queues a double-tapped Delete once', async () => {
    mount(fake().s);
    await openFixes();
    const b = screen.getByRole('button', { name: 'Delete' });
    fireEvent.click(b);
    fireEvent.click(b);
    expect(screen.getByText('1 change not saved')).toBeInTheDocument();
    expect(JSON.parse(sessionStorage.getItem(PENDING_KEY)!)).toHaveLength(1);
  });

  it('keeps pending changes across a remount', async () => {
    const f = fake();
    const { unmount } = mount(f.s);
    await queueDelete();
    unmount();
    mount(f.s);
    expect(await screen.findByText('1 change not saved')).toBeInTheDocument();
  });

  it('Undo drops the change', async () => {
    mount(fake().s);
    await queueDelete();
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByText(/not saved/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('saves, clears pending state and storage, says so, and reloads the data', async () => {
    const f = fake();
    mount(f.s);
    await queueDelete();
    const reads = f.s.read.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText('Saved. The site updates after the next deploy, usually within a few minutes.')).toBeInTheDocument();
    expect(f.s.writeOverrides).toHaveBeenCalledWith('[]\n', 'sha1', expect.stringContaining('Delete: '));
    expect(screen.queryByText(/not saved/)).toBeNull();
    // Storage follows the list in an effect, which can land a tick after the notice.
    await waitFor(() => expect(sessionStorage.getItem(PENDING_KEY)).toBeNull());
    await waitFor(() => expect(f.s.read.mock.calls.length).toBeGreaterThan(reads + 1));
    await waitFor(() => expect(screen.queryByText(/Your fixes/)).toBeNull());
  });

  it('keeps the board on screen while it refreshes after a save, then shows the new data', async () => {
    const f = fake();
    mount(f.s);
    await queueDelete();
    let open = () => {};
    const held = new Promise<void>((r) => (open = r));
    f.s.writeOverrides.mockImplementationOnce(async (t: string) => {
      f.set(t);
      const read = f.s.read.getMockImplementation()!;
      f.s.read.mockImplementation(async (path: string) => { await held; return read(path); });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText(/^Saved\./)).toBeInTheDocument();
    expect(boardShown()).toBeInTheDocument();
    expect(screen.queryByText('Loading the board…')).toBeNull();
    expect(screen.getByText(/Your fixes/)).toBeInTheDocument();
    await act(async () => open());
    await waitFor(() => expect(screen.queryByText(/Your fixes/)).toBeNull());
    expect(boardShown()).toBeInTheDocument();
  });

  it('Dismiss clears the saved notice', async () => {
    mount(fake().s);
    await queueDelete();
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText(/^Saved\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/^Saved\./)).toBeNull();
  });

  it('says nothing to save when the file already has the changes', async () => {
    const f = fake();
    mount(f.s);
    await queueDelete();
    f.set('[]\n');
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText('Nothing to save; the file already has these changes.')).toBeInTheDocument();
    expect(f.s.writeOverrides).not.toHaveBeenCalled();
    expect(screen.queryByText(/not saved/)).toBeNull();
  });

  it('after a lost reply keeps the changes, offers Try again, and Try again adds nothing twice', async () => {
    const f = fake();
    mount(f.s);
    await queueDelete();
    f.s.writeOverrides.mockImplementationOnce(async (t: string) => {
      f.set(t);
      throw new GitHubError('network', "Couldn't hear back from GitHub, so it may or may not have saved.", true);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText(/Couldn't hear back from GitHub.* Try again to make sure; it won't add anything twice\./)).toBeInTheDocument();
    expect(screen.getByText('1 change not saved')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Nothing to save; the file already has these changes.')).toBeInTheDocument();
    expect(f.s.writeOverrides).toHaveBeenCalledTimes(1);
  });

  it('after a 5xx on the save offers Try again without saying nothing was saved', async () => {
    const f = fake();
    mount(f.s);
    await queueDelete();
    f.s.writeOverrides.mockRejectedValueOnce(new GitHubError('other', 'GitHub returned an error (HTTP 502), so it may or may not have saved.', true));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText(/HTTP 502.* Try again to make sure; it won't add anything twice\./)).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was saved/)).toBeNull();
  });

  it('locks Undo and shows Saving… while a save started from Try again runs', async () => {
    const f = fake();
    mount(f.s);
    await queueDelete();
    f.s.writeOverrides.mockRejectedValueOnce(new GitHubError('forbidden', 'This token can read but not save.'));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    const again = await screen.findByRole('button', { name: 'Try again' });
    let release = () => {};
    f.s.writeOverrides.mockImplementationOnce((t: string) => new Promise<void>((r) => { release = () => { f.set(t); r(); }; }));
    fireEvent.click(again);
    await waitFor(() => expect(f.s.writeOverrides).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await act(async () => release());
    expect(await screen.findByText(/^Saved\./)).toBeInTheDocument();
  });

  it('shows the conflict copy after a second conflict and keeps the changes in storage', async () => {
    const f = fake();
    mount(f.s);
    await queueDelete();
    f.s.writeOverrides.mockRejectedValue(new GitHubError('conflict', 'changed'));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText('data/overrides.json keeps changing on GitHub. Reload this page; your changes are kept.')).toBeInTheDocument();
    expect(JSON.parse(sessionStorage.getItem(PENDING_KEY)!)).toHaveLength(1);
  });

  it('adds "Nothing was saved." and Try again for any other error', async () => {
    const f = fake();
    mount(f.s);
    await queueDelete();
    f.s.writeOverrides.mockRejectedValueOnce(new GitHubError('forbidden', 'This token can read but not save.'));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText('This token can read but not save. Nothing was saved.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/^Saved\./)).toBeInTheDocument();
  });

  it('on a 401 shows the token field inline, keeps the changes, and saves with the new token', async () => {
    const f = fake();
    const fresh = fake();
    const make = vi.fn().mockReturnValueOnce(f.s).mockReturnValue(fresh.s);
    mount(f.s, make);
    await queueDelete();
    f.s.writeOverrides.mockRejectedValueOnce(new GitHubError('auth', "GitHub didn't accept this token."));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText('Your token stopped working. Paste a new one to finish saving.')).toBeInTheDocument();
    expect(screen.getByText('1 change not saved')).toBeInTheDocument();
    fireEvent.input(screen.getByLabelText('GitHub token'), { target: { value: 'github_pat_NEW' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save with this token' }));
    expect(await screen.findByText(/^Saved\./)).toBeInTheDocument();
    expect(make).toHaveBeenLastCalledWith('github_pat_NEW');
    expect(fresh.s.writeOverrides).toHaveBeenCalledTimes(1);
  });

  it('refuses a pasted token that is not fine-grained, says why, and stores nothing', async () => {
    const f = fake();
    const make = vi.fn((t: string) => githubSession(t)).mockReturnValueOnce(f.s);
    mount(f.s, make);
    await queueDelete();
    f.s.writeOverrides.mockRejectedValueOnce(new GitHubError('auth', "GitHub didn't accept this token."));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText('Your token stopped working. Paste a new one to finish saving.')).toBeInTheDocument();
    fireEvent.input(screen.getByLabelText('GitHub token'), { target: { value: 'ghp_CLASSIC' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save with this token' }));
    expect(await screen.findByText(FINE_GRAINED)).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).not.toContain('ghp_');
    expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).startsWith('https://api.github.com'))).toBe(false);
    expect(screen.getByLabelText('GitHub token')).toBeInTheDocument();
    expect(screen.getByText('1 change not saved')).toBeInTheDocument();
    // The refused token doesn't take over the Pokédex reads either.
    fireEvent.click(screen.getByRole('button', { name: '+ Add a boss' }));
    await screen.findByRole('dialog');
    await act(async () => {});
    expect(screen.queryByText(/Couldn't load the Pokémon list/)).toBeNull();
  });

  it('Sign out during a save stays signed out when the save finishes, and the next save still runs', async () => {
    const entry2 = { action: 'remove' as const, boss: 'ZZTWO', until: '2099-01-01T00:00' };
    const f = fake(formatOverrides([ENTRY, entry2]));
    mount(f.s);
    await openFixes();
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    let release = () => {};
    f.s.writeOverrides.mockImplementationOnce((t: string) => new Promise<void>((r) => { release = () => { f.set(t); r(); }; }));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    await waitFor(() => expect(f.s.writeOverrides).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    const reads = f.s.read.mock.calls.length;
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByLabelText('GitHub token')).toBeInTheDocument();
    expect(boardShown()).toBeNull();
    expect(f.s.read.mock.calls.length).toBe(reads);
    // Signing back in, Save isn't stuck behind the abandoned one.
    rememberToken(TOKEN, NOW);
    fireEvent.input(screen.getByLabelText('GitHub token'), { target: { value: TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    await openFixes();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText(/^Saved\./)).toBeInTheDocument();
  });

  it('keeps a Delete queued while a save is in flight', async () => {
    const entry2 = { action: 'remove' as const, boss: 'ZZTWO', until: '2099-01-01T00:00' };
    const f = fake(formatOverrides([ENTRY, entry2]));
    mount(f.s);
    await openFixes();
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    let release = () => {};
    f.s.writeOverrides.mockImplementationOnce((t: string) => new Promise<void>((r) => { release = () => { f.set(t); r(); }; }));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(screen.getByText('2 changes not saved')).toBeInTheDocument();
    await act(async () => release());
    expect(await screen.findByText(/^Saved\./)).toBeInTheDocument();
    expect(await screen.findByText('1 change not saved')).toBeInTheDocument();
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem(PENDING_KEY)!)).toHaveLength(1));
  });

  it('keeps the saved copy and adds a refresh line when the reload fails, never "Nothing was saved."', async () => {
    const f = fake();
    mount(f.s);
    await queueDelete();
    vi.mocked(fetch).mockRejectedValue(new Error('bad signal'));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText(/^Saved\..*Couldn't refresh the board; reload the page to see your changes\./)).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was saved/)).toBeNull();
    await waitFor(() => expect(sessionStorage.getItem(PENDING_KEY)).toBeNull());
    expect(boardShown()).toBeInTheDocument();
  });

  it('renders with a corrupt stored list', async () => {
    sessionStorage.setItem(PENDING_KEY, '[null]');
    mount(fake().s);
    await ready();
    expect(screen.queryByText(/not saved/)).toBeNull();
  });

  it('Sign out asks first when changes are unsaved, and Cancel keeps everything', async () => {
    const f = fake();
    mount(f.s);
    await queueDelete();
    vi.mocked(confirm).mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(confirm).toHaveBeenCalledWith('Sign out and drop 1 unsaved change?');
    expect(screen.getByText('1 change not saved')).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).not.toBeNull();
    expect(f.s.close).not.toHaveBeenCalled();
  });

  it('Sign out clears pending changes from state and storage', async () => {
    const f = fake();
    mount(f.s);
    await queueDelete();
    expect(sessionStorage.getItem(PENDING_KEY)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(sessionStorage.getItem(PENDING_KEY)).toBeNull();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    // Signing back in shows no leftover changes.
    rememberToken(TOKEN, NOW);
    fireEvent.input(screen.getByLabelText('GitHub token'), { target: { value: TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    await ready();
    expect(screen.queryByText(/not saved/)).toBeNull();
    expect(within(document.body).queryByText('Deleted when you save')).toBeNull();
  });
});
