import type { Section } from '../lib/view';
import { BossBox } from './BossBox';
import { CompactList } from './CompactList';

export function SectionView({ section }: { section: Section }) {
  return (
    <section>
      <h4 id={section.id}>
        {section.title}
        {section.span && <span class="span"> {section.span}</span>}
      </h4>
      {section.compact ? (
        <CompactList bosses={section.bosses} />
      ) : (
        section.bosses.map((b) => <BossBox key={b.id} boss={b} />)
      )}
    </section>
  );
}
