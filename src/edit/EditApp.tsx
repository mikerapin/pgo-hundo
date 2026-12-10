import { useEffect, useRef, useState } from 'preact/hooks';
import logo from '../assets/logo-med.png';
import { GitHubError, githubSession, type Session } from './github';
import { Gate } from './Gate';
import { loadEditData, OverridesUnreadable, type EditData } from './load';
import { forgetToken, savedToken } from './token';
import { canon, type Change } from './changes';
import { clearPending, loadPending, storePending } from './pending';
import { Review } from './Review';
import { saveChanges } from './save';
import type { Boss } from '../data/schema';
import { AddBoss } from './AddBoss';
import { BossEditor } from './BossEditor';
import { dexLoader, type DexLoader } from './dex';
import { usePokedex } from './usePokedex';
import { EditBoard, type AddPrefill } from './EditBoard';
import { MatchName } from './MatchName';

const OVERRIDES_URL = 'https://github.com/mikerapin/pgo-hundo/blob/main/data/overrides.json';
const LOAD_FAILED = "Couldn't load raid data. Check your connection, then reload the page.";

type State =
  | { at: 'gate'; error: string | null }
  | { at: 'checking' }
  | { at: 'loading' }
  | { at: 'retry'; message: string; again: () => void }
  | { at: 'unreadable'; issue: string }
  | { at: 'ready'; data: EditData };

type Notice = { text: string; again?: boolean; token?: boolean };

type Props = { session?: (token: string) => Session; now?: () => Date };

export function EditApp({ session = (t) => githubSession(t), now = () => new Date() }: Props) {
  const [state, setState] = useState<State>({ at: 'gate', error: null });
  // The owner's unsaved changes; sessionStorage keeps them across a reload.
  const [pending, setPending] = useState<Change[]>(loadPending);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [newToken, setNewToken] = useState('');
  const saving = useRef(false);
  const [editing, setEditing] = useState<Boss | null>(null);
  const [missing, setMissing] = useState(false);
  const [adding, setAdding] = useState<{ prefill?: AddPrefill } | null>(null);
  const [matching, setMatching] = useState<string | null>(null);
  const [loader, setLoader] = useState<DexLoader | null>(null);
  const live = useRef<Session | null>(null);

  async function start(t: string, saved: boolean) {
    live.current?.close();
    const s = (live.current = session(t));
    setLoader(() => dexLoader(s));
    setState({ at: 'checking' });
    try {
      await s.verify();
    } catch (e) {
      const err = e instanceof GitHubError ? e : null;
      if (err?.kind === 'auth' || err?.kind === 'forbidden') {
        if (saved) forgetToken();
        setState({ at: 'gate', error: saved ? 'Your saved token no longer works. Paste a new one.' : err.message });
      } else if (saved) {
        setState({ at: 'retry', message: err?.message ?? LOAD_FAILED, again: () => void start(t, true) });
      } else {
        setState({ at: 'gate', error: err?.message ?? LOAD_FAILED });
      }
      return;
    }
    await load(s);
  }

  // Resolves true when the board is ready.
  async function load(s: Session): Promise<boolean> {
    setState({ at: 'loading' });
    try {
      const data = await loadEditData(s);
      setState({ at: 'ready', data });
      // ?boss=<id> opens that boss's editor.
      const id = new URLSearchParams(location.search).get('boss');
      const found = id === null ? undefined : data.board.bosses.find((b) => b.id === id);
      setMissing(id !== null && !found);
      if (found) setEditing(found);
      return true;
    } catch (e) {
      if (e instanceof OverridesUnreadable) setState({ at: 'unreadable', issue: e.message });
      else setState({ at: 'retry', message: e instanceof GitHubError ? e.message : LOAD_FAILED, again: () => void load(s) });
      return false;
    }
  }

  // A saved token goes straight to the check.
  useEffect(() => {
    const t = savedToken(now());
    if (t) void start(t, true);
    return () => live.current?.close();
  }, []);

  const signOut = () => {
    live.current?.close();
    live.current = null;
    forgetToken();
    setPending([]);
    clearPending();
    setNotice(null);
    setEditing(null);
    setAdding(null);
    setMatching(null);
    setState({ at: 'gate', error: null });
  };

  const { at } = state;
  // Until the Pokédex loads, no name is known.
  const { picker, keyOf } = usePokedex(loader, state.at === 'ready' ? state.data.entries : null);
  // A change already pending (a double tap) isn't queued twice.
  const queue = (cs: Change[]) =>
    setPending((p) => cs.reduce((all, c) => (all.some((x) => canon(x) === canon(c)) ? all : [...all, c]), p));
  useEffect(() => {
    if (pending.length) storePending(pending);
    else clearPending();
  }, [pending]);

  async function save(s: Session | null = live.current) {
    if (!s || saving.current) return;
    saving.current = true;
    setNotice(null);
    const sent = pending;
    let done: 'saved' | 'unchanged';
    try {
      done = await saveChanges(s, sent, now());
    } catch (e) {
      if (!(e instanceof GitHubError)) console.error(e);
      const err = e instanceof GitHubError ? e : null;
      const msg = err?.message ?? 'Something went wrong.';
      if (err?.kind === 'auth') setNotice({ text: 'Your token stopped working. Paste a new one to finish saving.', token: true });
      else if (err?.kind === 'conflict') setNotice({ text: 'data/overrides.json keeps changing on GitHub. Reload this page; your changes are kept.' });
      else if (err?.kind === 'network' && err.sent) setNotice({ text: `${msg} Try again to make sure; it won't add anything twice.`, again: true });
      else setNotice({ text: `${msg} Nothing was saved.`, again: true });
      saving.current = false;
      return;
    }
    // Only what was saved leaves the list; a change queued meanwhile stays.
    setPending((p) => p.filter((c) => !sent.some((x) => canon(x) === canon(c))));
    const text = done === 'saved' ? 'Saved. The site updates after the next deploy, usually within a few minutes.' : 'Nothing to save; the file already has these changes.';
    setNotice({ text });
    const ok = await load(s);
    if (!ok) setNotice({ text: `${text} Couldn't refresh the board; reload the page to see your changes.` });
    saving.current = false;
  }

  const retoken = () => {
    const t = newToken.trim();
    if (!t) return;
    live.current?.close();
    const s = (live.current = session(t));
    setLoader(() => dexLoader(s));
    setNewToken('');
    void save(s);
  };

  const addChange = (c: Change | null) => {
    if (c) queue([c]);
    setAdding(null);
    setMatching(null);
  };
  if (at === 'gate') return <div class="app"><Gate error={state.error} onUnlock={(t) => void start(t, false)} /></div>;

  return (
    <div class="app">
      {at === 'ready' && (
        <header class="top">
          <img src={logo} alt="PGo Hundo" />
          <p class="tagline">Edit</p>
          <div class="right">
            <a class="toggle" href="/">View site</a>
            <button type="button" class="toggle" onClick={signOut}>Sign out</button>
          </div>
        </header>
      )}
      {at === 'checking' && <p class="note" role="status">Checking your token…</p>}
      {at === 'loading' && <p class="note" role="status">Loading the board…</p>}
      {at === 'retry' && (
        <div class="box" role="alert">
          <p>{state.message}</p>
          <button type="button" class="toggle" onClick={state.again}>
            Try again
          </button>
        </div>
      )}
      {at === 'unreadable' && (
        <div class="box" role="alert">
          <p>
            data/overrides.json can't be read here ({state.issue}). Fix it on GitHub at a computer; this page can't edit a file it can't
            read.
          </p>
          <a href={OVERRIDES_URL}>overrides.json on GitHub</a>
        </div>
      )}
      {at === 'ready' && missing && <p class="note" role="status">That boss isn't on the board anymore.</p>}
      {at === 'ready' && (
        <EditBoard
          data={state.data}
          now={now()}
          pending={pending}
          keyOf={keyOf}
          onEdit={setEditing}
          onAdd={(prefill) => setAdding({ prefill })}
          onMatch={setMatching}
          onChange={(c) => queue([c])}
        />
      )}
      {at === 'ready' && editing && (
        <BossEditor
          key={editing.id} boss={editing} entries={state.data.entries} bosses={state.data.board.bosses} now={now()} keyOf={keyOf} picker={picker}
          onDone={(c) => {
            if (c) queue(c);
            setEditing(null);
          }}
        />
      )}
      {at === 'ready' && adding && (
        <AddBoss prefill={adding.prefill} events={state.data.board.events} picker={picker} keyOf={keyOf} onDone={addChange} />
      )}
      {(at === 'ready' || at === 'retry') && (pending.length > 0 || notice) && <div class="savebar-gap" />}
      {(at === 'ready' || at === 'retry') && (pending.length > 0 || notice) && (
        <div class="savebar">
          {notice && (
            <div class="box" role="status">
              <p>{notice.text}</p>
              {notice.token && (
                <form onSubmit={(e) => { e.preventDefault(); retoken(); }}>
                  <label for="new-token">GitHub token</label>
                  <input
                    id="new-token" class="gate-input" type="password" autocomplete="off" autocapitalize="off" spellcheck={false}
                    value={newToken} onInput={(e) => setNewToken(e.currentTarget.value)}
                  />
                  <button type="submit" class="gate-go">Save with this token</button>
                </form>
              )}
              {notice.again && <button type="button" class="toggle" onClick={() => void save()}>Try again</button>}
            </div>
          )}
          {pending.length > 0 && (
            <Review pending={pending} onUndo={(i) => setPending((p) => p.filter((_, j) => j !== i))} onSave={() => save()} />
          )}
        </div>
      )}
      {at === 'ready' && matching !== null && <MatchName raw={matching} picker={picker} keyOf={keyOf} onDone={addChange} />}
    </div>
  );
}
