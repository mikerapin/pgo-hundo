import type { FoldView } from '../lib/view';
import { SectionView } from './SectionView';

// Task 7's CSS hides the default marker and shows .show or .hide by [open].
export function Fold({ fold }: { fold: FoldView }) {
  return (
    <details class="fold" open={fold.open}>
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
        {fold.sections.map((s) => (
          <SectionView key={s.id} section={s} />
        ))}
      </div>
    </details>
  );
}
