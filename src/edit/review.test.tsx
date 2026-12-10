import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import board from './test-board.json';
import { EditApp } from './EditApp';
import { FixesPanel } from './FixesPanel';
import { Review } from './Review';
import { formatOverrides, type Change } from './changes';
import { GitHubError, type Session } from './github';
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
});
afterEach(() => vi.unstubAllGlobals());

const mount = (s: Session, session?: () => Session) => {
  rememberToken(TOKEN, NOW);
  return render(<EditApp session={session ?? (() => s)} now={() => NOW} />);
};
const ready = () => screen.findByText(/bosses on the board/);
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
    await act(async () => release());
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
    expect(sessionStorage.getItem(PENDING_KEY)).toBeNull();
    await waitFor(() => expect(f.s.read.mock.calls.length).toBeGreaterThan(reads + 1));
    await ready();
    expect(screen.queryByText(/Your fixes/)).toBeNull();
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
    expect(JSON.parse(sessionStorage.getItem(PENDING_KEY)!)).toHaveLength(1);
  });

  it('keeps the saved copy and adds a refresh line when the reload fails, never "Nothing was saved."', async () => {
    const f = fake();
    mount(f.s);
    await queueDelete();
    vi.mocked(fetch).mockRejectedValue(new Error('bad signal'));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText(/^Saved\..*Couldn't refresh the board; reload the page to see your changes\./)).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was saved/)).toBeNull();
    expect(sessionStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it('renders with a corrupt stored list', async () => {
    sessionStorage.setItem(PENDING_KEY, '[null]');
    mount(fake().s);
    await ready();
    expect(screen.queryByText(/not saved/)).toBeNull();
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
