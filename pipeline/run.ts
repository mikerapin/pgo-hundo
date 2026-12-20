import { isDeepStrictEqual } from 'node:util';
import { BossesFileSchema } from '../src/data/schema.ts';
import type { BossesFile } from '../src/data/schema.ts';
import { parseWhen } from '../src/lib/time.ts';
import { buildBoard } from './board.ts';
import { MIN_RECORDS, runChecks, validSource } from './checks.ts';
import type { SourceName } from './checks.ts';
import { OverridesSchema, aliasesFrom, applyOverrides } from './overrides.ts';
import { PVPOKE_FORMS, buildPokedex, crossCheck, pokedexIssue, spriteProblems, validPokedex } from './pokedex.ts';
import type { PokedexEntry } from './pokedex.ts';
import type { Problem } from './problems.ts';

type Dex = Record<string, PokedexEntry>;

export class OverridesInvalid extends Error {
	constructor(issue: string) {
		super(`data/overrides.json is invalid (${issue}), so nothing new was published.\nFix at a computer: correct data/overrides.json.`);
		this.name = 'OverridesInvalid';
	}
}

export class NoPokedex extends Error {
	constructor() {
		super("Couldn't build the Pokédex: pokemon-go-api or PokeAPI gave no usable data and data/pokemon.json is missing or unusable, so nothing new was published.\nClears by itself once those sources recover.");
		this.name = 'NoPokedex';
	}
}

export class BoardInvalid extends Error {
	/** onBoss: the issue names a boss, so its override is the likely cause. */
	constructor(issue: string, onBoss = false) {
		const fix = onBoss ? "Fix on the edit page: delete that boss's fix under Your fixes." : "Fix at a computer: check data/overrides.json, then the Update data step's log.";
		super(`The new board failed validation, so nothing new was published: ${issue}.\n${fix}`);
		this.name = 'BoardInvalid';
	}
}

const issueText = ({ path, message }: { path: PropertyKey[]; message: string }) =>
	path.length ? `${path.map(String).join('.')}: ${message}` : message;

const DAY = 864e5;
// Problems that come from building the board; they carry over when ScrapedDuck is down.
const BOARD_PROBLEMS = ['name:', 'tier:', 'record:', 'override:'];

const attempt = <T>(label: string, f: () => T): T | null => {
	try {
		return f();
	} catch (e) {
		console.warn(`${label} failed: ${e instanceof Error ? e.message : String(e)}`);
		return null;
	}
};

export function run({ fetched, scrapedDuckCommit, pgaLastModified, overridesRaw, prev, now, min = MIN_RECORDS }: {
	fetched: Record<SourceName, { ok: boolean; body: unknown }>;
	scrapedDuckCommit: string | null;
	pgaLastModified: string | null;
	overridesRaw: unknown;
	// pokedex is data/pokemon.json as read, so it's checked here like a fresh build.
	prev: { board: BossesFile | null; pokedex: unknown; problems: Problem[] };
	now: Date;
	min?: Partial<Record<SourceName, number>>;
}): { board: BossesFile; pokedex: Dex; problems: Problem[]; write: boolean } {
	const parsed = OverridesSchema.safeParse(overridesRaw);
	if (!parsed.success) throw new OverridesInvalid(issueText(parsed.error.issues[0]));
	const overrides = parsed.data;
	const ok = (n: SourceName) => fetched[n].ok && validSource(n, fetched[n].body, min);
	const fresh: Record<string, boolean> = {
		scrapedduck: ok('scrapedduck-events') && ok('scrapedduck-raids'),
		'pokemon-go-api': ok('pokemon-go-api'),
		pvpoke: ok('pvpoke'),
		pokeapi: ok('pokeapi'),
	};

	const savedIssue = prev.pokedex === null ? null : pokedexIssue(prev.pokedex);
	if (savedIssue) console.warn(`data/pokemon.json is unusable (${savedIssue}); ignoring it.`);
	let dex = validPokedex(prev.pokedex) ? prev.pokedex : null;
	// Null when this run couldn't check PvPoke's forms, so the last run's problems stay open.
	let lostForms: Problem[] | null = null;
	if (fresh['pokemon-go-api'] && fresh.pokeapi) {
		// validSource counts records only, so a renamed field shows up here, as a throw or as an entry that fails
		// pokedexIssue. Either way both files count as unusable and the saved Pokédex stays in use.
		const built = attempt('Building the Pokédex', () =>
			buildPokedex(fetched['pokemon-go-api'].body, fetched.pokeapi.body, fresh.pvpoke ? fetched.pvpoke.body : null),
		);
		const saved = dex;
		const lost = built && fresh.pvpoke ? PVPOKE_FORMS.filter((k) => !built[k]) : null;
		// A PvPoke form this build lacks (PvPoke down, or its record unusable) carries over from the saved Pokédex.
		if (built && saved) for (const k of PVPOKE_FORMS) if (!built[k] && saved[k]) built[k] = saved[k];
		const issue = built && pokedexIssue(built);
		if (issue) console.warn(`The new Pokédex is unusable (${issue}); keeping data/pokemon.json.`);
		if (built && !issue) {
			dex = built;
			lostForms = lost?.map((k) => ({
				id: `pvpoke-form:${k}`,
				message: saved?.[k]
					? `PvPoke has no usable record for ${saved[k].name}, so the site keeps its saved stats and won't pick up a change.\nFix at a computer: find its PvPoke id and update PVPOKE_FORMS in pipeline/pokedex.ts.`
					: `PvPoke has no usable record for ${k}, so it's missing from the site.\nFix at a computer: find its PvPoke id and update PVPOKE_FORMS in pipeline/pokedex.ts.`,
			})) ?? null;
		} else fresh['pokemon-go-api'] = fresh.pokeapi = false;
	}
	if (!dex) throw new NoPokedex();

	const built = fresh.scrapedduck
		? buildBoard(fetched['scrapedduck-events'].body, fetched['scrapedduck-raids'].body, dex, aliasesFrom(overrides), prev.board, now)
		: null;
	// Files that pass validSource but give no bosses at all are as unusable as an outage.
	if (built && !built.bosses.length) fresh.scrapedduck = false;

	// ScrapedDuck down: the previous board stays exactly as published, overrides included.
	let bosses = prev.board?.bosses ?? [];
	let events = prev.board?.events ?? [];
	let boardProblems = prev.problems.filter((p) => BOARD_PROBLEMS.some((x) => p.id.startsWith(x)));
	if (built && fresh.scrapedduck) {
		const applied = applyOverrides(built, overrides, dex, now);
		({ bosses, events } = applied);
		boardProblems = [...built.problems, ...applied.problems];
	}

	const lastModified: Record<string, string | null> = { scrapedduck: scrapedDuckCommit, 'pokemon-go-api': pgaLastModified };
	const keys = [...new Set(bosses.flatMap((b) => [b.form, b.catchForm]))];
	const stats = fresh.pvpoke ? attempt('Checking stats against PvPoke', () => crossCheck(dex, fetched.pvpoke.body, keys)) : null;
	if (!stats) fresh.pvpoke = false;
	const checked = runChecks({
		board: {
			bosses,
			events,
			problems: [
				...boardProblems,
				// Sprite problems come from the Pokédex in use, so they match the last run's whether or not it rebuilt.
				...spriteProblems(dex, keys),
				...(stats ?? prev.problems.filter((p) => p.id.startsWith('stats:') && keys.includes(p.id.slice('stats:'.length)))),
				...(lostForms ?? prev.problems.filter((p) => p.id.startsWith('pvpoke-form:'))),
				// With no date this run there's nothing to check, so a stale problem stays open instead of reading as fixed.
				...prev.problems.filter((p) => p.id.startsWith('stale:') && lastModified[p.id.slice('stale:'.length)] === null),
			],
		},
		prevBoard: prev.board,
		prevProblems: prev.problems,
		sources: Object.entries(fresh).map(([name, ok]) => ({ name, ok })),
		scrapedDuckCommit,
		pgaLastModified,
		now,
	});
	const problems = [...new Map(checked.map((p) => [p.id, p])).values()];

	const stamp = now.toISOString().slice(0, 16) + 'Z';
	const sources: BossesFile['sources'] = {};
	for (const [name, isFresh] of Object.entries(fresh)) {
		const lm = lastModified[name];
		const old = prev.board?.sources[name];
		// A source that failed keeps the entry for the data still in use.
		if (isFresh) sources[name] = lm ? { fetchedAt: stamp, lastModified: lm } : { fetchedAt: stamp };
		else if (old) sources[name] = old;
	}

	const p = prev.board;
	const changed = !p || !isDeepStrictEqual({ bosses, events }, { bosses: p.bosses, events: p.events });
	// Only a ScrapedDuck that answered and is known to be updating refreshes updatedAt, so an outage or a frozen feed
	// still lets the site's stale banner show.
	const sdStale = problems.some((x) => x.id === 'stale:scrapedduck');
	const heartbeat = fresh.scrapedduck && !sdStale && !!p && now.getTime() - parseWhen(p.updatedAt).getTime() >= DAY;
	// With ScrapedDuck down and nothing published before, there's no board worth publishing.
	const write = (fresh.scrapedduck || !!p) && (changed || heartbeat);
	const board: BossesFile = { updatedAt: write || !p ? stamp : p.updatedAt, sources, bosses, events };
	// The site parses the whole file, so one bad boss (an override typo, a renamed stat field) would break every page.
	const valid = BossesFileSchema.safeParse(board);
	if (!valid.success) {
		// Name the boss, since a path like bosses.37.end means nothing without the board in hand.
		const issue = valid.error.issues[0];
		const [where, i] = issue.path;
		const boss = where === 'bosses' && typeof i === 'number' ? board.bosses[i] : undefined;
		const field = issue.path.slice(2).join('.');
		if (!boss) throw new BoardInvalid(issueText(issue));
		throw new BoardInvalid(`${boss.name} (${boss.id})${field ? ` ${field}` : ''}: ${issue.message}`, true);
	}
	return { board, pokedex: dex, problems, write };
}
