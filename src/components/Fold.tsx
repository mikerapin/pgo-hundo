import { useLayoutEffect, useRef } from 'preact/hooks';
import type { FoldView } from '../lib/view';
import { SectionView } from './SectionView';

// style.css hides the default marker and shows .show or .hide by [open].
// A search match opens the fold. Otherwise the user's open or closed state stands, so clearing a search closes nothing.
export function Fold({ fold }: { fold: FoldView }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    if (fold.open) ref.current!.open = true;
  }, [fold.open]);
  return (
    <details class="fold" ref={ref}>
      <summary>
        <span class="what">
          {fold.what}
          <span class="when digits">{fold.when}</span>
        </span>
        <span class="pill">
          <span class="show">Show</span>
          <span class="hide">Hide</span>
        </span>
      </summary>
      <div class="inner">
        {/* Only an event's fold can be empty: the main folds exist only with bosses, and search drops empty ones. */}
        {fold.sections.length
          ? fold.sections.map((s) => <SectionView key={s.id} section={s} />)
          : <p class="note">Full details not announced yet.</p>}
      </div>
    </details>
  );
}
