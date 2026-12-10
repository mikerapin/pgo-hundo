import type { OverrideEntry } from '../data/overrides';
import type { Problem } from '../../pipeline/problems';
import { canon, describe, type Change } from './changes';
import { EditFold } from './EditRow';
import { problemNames } from './problems';

type Props = {
  entries: OverrideEntry[]; pending: Change[]; problems: Problem[]; nameOf: (s: string) => string;
  open: boolean; onToggle: (open: boolean) => void; onChange: (c: Change) => void;
};

export function FixesPanel({ entries, pending, problems, nameOf, open, onToggle, onChange }: Props) {
  if (!entries.length) return null;
  return (
    <EditFold what={`Your fixes (${entries.length})`} when="" open={open} onToggle={onToggle}>
      <div class="box">{entries.map((e, i) => {
        const p = e.action === 'alias' ? undefined : problems.find((x) => problemNames(x, e.action, e.boss));
        const label = describe(e, nameOf);
        return (
          <div key={i} class="fix">
            <p>{label}</p>
            {p && <p class="note">{p.message.split('\n')[0]}</p>}
            {pending.some((c) => c.kind === 'delete' && canon(c.entry) === canon(e)) ? (
              <p class="note">Deleted when you save</p>
            ) : (
              <button type="button" class="toggle" onClick={() => onChange({ kind: 'delete', entry: e, label: `Delete: ${label}` })}>Delete</button>
            )}
          </div>
        );
      })}</div>
    </EditFold>
  );
}
