import { useEffect, useRef } from 'preact/hooks';
import type { View } from '../lib/view';

type Tabs = NonNullable<View['tabs']>;

export function BlockTabs({ tabs, selected, onSelect }: { tabs: Tabs; selected: string; onSelect: (id: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    row.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, []);
  return (
    <div class="blocks">
      <div class="lab">{tabs.label}</div>
      <div class="tabs" ref={row}>
        {tabs.items.map((t) => (
          <button type="button" class="tab" key={t.id} aria-pressed={t.id === selected} onClick={() => onSelect(t.id)}>
            {t.label}
            <span class="t digits">{t.time}</span>
            {t.id === tabs.liveId && <span class="nowtag">Now</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
