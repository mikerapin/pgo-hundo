import { useRef, useState } from 'preact/hooks';
import type { Change } from './changes';

type Props = { pending: Change[]; onUndo: (i: number) => void; onSave: () => Promise<void> };

const plural = (n: number) => `${n} ${n === 1 ? 'change' : 'changes'}`;

export function Review({ pending, onUndo, onSave }: Props) {
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const busy = useRef(false); // set at once; the disabled state only lands on the next render

  async function save() {
    if (busy.current) return;
    busy.current = true;
    setRunning(true);
    try {
      await onSave();
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }

  return (
    <section class="review box" aria-label="Unsaved changes">
      <p class="note">{plural(pending.length)} not saved</p>
      {open && (
        <ul class="review-list">
          {pending.map((c, i) => (
            <li key={i}>
              <span>{c.label}</span>
              <button type="button" class="toggle" disabled={running} onClick={() => onUndo(i)}>Undo</button>
            </li>
          ))}
        </ul>
      )}
      <div class="actions">
        <button type="button" class="toggle" aria-expanded={open} onClick={() => setOpen(!open)}>Review</button>
        <button type="button" class="gate-go" disabled={running} onClick={() => void save()}>
          {running ? 'Saving…' : `Save ${plural(pending.length)}`}
        </button>
      </div>
    </section>
  );
}
