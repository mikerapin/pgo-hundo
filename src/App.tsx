import type { ComponentChildren } from 'preact';
import { useEffect, useErrorBoundary, useMemo, useState } from 'preact/hooks';
import { BlockTabs } from './components/BlockTabs';
import { Fold } from './components/Fold';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { JumpButtons } from './components/JumpButtons';
import { NowBox } from './components/NowBox';
import { SectionView } from './components/SectionView';
import { StaleBanner } from './components/StaleBanner';
import { dataUrl } from './lib/data';
import { useBosses, useNow } from './lib/hooks';
import { initialFont, saveFont, type Font } from './lib/font';
import { initialTheme, saveTheme, type Theme } from './lib/theme';
import { clockOffset } from './lib/time';
import { blockPreview, buildView, filterView, jumpFor, type Section, type View } from './lib/view';

export const LoadError = () => (
  <div class="box now" role="alert">
    Couldn't load raid data. Check your connection, then reload the page.
  </div>
);

// A render that throws shows the load error instead of a blank page.
export function Boundary({ children }: { children: ComponentChildren }) {
  const [error] = useErrorBoundary((e) => console.error('Render failed', e));
  return error ? <div class="app"><LoadError /></div> : <>{children}</>;
}

// Swaps the live block's sections for a picked block's. With no live block, the preview goes first.
function withBlock(view: View, preview: Section[]): View {
  const at = Math.max(0, view.sections.findIndex((s) => s.blockId));
  const rest = view.sections.filter((s) => !s.blockId);
  const sections = [...rest.slice(0, at), ...preview, ...rest.slice(at)];
  return { ...view, sections, jump: jumpFor(sections) };
}

export function App() {
  const [url] = useState(() => dataUrl(location.search, import.meta.env.BASE_URL));
  const [offset] = useState(() => clockOffset(location.search, new Date()));
  const { data, error } = useBosses(url);
  const now = useNow(offset);
  // The head script in index.html has already applied the saved or system theme, and the saved font.
  const [theme, setTheme] = useState<Theme>(() =>
    initialTheme(document.documentElement.dataset.theme ?? null, matchMedia('(prefers-color-scheme: dark)').matches),
  );
  const [font, setFont] = useState<Font>(() => initialFont(document.documentElement.dataset.font ?? null));
  const [query, setQuery] = useState('');
  // null follows the live block, so the pressed tab moves by itself at a block boundary.
  const [picked, setPicked] = useState<string | null>(null);

  const base = useMemo(() => data && buildView(data, now), [data, now]);
  const tabs = base?.tabs ?? null;
  // A pick counts only while it names a tab that isn't live; once its block goes live, follow the live block again.
  const sel = picked !== tabs?.liveId && tabs?.items.some((t) => t.id === picked) ? picked : null;
  useEffect(() => {
    if (picked !== sel) setPicked(null);
  }, [picked, sel]);

  const toggle = () => {
    const t = theme === 'dark' ? 'light' : 'dark';
    saveTheme(t);
    setTheme(t);
  };
  const switchFont = () => {
    const f = font === 'clean' ? 'digital' : 'clean';
    saveFont(f);
    setFont(f);
  };

  let view = base;
  let status: string | null = null;
  if (data && base && tabs && sel && sel !== tabs.liveId) {
    const preview = blockPreview(data, tabs.eventId, sel, now);
    view = withBlock(base, preview.sections);
    status = preview.status;
  }
  view = view && filterView(view, query);
  const q = query.trim();
  const noMatch = q !== '' && !!view && !view.sections.length && !view.folds.length && !view.tomorrow && !view.comingUp.length;
  // The status line sits above the first preview section, or at the top if the block has no bosses.
  const statusAt = Math.max(0, view?.sections.findIndex((s) => s.id.startsWith('preview-')) ?? 0);
  const section = (s: Section) => <SectionView key={s.id} section={s} />;

  return (
    <div class="app">
      {view?.stale && <StaleBanner updatedAt={view.updatedAt} />}
      <Header now={now} theme={theme} onToggle={toggle} font={font} onFont={switchFont} />
      {!view ? (
        error ? <LoadError /> : <p class="note" role="status">Loading raid data.</p>
      ) : (
        <>
          <main>
            <input
              class="box search"
              type="search"
              placeholder="Search..."
              aria-label="Search bosses"
              value={query}
              onInput={(e) => {
                const v = e.currentTarget.value;
                setQuery(v);
                // A search covers every block, so a picked block's status would sit over unrelated bosses.
                if (v.trim()) setPicked(null);
              }}
            />
            {view.empty ? <div class="box now">Nothing is live right now.</div> : <NowBox banner={view.banner} />}
            {view.jump.length > 0 && <JumpButtons jump={view.jump} />}
            {view.tabs && (
              <BlockTabs
                tabs={view.tabs}
                selected={sel ?? view.tabs.liveId ?? ''}
                onSelect={(id) => {
                  setQuery('');
                  setPicked(id === tabs?.liveId ? null : id);
                }}
              />
            )}
            {noMatch && <p class="note">No bosses match "{q}".</p>}
            {/* style.css flows these sections into columns on wide screens. */}
            <div class="sections">
              {view.sections.slice(0, statusAt).map(section)}
              {status && <p class="note">{status}</p>}
              {view.sections.slice(statusAt).map(section)}
            </div>
            {view.folds.map((f) => <Fold key={f.id} fold={f} />)}
            {view.tomorrow && (
              <>
                <h4>Tomorrow</h4>
                <Fold fold={view.tomorrow} />
              </>
            )}
            {view.comingUp.length > 0 && (
              <>
                <h4>Coming up</h4>
                {view.comingUp.map((f) => <Fold key={f.id} fold={f} />)}
              </>
            )}
          </main>
          <Footer updatedAt={view.updatedAt} />
        </>
      )}
    </div>
  );
}
