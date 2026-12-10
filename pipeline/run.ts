import { isDeepStrictEqual } from 'node:util';
import type { BossesFile } from '../src/data/schema.ts';
import { parseWhen } from '../src/lib/time.ts';
import { diffProblems, formatAlert } from './alerts.ts';
import { buildBoard } from './board.ts';
import { MIN_RECORDS, runChecks, validSource } from './checks.ts';
import type { SourceName } from './checks.ts';
import { OverridesSchema, aliasesFrom, applyOverrides } from './overrides.ts';
import { buildPokedex, crossCheck, spriteProblems } from './pokedex.ts';
import type { PokedexEntry } from './pokedex.ts';
import type { Problem } from './problems.ts';

type Dex = Record<string, PokedexEntry>;

export class OverridesInvalid extends Error {
	constructor(issue: string) {
		super(`data/overrides.json is invalid: ${issue}. The site keeps its last data.`);
		this.name = 'OverridesInvalid';
	}
}

export class NoPokedex extends Error {
	constructor() {
		super("Couldn't build the Pokédex: pokemon-go-api or PokeAPI gave no usable data and data/pokemon.json is missing. The site keeps its last data.");
		this.name = 'NoPokedex';
	}
}

const DAY = 864e5;
// Problems that come from building the board; they carry over when ScrapedDuck is down.
const BOARD_PROBLEMS = ['name:', 'tier:', 'record:', 'override:'];

const attempt = <T>(f: () => T): T | null => {
	try {
		return f();
	} catch {
		return null;
	}
};

export function run({ fetched, scrapedDuckCommit, pgaLastModified, overridesRaw, prev, now, min = MIN_RECORDS }: {
	fetched: Record<SourceName, { ok: boolean; body: unknown }>;
	scrapedDuckCommit: string | null;
	pgaLastModified: string | null;
	overridesRaw: unknown;
	prev: { board: BossesFile | null; pokedex: Dex | null; problems: Problem[] };
	now: Date;
	min?: Partial<Record<SourceName, number>>;
}): { board: BossesFile; pokedex: Dex; problems: Problem[]; alert: string | null; write: boolean } {
	const parsed = OverridesSchema.safeParse(overridesRaw);
	if (!parsed.success) {
		const { path, message } = parsed.error.issues[0];
		throw new OverridesInvalid(path.length ? `${path.join('.')}: ${message}` : message);
	}
	const overrides = parsed.data;
	const ok = (n: SourceName) => fetched[n].ok && validSource(n, fetched[n].body, min);
	const fresh: Record<string, boolean> = {
		scrapedduck: ok('scrapedduck-events') && ok('scrapedduck-raids'),
		'pokemon-go-api': ok('pokemon-go-api'),
		pvpoke: ok('pvpoke'),
		pokeapi: ok('pokeapi'),
	};

	let dex = prev.pokedex;
	if (fresh['pokemon-go-api'] && fresh.pokeapi) {
		// validSource counts records only, so a record with a renamed field throws here: both files count as unusable.
		const built = attempt(() => buildPokedex(fetched['pokemon-go-api'].body, fetched.pokeapi.body));
		if (built) dex = built;
		else fresh['pokemon-go-api'] = fresh.pokeapi = false;
	}
	if (!dex) throw new NoPokedex();

	// ScrapedDuck down: the previous board stays exactly as published, overrides included.
	let bosses = prev.board?.bosses ?? [];
	let events = prev.board?.events ?? [];
	let boardProblems = prev.problems.filter((p) => BOARD_PROBLEMS.some((x) => p.id.startsWith(x)));
	if (fresh.scrapedduck) {
		const built = buildBoard(fetched['scrapedduck-events'].body, fetched['scrapedduck-raids'].body, dex, aliasesFrom(overrides), prev.board, now);
		const applied = applyOverrides(built, overrides, dex, now);
		({ bosses, events } = applied);
		boardProblems = [...built.problems, ...applied.problems];
	}

	const keys = [...new Set(bosses.flatMap((b) => [b.form, b.catchForm]))];
	const stats = fresh.pvpoke ? attempt(() => crossCheck(dex, fetched.pvpoke.body, keys)) : null;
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
			],
		},
		prevBoard: prev.board,
		sources: Object.entries(fresh).map(([name, ok]) => ({ name, ok })),
		scrapedDuckCommit,
		pgaLastModified,
		now,
	});
	const problems = [...new Map(checked.map((p) => [p.id, p])).values()];

	const stamp = now.toISOString().slice(0, 16) + 'Z';
	const lastModified: Record<string, string | null> = { scrapedduck: scrapedDuckCommit, 'pokemon-go-api': pgaLastModified };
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
	const heartbeat = !!p && now.getTime() - parseWhen(p.updatedAt).getTime() >= DAY;
	// With ScrapedDuck down and nothing published before, there's no board worth publishing.
	const write = (fresh.scrapedduck || !!p) && (changed || heartbeat);
	const { opened, resolved } = diffProblems(prev.problems, problems);
	return {
		board: { updatedAt: write || !p ? stamp : p.updatedAt, sources, bosses, events },
		pokedex: dex,
		problems,
		alert: formatAlert(opened, resolved),
		write,
	};
}
