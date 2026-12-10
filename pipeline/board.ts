import type { Boss, BossesFile, EventKind, PgEvent, Tier } from '../src/data/schema.ts';
import { parseWhen } from '../src/lib/time.ts';
import { bossCp } from './cp.ts';
import { parseName } from './normalize.ts';
import type { Parsed } from './normalize.ts';
import type { PokedexEntry } from './pokedex.ts';
import type { Problem } from './problems.ts';
import { weatherFor } from './weather.ts';

type Dex = Record<string, PokedexEntry>;
type SdBoss = { name: string; canBeShiny?: boolean };
type SdEvent = {
	eventID: string;
	name: string;
	eventType: string;
	start: string;
	end: string;
	extraData?: { raidbattles?: { bosses?: SdBoss[] } } | null;
};
type SdRaid = { name: string; tier: string; canBeShiny?: boolean };
type Window = { start: string; end: string | null };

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

export function kindFor(name: string, eventType: string, multiDay: boolean): EventKind | null {
	if (name.includes('Global') && name.includes('GO Fest')) return 'go-fest';
	if (name.includes('Global') && name.includes('Wild Area')) return 'wild-area';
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

const slug = (s: string) => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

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

// "2026-12-02T06:00:00.000" → "2026-12-02T06:00"; a time ending in Z keeps the Z.
const sdTime = (s: string) => s.slice(0, 16) + (s.endsWith('Z') ? 'Z' : '');
const ms = (s: string | null) => (s === null ? Infinity : parseWhen(s).getTime());
const overlaps = (a: Window, b: Window) => ms(a.start) < ms(b.end) && ms(b.start) < ms(a.end);

/** A window that crosses midnight with daily hours becomes one window per day. Works on the strings, so no zone applies. */
function perDay(id: string, start: string, end: string): { id: string; start: string; end: string }[] {
	const [sd, st] = start.split('T');
	const [ed, et] = end.split('T');
	if (ed <= sd || et <= st) return [{ id, start, end }];
	const [y, m, d] = sd.split('-').map(Number);
	const out = [];
	for (let i = 0; ; i++) {
		const day = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
		out.push({ id: `${id}-${day}`, start: `${day}T${st}`, end: `${day}T${et}` });
		if (day >= ed) return out;
	}
}

const RAID_TIER: Record<string, Tier> = { '1-Star Raids': 1, '3-Star Raids': 3, '5-Star Raids': 5, 'Mega Raids': 'mega' };
const raidTier = (label: string): Tier | null => (label.includes('Super Mega') ? 'super-mega' : RAID_TIER[label] ?? null);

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
): { bosses: Boss[]; events: PgEvent[]; problems: Problem[]; boardKeys: string[] } {
	const problems = new Map<string, Problem>();
	const open = (id: string, message: string) => problems.set(id, { id, message });
	const parse = (raw: string) => {
		const p = parseName(raw, dex, aliases);
		if (!p) open(`name:${raw}`, `Couldn't match "${raw}" to a Pokémon. Add an alias in data/overrides.json.`);
		return p;
	};
	const noTier = (raw: string) =>
		open(`tier:${raw}`, `Couldn't tell which raid tier "${raw}" is. Add it with an override in data/overrides.json.`);

	const bosses = new Map<string, Boss>();
	const add = (b: Boss) => {
		const had = bosses.get(b.id);
		if (!had) bosses.set(b.id, b);
		else for (const id of b.eventIds) if (!had.eventIds.includes(id)) had.eventIds.push(id);
	};

	const raids = (raidsRaw as SdRaid[]).flatMap((r) => {
		const p = parse(r.name);
		return p ? [{ p, raw: r.name, tier: raidTier(r.tier), shiny: r.canBeShiny === true }] : [];
	});
	const raidFor = (key: string, shadow: boolean) => raids.find((r) => r.p.key === key && r.p.shadow === shadow);

	// Events, and the dated bosses ScrapedDuck lists on them.
	const events: PgEvent[] = [];
	for (const e of eventsRaw as SdEvent[]) {
		const start = sdTime(e.start);
		const end = sdTime(e.end);
		const listed = e.extraData?.raidbattles?.bosses ?? [];
		const kind = kindFor(e.name, e.eventType, start.slice(0, 10) !== end.slice(0, 10)) ?? (listed.length ? 'other' : null);
		if (!kind) continue;
		const featured = isFeatured(kind);
		if (!featured && kind !== 'raid-hour' && kind !== 'max-monday' && !listed.length) continue;
		for (const w of featured ? perDay(e.eventID, start, end) : [{ id: e.eventID, start, end }]) {
			events.push({ id: w.id, name: e.name, kind, start: w.start, end: w.end, featured, blocks: [] });
			for (const sb of listed) {
				const p = parse(sb.name);
				if (!p) continue;
				const shadow = p.shadow || e.name.includes('Shadow');
				const match = raidFor(p.key, shadow);
				const tier = match?.tier ?? eventTier(e.name);
				if (tier === null) {
					noTier(sb.name);
					continue;
				}
				const shiny = match ? match.shiny : sb.canBeShiny === true;
				const battle = p.max ? 'max' : 'raid';
				add(makeBoss({ ...p, shadow }, { battle, tier, start: w.start, end: w.end, eventIds: [w.id], shiny }, dex));
			}
		}
	}

	// Undated bosses: listed in raids.json with no dated boss of the same key, tier, and shadow in any window.
	const dated = [...bosses.values()];
	const startedAt = now.toISOString().slice(0, 16) + 'Z';
	for (const r of raids) {
		const { p, tier } = r;
		if (tier === null) {
			noTier(r.raw);
			continue;
		}
		if (dated.some((b) => b.form === p.key && b.tier === tier && b.shadow === p.shadow)) continue;
		const was = prev?.bosses.find(
			(b) => b.end === null && b.form === p.key && b.tier === tier && b.shadow === p.shadow && b.costume === p.costume,
		);
		add(makeBoss(p, { battle: 'raid', tier, start: was?.start ?? startedAt, end: null, eventIds: [], shiny: r.shiny }, dex));
	}

	// Bosses named only in Raid Hour and Max Monday titles.
	for (const t of events) {
		if (t.kind === 'max-monday') {
			const m = t.name.match(/^(Dynamax .+) during Max Monday$/);
			const p = m && parse(m[1]);
			if (p) add(makeBoss(p, { battle: 'max', tier: 1, start: t.start, end: t.end, eventIds: [t.id], shiny: false }, dex));
		}
		if (t.kind !== 'raid-hour' || !t.name.includes(' Raid Hour')) continue;
		for (const raw of t.name.slice(0, t.name.indexOf(' Raid Hour')).split(/,\s*(?:and\s+)?|\s+and\s+/)) {
			const p = parse(raw);
			if (!p) continue;
			// A live (undated) boss or a dated one overlapping the hour takes the event; otherwise the hour gets its own boss.
			const hits = [...bosses.values()].filter(
				(b) => b.battle === 'raid' && b.form === p.key && b.shadow === p.shadow && overlaps(b, t),
			);
			for (const b of hits) b.eventIds.push(t.id);
			if (hits.length) continue;
			const shiny = raidFor(p.key, p.shadow)?.shiny ?? false;
			add(makeBoss(p, { battle: 'raid', tier: 5, start: t.start, end: t.end, eventIds: [t.id], shiny }, dex));
		}
	}

	const list = [...bosses.values()];
	return {
		bosses: list,
		events,
		problems: [...problems.values()],
		boardKeys: [...new Set(list.flatMap((b) => [b.form, b.catchForm]))],
	};
}
