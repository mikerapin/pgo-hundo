import type { Boss, BossesFile, PgEvent } from '../src/data/schema.ts';
import { fmtDay, isLive, parseWhen } from '../src/lib/time.ts';
import { isFeatured, overlaps } from './board.ts';
import type { Problem } from './problems.ts';

export type SourceName = 'scrapedduck-events' | 'scrapedduck-raids' | 'pokemon-go-api' | 'pvpoke' | 'pokeapi';

/** A source is valid with more than this many records. */
export const MIN_RECORDS: Partial<Record<SourceName, number>> = { 'pokemon-go-api': 900, pvpoke: 900, pokeapi: 900 };

const DAY = 864e5;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
// One nameless record shouldn't reject the whole feed; buildBoard skips it, with a record: problem for events.
const named = (x: unknown) => Array.isArray(x) && x.some((r) => isObj(r) && typeof r.name === 'string');

export function validSource(name: SourceName, body: unknown, min: Partial<Record<SourceName, number>> = MIN_RECORDS): boolean {
	const big = (a: unknown) => Array.isArray(a) && a.length > (min[name] ?? 900);
	switch (name) {
		case 'scrapedduck-events':
		case 'scrapedduck-raids': return named(body);
		case 'pokemon-go-api': return big(body);
		case 'pvpoke': return isObj(body) && big(body.pokemon);
		case 'pokeapi': return isObj(body) && big(body.results);
	}
}

type Input = {
	board: { bosses: Boss[]; events: PgEvent[]; problems: Problem[] };
	prevBoard: BossesFile | null;
	prevProblems: Problem[];
	sources: { name: string; ok: boolean }[];
	scrapedDuckCommit: string | null;
	pgaLastModified: string | null;
	now: Date;
};

export function runChecks({ board, prevBoard, prevProblems, sources, scrapedDuckCommit, pgaLastModified, now }: Input): Problem[] {
	const out: Problem[] = [];
	const open = (id: string, message: string) => out.push({ id, message });
	const t = now.getTime();

	for (const s of sources) {
		if (!s.ok) {
			const held = s.name === 'scrapedduck' ? " Changes to data/overrides.json won't publish until it's back." : '';
			open(`source:${s.name}`, `Couldn't fetch ${s.name} (or it returned unusable data). The site keeps its last data until the next run.${held}`);
		}
	}

	// A ScrapedDuck date is required: without it, a frozen feed would look fresh. pokemon-go-api's header may be absent.
	const stale = (name: string, label: string, date: string | null, days: number, message: string, required = false) => {
		if (date === null && !required) return;
		const age = date === null ? NaN : (t - Date.parse(date)) / DAY;
		if (Number.isNaN(age)) open(`stale:${name}`, `Couldn't read when ${label} last updated, so there's no telling whether its data is stale.`);
		else if (age > days) open(`stale:${name}`, message);
	};
	stale('scrapedduck', 'ScrapedDuck', scrapedDuckCommit, 2, 'ScrapedDuck has no new data in over 2 days. The site keeps its last data.', true);
	stale('pokemon-go-api', 'pokemon-go-api', pgaLastModified, 45, 'pokemon-go-api has no new data in over 45 days. New Pokémon may be missing.');

	const liveRaids = (bs: Boss[]) => bs.filter((b) => b.battle === 'raid' && isLive(b, now)).length;
	const cur = liveRaids(board.bosses);
	// An open drop keeps its count from before the drop, so it stays open until the raids come back, not just until
	// the next run compares against the already-low board.
	const was = prevProblems.find((p) => p.id === 'drop:raids')?.baseline ?? (prevBoard ? liveRaids(prevBoard.bosses) : 0);
	if (was > 0 && (cur === 0 || cur < was / 2)) {
		out.push({ id: 'drop:raids', message: `Live raid bosses fell from ${was} to ${cur}. Compare the site with Leek Duck; if bosses are missing, fix at a computer: add them in data/overrides.json.`, baseline: was });
	}

	const withBosses = new Set(board.bosses.flatMap((b) => b.eventIds));
	const featured = board.events.filter((e) => isFeatured(e.kind));
	for (const e of featured) {
		const start = parseWhen(e.start).getTime();
		if (withBosses.has(e.id) || parseWhen(e.end).getTime() <= t || start > t + 14 * DAY) continue;
		open(`tba:${e.id}`, `${e.name} on ${fmtDay(parseWhen(e.start))} has no bosses listed yet, so the site shows "Full details not announced yet." This clears by itself once ScrapedDuck lists them; act only if it's still empty on the day.`);
	}

	const unended = featured.filter((e) => parseWhen(e.end).getTime() > t);
	for (const [i, a] of unended.entries()) {
		for (const b of unended.slice(i + 1)) {
			if (!overlaps(a, b)) continue;
			const [x, y] = a.id < b.id ? [a, b] : [b, a];
			open(`overlap:${x.id}:${y.id}`, `${x.name} and ${y.name} overlap, so the site may show the wrong one. Check their times on Leek Duck.`);
		}
	}

	return [...out, ...board.problems];
}
