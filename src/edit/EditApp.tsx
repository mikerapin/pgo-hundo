import { useEffect, useRef, useState } from 'preact/hooks';
import logo from '../assets/logo-med.png';
import { GitHubError, githubSession, type Session } from './github';
import { Gate } from './Gate';
import { loadEditData, OverridesUnreadable, type EditData } from './load';
import { forgetToken, savedToken } from './token';
import type { Change } from './changes';
import type { Boss } from '../data/schema';
import { aliasesFrom } from '../data/overrides';
import { AddBoss } from './AddBoss';
import { BossEditor } from './BossEditor';
import { dexLoader, keyOf as makeKeyOf, type Dex, type DexLoader } from './dex';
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

type Props = { session?: (token: string) => Session; now?: () => Date };

export function EditApp({ session = (t) => githubSession(t), now = () => new Date() }: Props) {
  const [state, setState] = useState<State>({ at: 'gate', error: null });
  // The owner's unsaved changes; Task 7 persists them.
  const [pending, setPending] = useState<Change[]>([]);
  const [editing, setEditing] = useState<Boss | null>(null);
  const [missing, setMissing] = useState(false);
  const [adding, setAdding] = useState<{ prefill?: AddPrefill } | null>(null);
  const [matching, setMatching] = useState<string | null>(null);
  const [dex, setDex] = useState<Dex | null>(null);
  const live = useRef<Session | null>(null);
  const loader = useRef<DexLoader | null>(null);

  async function start(t: string, saved: boolean) {
    live.current?.close();
    const s = (live.current = session(t));
    loader.current = dexLoader(s);
    setDex(null);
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

  async function load(s: Session) {
    setState({ at: 'loading' });
    try {
      const data = await loadEditData(s);
      setState({ at: 'ready', data });
      // Start the Pokédex now, so it's there by the time a dialog opens.
      loader.current?.().then(setDex, () => {}); // Each dialog's picker reports a failed read itself.
      // ?boss=<id> opens that boss's editor.
      const id = new URLSearchParams(location.search).get('boss');
      const found = id === null ? undefined : data.board.bosses.find((b) => b.id === id);
      setMissing(id !== null && !found);
      if (found) setEditing(found);
    } catch (e) {
      if (e instanceof OverridesUnreadable) setState({ at: 'unreadable', issue: e.message });
      else setState({ at: 'retry', message: e instanceof GitHubError ? e.message : LOAD_FAILED, again: () => void load(s) });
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
    setEditing(null);
    setAdding(null);
    setMatching(null);
    setState({ at: 'gate', error: null });
  };

  const { at } = state;
  // Until the Pokédex loads, no name is known.
  const keyOf = state.at === 'ready' && dex ? makeKeyOf(dex, aliasesFrom(state.data.entries)) : () => null;
  const addChange = (c: Change | null) => {
    if (c) setPending((p) => [...p, c]);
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
          onChange={(c) => setPending((p) => [...p, c])}
        />
      )}
      {at === 'ready' && editing && (
        <BossEditor
          key={editing.id} boss={editing} entries={state.data.entries} bosses={state.data.board.bosses} now={now()} keyOf={keyOf} dex={loader.current!}
          onDone={(c) => {
            if (c) setPending((p) => [...p, ...c]);
            setEditing(null);
          }}
        />
      )}
      {at === 'ready' && adding && (
        <AddBoss prefill={adding.prefill} events={state.data.board.events} dex={loader.current!} keyOf={keyOf} onDone={addChange} />
      )}
      {at === 'ready' && matching !== null && <MatchName raw={matching} dex={loader.current!} keyOf={keyOf} onDone={addChange} />}
    </div>
  );
}
