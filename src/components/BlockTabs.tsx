import { useEffect, useRef } from 'preact/hooks';
import type { View } from '../lib/view';

type Tabs = NonNullable<View['tabs']>;

export function BlockTabs({ tabs, selected, onSelect }: { tabs: Tabs; selected: string; onSelect: (id: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  // Centers the pressed tab by scrolling the row only; scrollIntoView could scroll the page too.
  // offsetLeft counts from the row because style.css makes .tabs position: relative.
  useEffect(() => {
    const r = row.current;
    const t = r?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (r && t) r.scrollLeft = t.offsetLeft - (r.clientWidth - t.offsetWidth) / 2;
  }, [selected]);
  return (
    <div class="blocks">
      <div class="lab">{tabs.label}</div>
      <div class="tabs" ref={row}>
        {tabs.items.map((t) => (
          <button
            type="button"
            class="tab"
            key={t.id}
            aria-pressed={t.id === selected}
            data-state={t.state}
            onClick={() => onSelect(t.id)}
          >
            {t.label}
            <span class="t digits">{t.time}</span>
            {t.id === tabs.liveId && <span class="nowtag">Now</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
