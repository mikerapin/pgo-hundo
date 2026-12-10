import type { Block, Boss, BossesFile, PgEvent } from '../data/schema';
import { addLocalDays, fmtClock, fmtDay, fmtDayTime, fmtSpan, fmtWeekday, isLive, parseWhen, sameLocalDay } from './time';

export type Section = { id: string; title: string; span: string | null; bosses: Boss[]; compact: boolean; blockId: string | null };
export type FoldView = { id: string; what: string; when: string; sections: Section[]; open?: true };
export type BlockTab = { id: string; label: string; time: string; state: 'past' | 'now' | 'future' };
export type Banner =
  | { kind: 'featured'; event: string; focus: string; until: string }
  // tba: a featured event that has no bosses yet.
  | { kind: 'event'; event: string; until: string; tba?: true }
  | { kind: 'rotation'; at: string }
  | { kind: 'none' };
export type View = {
  banner: Banner; tabs: { eventId: string; label: string; liveId: string | null; items: BlockTab[] } | null;
  jump: { sectionId: string; label: string }[]; sections: Section[]; folds: FoldView[];
  // The featured event's blocks that aren't live. Only search shows them, as folds.
  blockFolds: FoldView[];
  tomorrow: FoldView | null; comingUp: FoldView[]; stale: boolean; empty: boolean; updatedAt: Date;
};

type Draft = Omit<Section, 'id'>;
type Main = Pick<View, 'banner' | 'tabs' | 'jump' | 'sections' | 'folds' | 'blockFolds'>;

const ORDER = [
  '5-star raid', 'Elite raid', 'Mega raid', 'Super Mega raid', 'Primal raid', 'Shadow 5-star raid',
  '3-star raid', 'Shadow 3-star raid', '1-star raid', 'Shadow 1-star raid',
  'Gigantamax, 6-star', 'Dynamax, 5-star', 'Dynamax, 3-star', 'Dynamax, 2-star', 'Dynamax, 1-star',
];
const TIER_NAME: Record<string, string> = { mega: 'Mega', 'super-mega': 'Super Mega', primal: 'Primal', elite: 'Elite' };
const STALE_MS = 48 * 3600_000;

export function title(b: Boss): string {
  if (b.battle === 'max') return `${b.tier === 6 ? 'Gigantamax' : 'Dynamax'}, ${b.tier}-star`;
  return `${b.shadow ? 'Shadow ' : ''}${TIER_NAME[b.tier] ?? `${b.tier}-star`} raid`;
}

// Titles outside ORDER (no such boss today) sort last rather than vanish.
function rank(t: string): number {
  const i = ORDER.indexOf(t);
  return i < 0 ? ORDER.length : i;
}
const isCompact = (bosses: Boss[]) => bosses.length > 4;
const draft = (heading: string, span: string | null, bosses: Boss[], blockId: string | null = null): Draft =>
  ({ title: heading, span, bosses, compact: isCompact(bosses), blockId });

// Normal order: one section per battle, tier, and shadow; bosses keep file order.
function byTier(bosses: Boss[], span: string | null = null, blockId: string | null = null): Draft[] {
  const groups = new Map<string, Boss[]>();
  for (const b of bosses) {
    const t = title(b);
    const g = groups.get(t);
    if (g) g.push(b);
    else groups.set(t, [b]);
  }
  return [...groups].sort(([a], [b]) => rank(a) - rank(b)).map(([t, bs]) => draft(t, span, bs, blockId));
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// A live block's section can share a title with an all-day one, so repeats get -2, -3.
function withIds(container: string, drafts: Draft[]): Section[] {
  const seen = new Map<string, number>();
  return drafts.map((d) => {
    const base = `${container}-${slug(d.title)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { id: n > 1 ? `${base}-${n}` : base, ...d };
  });
}

const spanOf = (w: { start: string; end: string }) => fmtSpan(parseWhen(w.start), parseWhen(w.end));
const count = (n: number) => (n === 1 ? '1 boss' : `${n} bosses`);
const total = (ss: Section[]) => ss.reduce((n, s) => n + s.bosses.length, 0);
const joinNames = (bs: Boss[]) => bs.map((b) => b.name).join(' and ');
const eventBosses = (data: BossesFile, e: PgEvent) => data.bosses.filter((b) => b.eventIds.includes(e.id));
const byStart = (a: { start: string }, b: { start: string }) => parseWhen(a.start).getTime() - parseWhen(b.start).getTime();

const blockDrafts = (data: BossesFile, eventId: string, bl: Block): Draft[] =>
  byTier(data.bosses.filter((b) => b.blockId === bl.id && b.eventIds.includes(eventId)), spanOf(bl), bl.id);

// A whole event day: the bosses outside any block, then each block's bosses with its hours.
const dayDrafts = (data: BossesFile, e: PgEvent): Draft[] => [
  ...byTier(eventBosses(data, e).filter((b) => !b.blockId), e.blocks.length ? 'all day' : null),
  ...[...e.blocks].sort(byStart).flatMap((bl) => blockDrafts(data, e.id, bl)),
];

// null while the block is live.
function blockStatus(bl: Block, now: Date): { when: string; note: string } | null {
  const start = parseWhen(bl.start);
  const end = parseWhen(bl.end);
  return now < start ? { when: `Starts at ${fmtClock(start)}`, note: 'Not live yet.' }
    : now >= end ? { when: `Ended at ${fmtClock(end)}`, note: 'No longer live.' }
      : null;
}

export function jumpFor(sections: Section[]): View['jump'] {
  const out: View['jump'] = [];
  for (const s of sections) {
    const label = s.title.startsWith('Shadow') ? 'Shadow' : s.title.replace(/ raid$|,.*$/, '');
    if (!out.some((j) => j.label === label)) out.push({ sectionId: s.id, label });
  }
  return out;
}

function featuredMain(data: BossesFile, ev: PgEvent, live: Boss[], now: Date): Main {
  const inEvent = live.filter((b) => b.eventIds.includes(ev.id));
  const outside = live.filter((b) => !b.eventIds.includes(ev.id));
  const block = ev.blocks.find((bl) => isLive(bl, now));
  const blockBosses = block ? inEvent.filter((b) => b.blockId === block.id) : [];
  const headline = inEvent.filter((b) => !b.blockId && (b.tier === 'super-mega' || b.battle === 'max'));
  const sections = withIds('main', [
    ...byTier(headline, 'all day'),
    ...(block ? byTier(blockBosses, spanOf(block), block.id) : []),
    ...byTier(inEvent.filter((b) => !b.blockId && !headline.includes(b)), 'all day'),
  ]);

  const hasRaids = eventBosses(data, ev).some((b) => b.battle === 'raid');
  const fold = (id: string, what: string, bs: Boss[]): FoldView[] =>
    bs.length ? [{ id, what, when: count(bs.length), sections: withIds(`fold-${id}`, byTier(bs)) }] : [];

  // Same blockBosses as the block's sections, so the banner can't name a boss the list doesn't show.
  const pick = block ? blockBosses : (sections[0]?.bosses ?? []);
  const focus = !pick.length ? (block?.name ?? ev.name)
    : pick.length > 2 && block?.name ? block.name
      : joinNames(pick);

  const tabs = ev.blocks.length >= 2
    ? {
      eventId: ev.id,
      label: `Schedule, ${fmtWeekday(parseWhen(ev.start), 'long')}`,
      liveId: block?.id ?? null,
      items: ev.blocks.map((bl): BlockTab => ({
        id: bl.id,
        label: bl.name ?? spanOf(bl),
        time: spanOf(bl),
        state: isLive(bl, now) ? 'now' : parseWhen(bl.end) <= now ? 'past' : 'future',
      })),
    }
    : null;

  return {
    banner: { kind: 'featured', event: ev.name, focus, until: fmtClock(parseWhen((block ?? ev).end)) },
    tabs,
    jump: tabs ? jumpFor(sections) : [],
    sections,
    blockFolds: ev.blocks.flatMap((bl) => {
      const st = blockStatus(bl, now);
      return st ? [{ id: bl.id, what: bl.name ?? spanOf(bl), when: st.when, sections: withIds(`fold-${bl.id}`, blockDrafts(data, ev.id, bl)) }] : [];
    }),
    folds: [
      ...fold('raids', hasRaids ? 'Other raids' : 'Raids', outside.filter((b) => b.battle === 'raid')),
      ...fold('max', 'Max Battles', outside.filter((b) => b.battle === 'max')),
    ],
  };
}

function plainMain(data: BossesFile, live: Boss[], now: Date): Main {
  const quiet = { tabs: null, jump: [], folds: [], blockFolds: [] };
  const ev = data.events.find((e) => (e.kind === 'raid-hour' || e.kind === 'max-monday') && isLive(e, now));
  if (ev) {
    const inEvent = live.filter((b) => b.eventIds.includes(ev.id));
    return {
      ...quiet,
      banner: { kind: 'event', event: ev.name, until: fmtClock(parseWhen(ev.end)) },
      sections: withIds('main', [draft(ev.name, spanOf(ev), inEvent), ...byTier(live.filter((b) => !inEvent.includes(b)))]),
    };
  }
  const ends = live.flatMap((b) => (b.end ? [parseWhen(b.end).getTime()] : []));
  return {
    ...quiet,
    banner: ends.length ? { kind: 'rotation', at: fmtDayTime(new Date(Math.min(...ends))) } : { kind: 'none' },
    sections: withIds('main', byTier(live)),
  };
}

export function buildView(data: BossesFile, now: Date): View {
  const live = data.bosses.filter((b) => isLive(b, now));
  const updatedAt = parseWhen(data.updatedAt);
  const liveFeatured = data.events.filter((e) => e.featured && isLive(e, now));
  // A featured event with no bosses yet would empty the main column and fold the raids away, so the page stays
  // normal and only the banner names the event.
  const featured = liveFeatured.find((e) => data.bosses.some((b) => b.eventIds.includes(e.id)));
  const tba = featured ? null : liveFeatured[0];
  const main = featured ? featuredMain(data, featured, live, now) : plainMain(data, live, now);
  if (tba) main.banner = { kind: 'event', event: tba.name, until: fmtClock(parseWhen(tba.end)), tba: true };
  const next = featured && data.events.find(
    (e) => e.featured && e.name === featured.name && sameLocalDay(parseWhen(e.start), addLocalDays(now, 1)),
  );
  const horizon = addLocalDays(now, 14);

  return {
    ...main,
    tomorrow: next
      ? {
        id: 'tomorrow',
        what: `${next.name}, ${fmtWeekday(parseWhen(next.start), 'long')}`,
        when: `${fmtDay(parseWhen(next.start))}, ${spanOf(next)}`,
        sections: withIds('tomorrow', dayDrafts(data, next)),
      }
      : null,
    comingUp: data.events
      .filter((e) => e !== next && now < parseWhen(e.start) && parseWhen(e.start) <= horizon)
      .sort(byStart)
      .map((e) => {
        const bs = eventBosses(data, e);
        const start = parseWhen(e.start);
        const end = parseWhen(e.end);
        return {
          id: e.id,
          what: bs.length === 1 ? `${e.name}: ${bs[0].name}` : e.name,
          when: sameLocalDay(start, end) ? `${fmtDay(start)}, ${fmtClock(start)} to ${fmtClock(end)}` : `${fmtDayTime(start)} to ${fmtDayTime(end)}`,
          sections: withIds(`soon-${e.id}`, dayDrafts(data, e)),
        };
      }),
    stale: now.getTime() - updatedAt.getTime() > STALE_MS,
    empty: live.length === 0,
    updatedAt,
  };
}

export function blockPreview(
  data: BossesFile, eventId: string, blockId: string, now: Date,
): { status: string | null; sections: Section[] } {
  const block = data.events.find((e) => e.id === eventId)?.blocks.find((b) => b.id === blockId);
  if (!block) return { status: null, sections: [] };
  const st = blockStatus(block, now);
  return { status: st && `${st.when}. ${st.note}`, sections: withIds('preview', blockDrafts(data, eventId, block)) };
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function filterView(view: View, query: string): View {
  const q = plain(query.trim());
  if (!q) return view;
  const hit = (b: Boss) => plain(b.name).includes(q) || (b.catchName !== null && plain(b.catchName).includes(q));
  const keep = (ss: Section[]): Section[] => ss.flatMap((s) => {
    const bosses = s.bosses.filter(hit);
    return bosses.length ? [{ ...s, bosses, compact: isCompact(bosses) }] : [];
  });
  const open = (f: FoldView): FoldView[] => {
    const sections = keep(f.sections);
    return sections.length ? [{ ...f, sections, open: true }] : [];
  };
  const sections = keep(view.sections);
  return {
    ...view,
    sections,
    jump: view.tabs ? jumpFor(sections) : [],
    // A main fold's `when` is its boss count; a block's `when` is its status, and a tomorrow or coming-up `when` is a date.
    folds: [...view.blockFolds.flatMap(open), ...view.folds.flatMap(open).map((f) => ({ ...f, when: count(total(f.sections)) }))],
    tomorrow: view.tomorrow ? (open(view.tomorrow)[0] ?? null) : null,
    comingUp: view.comingUp.flatMap(open),
  };
}
