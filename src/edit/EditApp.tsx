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
const TOKEN_GONE = 'Your saved token no longer works. Paste a new one.';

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
  // Shown state of `saving`: Review locks Undo and shows Saving… for a save from any button.
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Boss | null>(null);
  const [missing, setMissing] = useState(false);
  const [adding, setAdding] = useState<{ prefill?: AddPrefill } | null>(null);
  const [matching, setMatching] = useState<string | null>(null);
  const [loader, setLoader] = useState<DexLoader | null>(null);
  const live = useRef<Session | null>(null);
  // The gate's token after a network failure, so the field isn't empty on the retry. Memory only.
  const typed = useRef('');

  async function start(t: string, saved: boolean) {
    live.current?.close();
    const s = (live.current = session(t));
    typed.current = '';
    setLoader(() => dexLoader(s));
    setState({ at: 'checking' });
    try {
      await s.verify();
    } catch (e) {
      if (live.current !== s) return;
      const err = e instanceof GitHubError ? e : null;
      if (err?.kind === 'auth' || err?.kind === 'forbidden') {
        if (saved) forgetToken();
        setState({ at: 'gate', error: saved ? TOKEN_GONE : err.message });
      } else if (saved) {
        setState({ at: 'retry', message: err?.message ?? LOAD_FAILED, again: () => void start(t, true) });
      } else {
        typed.current = t;
        setState({ at: 'gate', error: err?.message ?? LOAD_FAILED });
      }
      return;
    }
    if (live.current === s) await load(s);
  }

  async function load(s: Session) {
    setState({ at: 'loading' });
    try {
      const data = await loadEditData(s);
      if (live.current !== s) return;
      setState({ at: 'ready', data });
      // ?boss=<id> opens that boss's editor, once: dropping it keeps a reload or Try again from reopening it.
      const q = new URLSearchParams(location.search);
      const id = q.get('boss');
      const found = id === null ? undefined : data.board.bosses.find((b) => b.id === id);
      setMissing(id !== null && !found);
      if (found) setEditing(found);
      if (id !== null) {
        q.delete('boss');
        const rest = q.toString();
        history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
      }
    } catch (e) {
      if (live.current !== s) return;
      if (e instanceof OverridesUnreadable) setState({ at: 'unreadable', issue: e.message });
      else if (e instanceof GitHubError && (e.kind === 'auth' || e.kind === 'forbidden')) {
        // The token passed the check, then stopped working: the gate is the only way forward.
        s.close();
        live.current = null;
        forgetToken();
        setState({ at: 'gate', error: TOKEN_GONE });
      } else {
        if (!(e instanceof GitHubError)) console.error(e);
        setState({ at: 'retry', message: e instanceof GitHubError ? e.message : LOAD_FAILED, again: () => void load(s) });
      }
    }
  }

  // A saved token goes straight to the check.
  useEffect(() => {
    const t = savedToken(now());
    if (t) void start(t, true);
    return () => live.current?.close();
  }, []);

  const signOut = () => {
    const n = pending.length;
    if (n && !confirm(`Sign out and drop ${n} unsaved ${n === 1 ? 'change' : 'changes'}?`)) return;
    live.current?.close();
    live.current = null;
    typed.current = '';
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

  // `pasted`: the token was just typed into the save bar, so a refusal says why instead of "stopped working".
  async function save(s: Session | null = live.current, pasted = false) {
    if (!s || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      setNotice(null);
      const sent = pending;
      let done: 'saved' | 'unchanged';
      try {
        done = await saveChanges(s, sent, now());
      } catch (e) {
        if (!(e instanceof GitHubError)) console.error(e);
        // Signed out (or a new token) meanwhile: this save's result no longer belongs on screen.
        if (live.current !== s) return;
        const err = e instanceof GitHubError ? e : null;
        const msg = err?.message ?? 'Something went wrong.';
        if (err?.kind === 'auth') setNotice({ text: pasted ? msg : 'Your token stopped working. Paste a new one to finish saving.', token: true });
        else if (err?.kind === 'conflict') setNotice({ text: 'data/overrides.json keeps changing on GitHub. Reload this page; your changes are kept.' });
        else if (err?.sent) setNotice({ text: `${msg} Try again to make sure; it won't add anything twice.`, again: true });
        else setNotice({ text: `${msg} Nothing was saved.`, again: true });
        return;
      }
      if (live.current !== s) return;
      // A pasted token proved itself, so the Pokédex reads go through it from now on.
      if (pasted) setLoader(() => dexLoader(s));
      // Only what was saved leaves the list; a change queued meanwhile stays.
      setPending((p) => p.filter((c) => !sent.some((x) => canon(x) === canon(c))));
      const text = done === 'saved' ? 'Saved. The site updates after the next deploy, usually within a few minutes.' : 'Nothing to save; the file already has these changes.';
      setNotice({ text });
      // Refreshed in place: the board stays up, and its scroll position with it, until the new data arrives.
      let data: EditData | null = null;
      try {
        data = await loadEditData(s);
      } catch {
        // Shown below: the save landed, only the refresh didn't.
      }
      if (live.current !== s) return;
      if (data) setState({ at: 'ready', data });
      else setNotice({ text: `${text} Couldn't refresh the board; reload the page to see your changes.` });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const retoken = () => {
    const t = newToken.trim();
    if (!t) return;
    live.current?.close();
    live.current = session(t);
    setNewToken('');
    void save(live.current, true);
  };

  const addChange = (c: Change | null) => {
    if (c) queue([c]);
    setAdding(null);
    setMatching(null);
  };
  if (at === 'gate') return <div class="app"><Gate error={state.error} initial={typed.current} onUnlock={(t) => void start(t, false)} /></div>;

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
              <div class="actions">
                {notice.again && <button type="button" class="toggle" onClick={() => void save()}>Try again</button>}
                <button type="button" class="toggle" onClick={() => setNotice(null)}>Dismiss</button>
              </div>
            </div>
          )}
          {pending.length > 0 && (
            <Review pending={pending} busy={busy} onUndo={(i) => setPending((p) => p.filter((_, j) => j !== i))} onSave={() => save()} />
          )}
        </div>
      )}
      {at === 'ready' && matching !== null && <MatchName raw={matching} picker={picker} keyOf={keyOf} onDone={addChange} />}
    </div>
  );
}
