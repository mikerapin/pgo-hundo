import { useState } from 'preact/hooks';
import type { Parsed } from '../../pipeline/normalize';
import type { Boss } from '../data/schema';
import { parseWhen } from '../lib/time';
import { buildView, type Section } from '../lib/view';
import { entriesFor, idAfterEdit, type Change } from './changes';
import { EditFold, EditRow } from './EditRow';
import { FixesPanel } from './FixesPanel';
import type { EditData } from './load';
import { problemNames } from './problems';
import { ProblemsPanel } from './ProblemsPanel';

export type AddPrefill = { event?: string; start?: string; end?: string };

type Props = {
  data: EditData; now: Date; pending: Change[]; keyOf: (n: string) => Parsed | null;
  onEdit: (boss: Boss) => void; onAdd: (prefill?: AddPrefill) => void; onMatch: (raw: string) => void; onChange: (c: Change) => void;
};

type Group = { id: string; what: string; when: string; sections: Section[] };

export function EditBoard({ data, now, pending, keyOf, onEdit, onAdd, onMatch, onChange }: Props) {
  const [fixesOpen, setFixesOpen] = useState(false);
  const { board, entries } = data;
  const problems = data.problems ?? [];

  const names = new Map<string, string>();
  for (const b of board.bosses) {
    names.set(b.id, b.name);
    if (!names.has(b.form)) names.set(b.form, b.name);
  }
  const nameOf = (s: string) => names.get(s) ?? s;

  const ended = (b: Boss) => b.end !== null && parseWhen(b.end) <= now;
  const view = buildView(board, now);
  const shown = new Set<string>();
  // Each boss gets one row, in the first group that holds it.
  const claim = (ss: Section[]): Section[] =>
    ss.flatMap((s) => {
      const bosses = s.bosses.filter((b) => !ended(b) && !shown.has(b.id));
      bosses.forEach((b) => shown.add(b.id));
      return bosses.length ? [{ ...s, bosses }] : [];
    });
  const main = claim(view.sections);
  const folds: Group[] = [...view.blockFolds, ...view.folds, ...(view.tomorrow ? [view.tomorrow] : []), ...view.comingUp]
    .map((f) => ({ id: f.id, what: f.what, when: f.when, sections: claim(f.sections) }));
  const rest = board.bosses.filter((b) => !ended(b) && !shown.has(b.id));
  const everything: Group[] = rest.length
    ? [{ id: 'everything-else', what: 'Everything else', when: `${rest.length} ${rest.length === 1 ? 'boss' : 'bosses'}`, sections: [{ id: 'rest', title: '', span: null, bosses: rest, compact: false, blockId: null }] }]
    : [];

  const flags = (b: Boss) => {
    const mine = entriesFor(entries, b, keyOf);
    const ids = [b.id, ...mine.flatMap((e) => (e.action === 'edit' && idAfterEdit(e.boss, e.set) === b.id ? [e.boss] : []))];
    return {
      fix: mine.length > 0 || b.source === 'override',
      check: problems.some((p) => p.id === `stats:${b.form}` || p.id === `sprite:${b.form}`
        || ids.some((id) => (['edit', 'remove', 'add'] as const).some((a) => problemNames(p, a, id)))),
      changed: pending.some((c) => ((c.kind === 'edit' || c.kind === 'remove') && c.bossId === b.id)
        || (c.kind === 'delete' && mine.some((e) => JSON.stringify(e) === JSON.stringify(c.entry)))),
    };
  };

  const rows = (s: Section) => (
    <section key={s.id}>
      {s.title && <h4>{s.title}{s.span && <span class="span"> {s.span}</span>}</h4>}
      {s.bosses.map((b) => <EditRow key={b.id} boss={b} flags={flags(b)} onEdit={onEdit} />)}
    </section>
  );

  return (
    <main>
      {data.problems === null && <p class="note" role="status">Couldn't load the open problems. Reload the page to try again.</p>}
      <ProblemsPanel
        problems={problems} board={board} bosses={board.bosses.filter((b) => !ended(b))}
        onEdit={onEdit} onAdd={onAdd} onMatch={onMatch} onShowFixes={() => setFixesOpen(true)}
      />
      <FixesPanel entries={entries} pending={pending} problems={problems} nameOf={nameOf} open={fixesOpen} onToggle={setFixesOpen} onChange={onChange} />
      <button type="button" class="toggle add" onClick={() => onAdd()}>+ Add a boss</button>
      <div class="sections">{main.map(rows)}</div>
      {[...folds, ...everything].filter((f) => f.sections.length).map((f) => (
        <EditFold key={f.id} what={f.what} when={f.when}>{f.sections.map(rows)}</EditFold>
      ))}
    </main>
  );
}
