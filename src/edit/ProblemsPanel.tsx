import type { Problem } from '../../pipeline/problems';
import type { Boss, BossesFile } from '../data/schema';
import type { AddPrefill } from './EditBoard';

type Props = {
  problems: Problem[]; board: BossesFile; bosses: Boss[];
  onEdit: (b: Boss) => void; onAdd: (p?: AddPrefill) => void; onMatch: (raw: string) => void; onShowFixes: () => void;
};

export function ProblemsPanel({ problems, board, bosses, onEdit, onAdd, onMatch, onShowFixes }: Props) {
  if (!problems.length) return null;

  function action(p: Problem): { label: string; run: () => void } | null {
    const [kind, ...rest] = p.id.split(':');
    const arg = rest.join(':');
    if (kind === 'tba' || kind === 'tba-live') {
      const e = board.events.find((x) => x.id === arg);
      return { label: 'Add bosses', run: () => onAdd(e && { event: e.name, start: e.start, end: e.end }) };
    }
    if (kind === 'name') return { label: 'Match to a Pokémon', run: () => onMatch(arg) };
    if (kind === 'tier' || kind === 'record') return { label: 'Add a boss', run: () => onAdd() };
    if (kind === 'stats' || kind === 'sprite') {
      const b = bosses.find((x) => x.form === arg) ?? board.bosses.find((x) => x.form === arg);
      return b ? { label: 'Edit', run: () => onEdit(b) } : null;
    }
    return kind === 'override' ? { label: 'Show in your fixes', run: onShowFixes } : null;
  }

  return (
    <section class="box problems">
      <h4>Open problems ({problems.length})</h4>
      {problems.map((p) => {
        const [first, second] = p.message.split('\n');
        const a = action(p);
        return (
          <div key={p.id} class="problem">
            <p>{first}</p>
            {second && <p class="note">{second}</p>}
            {a && <button type="button" class="toggle" onClick={a.run}>{a.label}</button>}
          </div>
        );
      })}
    </section>
  );
}
