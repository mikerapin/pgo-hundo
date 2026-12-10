import type { Boss, BossesFile, EventKind, PgEvent, Tier } from '../src/data/schema.ts';
import { isWhen, parseWhen } from '../src/lib/time.ts';
import { bossCp } from './cp.ts';
import { parseName } from './normalize.ts';
import type { Parsed } from './normalize.ts';
import type { PokedexEntry } from './pokedex.ts';
import type { Problem } from './problems.ts';
import { weatherFor } from './weather.ts';

type Dex = Record<string, PokedexEntry>;
// Source records are untrusted: every field is checked before use.
type SdBoss = { name?: unknown; canBeShiny?: unknown } | null;
type Listed = { name: string; canBeShiny?: unknown };
type SdEvent = {
	eventID?: unknown;
	name?: unknown;
	eventType?: unknown;
	start?: unknown;
	end?: unknown;
	extraData?: { raidbattles?: { bosses?: unknown } } | null;
} | null;
type SdRaid = { name?: unknown; tier?: unknown; canBeShiny?: unknown } | null;
type Window = { start: string; end: string | null };

const isStr = (x: unknown): x is string => typeof x === 'string';

const FEATURED: EventKind[] = [
	'raid-day', 'shadow-raid-day', 'super-mega-raid-day', 'max-battle-day', 'max-battle-weekend', 'go-tour', 'go-fest', 'wild-area',
];

// Override events have no ScrapedDuck type, so their name stands in for one.
const typeFromName = (name: string) =>
	/Raid Hour/.test(name) ? 'raid-hour'
	: /Max Monday/.test(name) ? 'max-mondays'
	: /Raid Day/.test(name) ? 'raid-day'
	: /Max Battle/.test(name) ? 'max-battles'
	: /GO Tour/.test(name) ? 'pokemon-go-tour'
	: '';

// Types whose names may announce a global GO Fest or Wild Area; '' is an override event.
const BIG_DAY_TYPES = ['', 'event', 'pokemon-go-fest', 'pokemon-go-tour', 'max-battles'];

export function kindFor(name: string, eventType: string, multiDay: boolean): EventKind | null {
	if (BIG_DAY_TYPES.includes(eventType) && name.includes('Global')) {
		if (name.includes('GO Fest')) return 'go-fest';
		if (name.includes('Wild Area')) return 'wild-area';
	}
	switch (eventType || typeFromName(name)) {
		case 'raid-hour': return 'raid-hour';
		case 'max-mondays': return 'max-monday';
		case 'raid-day':
			return name.includes('Super Mega') ? 'super-mega-raid-day' : name.includes('Shadow') ? 'shadow-raid-day' : 'raid-day';
		case 'max-battles': return multiDay ? 'max-battle-weekend' : 'max-battle-day';
		case 'pokemon-go-tour': return name.includes('Global') ? 'go-tour' : 'other';
		case 'raid-battles':
		case 'event': return 'other';
		default: return null;
	}
}

export const isFeatured = (kind: EventKind): boolean => FEATURED.includes(kind);

export const slug = (s: string) => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function makeBoss(
	parsed: Parsed,
	opts: {
		battle: Boss['battle'];
		tier: Tier;
		start: string;
		end: string | null;
		eventIds: string[];
		shiny: boolean;
		blockId?: string | null;
		region?: string | null;
	},
	dex: Dex,
): Boss {
	const { key, catchKey, shadow, max, costume } = parsed;
	const e = dex[key];
	const catchName = dex[catchKey].name;
	const prefix = (shadow ? 'Shadow ' : '') + (max === 'dynamax' ? 'Dynamax ' : max === 'gigantamax' ? 'Gigantamax ' : '');
	return {
		id: `${opts.battle}:${opts.tier}:${shadow ? 'SHADOW_' : ''}${key}${costume ? `:${slug(costume)}` : ''}:${opts.start}`,
		battle: opts.battle,
		tier: opts.tier,
		shadow,
		max,
		form: key,
		catchForm: catchKey,
		name: prefix + e.name,
		catchName: catchName === e.name ? null : catchName,
		sprite: e.sprite,
		shiny: opts.shiny,
		weather: weatherFor(e.catchTypes),
		cp: bossCp(e.catchStats, {
			floor: opts.tier === 'super-mega' ? null : shadow ? 6 : 10,
			boosted: opts.battle !== 'max',
		}),
		start: opts.start,
		end: opts.end,
		source: 'auto',
		eventIds: [...opts.eventIds],
		blockId: opts.blockId ?? null,
		region: opts.region ?? null,
		costume,
	};
}

// "2026-12-02T06:00:00.000" → "2026-12-02T06:00"; a time ending in Z keeps the Z. Anything else gives "".
const sdTime = (s: unknown) => (isStr(s) ? s.slice(0, 16) + (s.endsWith('Z') ? 'Z' : '') : '');
const ms = (s: string | null) => (s === null ? Infinity : parseWhen(s).getTime());
export const overlaps = (a: Window, b: Window) => ms(a.start) < ms(b.end) && ms(b.start) < ms(a.end);

// Date arithmetic on "YYYY-MM-DD" strings, so no zone applies.
const shiftDay = (date: string, n: number) => {
	const [y, m, d] = date.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
/** The day of a window's last minute: an end at 00:00 belongs to the day before. */
export const lastDay = (end: string) => {
	const [d, t] = end.split('T');
	return t.startsWith('00:00') ? shiftDay(d, -1) : d;
};

/** A window that crosses midnight with daily hours becomes one window per day. */
export function perDay(id: string, start: string, end: string): { id: string; start: string; end: string }[] {
	const [sd, st] = start.split('T');
	const et = end.split('T')[1];
	const ed = lastDay(end);
	if (ed <= sd || et <= st) return [{ id, start, end }];
	const out = [];
	for (let i = 0; ; i++) {
		const day = shiftDay(sd, i);
		out.push({ id: `${id}-${day}`, start: `${day}T${st}`, end: `${day}T${et}` });
		if (day >= ed) return out;
	}
}

const RAID_TIER = new Map<string, Tier>([['1-Star Raids', 1], ['3-Star Raids', 3], ['5-Star Raids', 5], ['Mega Raids', 'mega']]);
const raidTier = (label: unknown): Tier | null =>
	!isStr(label) ? null : label.includes('Super Mega') ? 'super-mega' : RAID_TIER.get(label) ?? null;

const eventTier = (name: string): Tier | null =>
	/5-star/i.test(name) ? 5
	: name.includes('Super Mega') ? 'super-mega'
	: name.includes('Mega') ? 'mega'
	: name.includes('Primal') ? 'primal'
	: name.includes('Shadow') ? 5
	: null;

export function buildBoard(
	eventsRaw: unknown,
	raidsRaw: unknown,
	dex: Dex,
	aliases: Record<string, string>,
	prev: BossesFile | null,
	now: Date,
): { bosses: Boss[]; events: PgEvent[]; problems: Problem[] } {
	const problems = new Map<string, Problem>();
	const open = (id: string, message: string) => problems.set(id, { id, message });
	const noMatch = (raw: string) =>
		open(`name:${raw}`, `Couldn't match "${raw}" to a Pokémon, so it's missing from the site.\nFix at a computer: add an alias in data/overrides.json.`);
	const parse = (raw: string) => {
		const p = parseName(raw, dex, aliases);
		if (!p) noMatch(raw);
		return p;
	};
	const noTier = (raw: string) =>
		open(`tier:${raw}`, `Couldn't tell which raid tier "${raw}" is, so it's missing from the site.\nFix at a computer: add it with an override in data/overrides.json.`);

	const bosses = new Map<string, Boss>();
	const add = (b: Boss) => {
		const had = bosses.get(b.id);
		if (!had) bosses.set(b.id, b);
		else for (const id of b.eventIds) if (!had.eventIds.includes(id)) had.eventIds.push(id);
	};
	/** Adds the event to every boss `like` picks whose window overlaps `w`; false when there is none. */
	const attach = (id: string, w: Window, like: (b: Boss) => boolean) => {
		const hits = [...bosses.values()].filter((b) => like(b) && overlaps(b, w));
		for (const b of hits) if (!b.eventIds.includes(id)) b.eventIds.push(id);
		return hits.length > 0;
	};

	const raids = (raidsRaw as SdRaid[]).flatMap((r) => {
		if (!isStr(r?.name)) return [];
		const p = parse(r.name);
		return p ? [{ p, raw: r.name, tier: raidTier(r.tier), shiny: r.canBeShiny === true }] : [];
	});
	const raidFor = (key: string, shadow: boolean) => raids.find((r) => r.p.key === key && r.p.shadow === shadow);

	// Events. Their listed bosses wait until every window is known.
	const events: PgEvent[] = [];
	const listings: { w: { id: string; start: string; end: string }; name: string; listed: Listed[] }[] = [];
	for (const [i, e] of (eventsRaw as SdEvent[]).entries()) {
		const start = sdTime(e?.start);
		const end = sdTime(e?.end);
		if (!isStr(e?.eventID) || !isStr(e.name) || !isStr(e.eventType) || !isWhen(start) || !isWhen(end) || ms(end) <= ms(start)) {
			// ScrapedDuck nulls both dates on some past events; only one that lists bosses is worth a look.
			const listed = e?.extraData?.raidbattles?.bosses;
			if (e?.start === null && e.end === null && !(Array.isArray(listed) && listed.length > 0)) continue;
			const id = isStr(e?.eventID) ? e.eventID : isStr(e?.name) ? e.name : `#${i}`;
			const label = isStr(e?.name) ? e.name : id;
			open(
				`record:${id}`,
				`Skipped a ScrapedDuck event with unusable data ("${label}"), so it's missing from the site.\nFix at a computer if it matters: add it in data/overrides.json.`,
			);
			continue;
		}
		const { eventID, name, eventType } = e;
		const raw = e.extraData?.raidbattles?.bosses;
		// In-person tours, GO Fests, and Wild Areas: their raids aren't open to every player.
		const inPerson = (eventType === 'pokemon-go-tour' || eventType === 'pokemon-go-fest' || name.includes('GO Fest') || name.includes('Wild Area'))
			&& !name.includes('Global');
		const listed = inPerson || !Array.isArray(raw) ? [] : (raw as SdBoss[]).filter((b): b is Listed => isStr(b?.name));
		const kind = kindFor(name, eventType, lastDay(end) !== start.slice(0, 10)) ?? (listed.length ? 'other' : null);
		if (!kind) continue;
		const featured = isFeatured(kind);
		for (const w of featured ? perDay(eventID, start, end) : [{ id: eventID, start, end }]) {
			events.push({ id: w.id, name, kind, start: w.start, end: w.end, featured, blocks: [] });
			if (listed.length) listings.push({ w, name, listed });
		}
	}

	// Dated bosses, longest window first: a raid day inside a rotation joins the rotation's boss.
	listings.sort((a, b) => ms(b.w.end) - ms(b.w.start) - (ms(a.w.end) - ms(a.w.start)));
	for (const { w, name, listed } of listings) {
		for (const sb of listed) {
			const p = parse(sb.name);
			if (!p) continue;
			const shadow = p.shadow || name.includes('Shadow');
			const match = raidFor(p.key, shadow);
			const tier = match?.tier ?? eventTier(name);
			if (tier === null) {
				noTier(sb.name);
				continue;
			}
			const battle = p.max ? 'max' : 'raid';
			const same = (b: Boss) =>
				b.battle === battle && b.form === p.key && b.tier === tier && b.shadow === shadow && b.costume === p.costume;
			if (attach(w.id, w, same)) continue;
			const shiny = match ? match.shiny : sb.canBeShiny === true;
			add(makeBoss({ ...p, shadow }, { battle, tier, start: w.start, end: w.end, eventIds: [w.id], shiny }, dex));
		}
	}

	// Undated bosses: listed in raids.json, with no dated boss of the same key, tier, and shadow that has started.
	// An ended window still counts: raids.json lags a rotation change, and the dated window is the better source.
	const started = [...bosses.values()].filter((b) => ms(b.start) <= now.getTime());
	const startedAt = now.toISOString().slice(0, 16) + 'Z';
	for (const r of raids) {
		const { p, tier } = r;
		if (tier === null) {
			noTier(r.raw);
			continue;
		}
		if (started.some((b) => b.form === p.key && b.tier === tier && b.shadow === p.shadow)) continue;
		// Not matched on tier, so an override that edits the tier keeps the start and id.
		const was = prev?.bosses.find(
			(b) => b.end === null && b.battle === 'raid' && b.form === p.key && b.shadow === p.shadow && b.costume === p.costume,
		);
		add(makeBoss(p, { battle: 'raid', tier, start: was?.start ?? startedAt, end: null, eventIds: [], shiny: r.shiny }, dex));
	}

	// Bosses named only in Raid Hour and Max Monday titles.
	for (const t of events) {
		if (t.kind === 'max-monday') {
			const m = t.name.match(/^(Dynamax .+) during Max Monday$/);
			if (!m) noMatch(t.name);
			const p = m && parse(m[1]);
			if (p) add(makeBoss(p, { battle: 'max', tier: 1, start: t.start, end: t.end, eventIds: [t.id], shiny: false }, dex));
		}
		if (t.kind !== 'raid-hour') continue;
		const at = t.name.indexOf(' Raid Hour');
		if (at <= 0) {
			noMatch(t.name);
			continue;
		}
		for (const raw of t.name.slice(0, at).split(/,\s*(?:and\s+)?|\s+and\s+/)) {
			const p = parse(raw);
			if (!p) continue;
			// A live (undated) boss or a dated one overlapping the hour takes the event; otherwise the hour gets its own boss.
			if (attach(t.id, t, (b) => b.battle === 'raid' && b.form === p.key && b.shadow === p.shadow)) continue;
			const shiny = raidFor(p.key, p.shadow)?.shiny ?? false;
			add(makeBoss(p, { battle: 'raid', tier: 5, start: t.start, end: t.end, eventIds: [t.id], shiny }, dex));
		}
	}

	const list = [...bosses.values()];
	const used = new Set(list.flatMap((b) => b.eventIds));
	return {
		bosses: list,
		// An `other` event shows only with its bosses.
		events: events.filter((e) => e.kind !== 'other' || used.has(e.id)),
		problems: [...problems.values()],
	};
}
