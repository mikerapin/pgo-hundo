import type { ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';
import { spriteUrl, Weathers } from '../components/BossBox';
import type { Boss } from '../data/schema';
import { fmtDayTime, fmtSpan, parseWhen, sameLocalDay } from '../lib/time';
import { title } from '../lib/view';

export type Flags = { fix: boolean; check: boolean; changed: boolean };

function when(b: Boss): string {
  if (b.end === null) return 'Rotation';
  const s = parseWhen(b.start);
  const e = parseWhen(b.end);
  return sameLocalDay(s, e) ? fmtSpan(s, e) : `${fmtDayTime(s)} to ${fmtDayTime(e)}`;
}

export function EditRow({ boss: b, flags, onEdit }: { boss: Boss; flags: Flags; onEdit: (b: Boss) => void }) {
  const nameId = useId();
  return (
    <div class="box compact erow" data-boss-id={b.id} role="group" aria-labelledby={nameId}>
      <div class="crow">
        <img class="spr" width={48} height={48} src={spriteUrl(b)} alt="" style={{ imageRendering: 'pixelated' }} />
        <div class="cmain">
          <div class="cname">
            <span class="nm" id={nameId}>{b.name}</span>
            <span class="tag">{title(b)}</span>
            <span class="tag">{when(b)}</span>
          </div>
          <div class="cnums">
            <div><span class="vh">Hundo </span><span class="num">{b.cp.max}</span></div>
            <div>
              <span class="vh">Weather </span>
              {b.battle === 'max' ? <span class="nob">No boost</span> : <><span class="num w">{b.cp.boostedMax}</span><div><Weathers boss={b} /></div></>}
            </div>
          </div>
        </div>
      </div>
      <div class="chips">
        <span class={`chip ${flags.fix ? 'chip-fix' : 'chip-src'}`}>{flags.fix ? 'Your fix' : 'From source'}</span>
        {flags.check && <span class="chip chip-check">⚠ Check</span>}
        {flags.changed && <span class="chip chip-fix">Changed</span>}
        <button type="button" class="toggle" onClick={() => onEdit(b)}>Edit</button>
      </div>
    </div>
  );
}

export function EditFold({ what, when: w, open, onToggle, children }: {
  what: string; when: string; open?: boolean; onToggle?: (open: boolean) => void; children: ComponentChildren;
}) {
  return (
    <details class="box fold" open={open} onToggle={onToggle && ((e) => onToggle((e.currentTarget as HTMLDetailsElement).open))}>
      <summary>
        <span class="what">{what}<span class="when digits">{w}</span></span>
        <span class="pill"><span class="show">Show</span><span class="hide">Hide</span></span>
      </summary>
      <div class="inner">{children}</div>
    </details>
  );
}
