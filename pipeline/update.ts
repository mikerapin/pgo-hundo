// Fetches the sources, runs the pipeline, writes the data files, downloads new sprites, and sends the alert.
// Usage: npm run update-data. Exits 1 when data/overrides.json is invalid, there's no Pokédex, the new board fails
// validation, or anything else crashes; then it writes only data/problems.json, with a fatal: problem, so that error
// alerts once.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fetchSprites } from '../scripts/fetch-sprites.mjs';
import { BossesFileSchema } from '../src/data/schema.ts';
import { deliver, withFatal } from './alerts.ts';
import type { SourceName } from './checks.ts';
import { getJson } from './http.ts';
import type { Problem } from './problems.ts';
import { BoardInvalid, NoPokedex, OverridesInvalid, run } from './run.ts';

// Every response is untrusted data: run() validates it before use.
const URLS: Record<SourceName, string> = {
	'scrapedduck-events': 'https://raw.githubusercontent.com/bigfoott/ScrapedDuck/data/events.min.json',
	'scrapedduck-raids': 'https://raw.githubusercontent.com/bigfoott/ScrapedDuck/data/raids.min.json',
	'pokemon-go-api': 'https://pokemon-go-api.github.io/pokemon-go-api/api/pokedex.json',
	pvpoke: 'https://raw.githubusercontent.com/pvpoke/pvpoke/master/src/data/gamemaster.min.json',
	pokeapi: 'https://pokeapi.co/api/v2/pokemon?limit=2000',
};
const COMMITS = 'https://api.github.com/repos/bigfoott/ScrapedDuck/commits?sha=data&per_page=1';

const file = (path: string) => new URL(`../${path}`, import.meta.url);
const BOARD = file('public/data/bosses.json');
const DEX = file('data/pokemon.json');
const PROBLEMS = file('data/problems.json');
const OVERRIDES = file('data/overrides.json');

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The file's JSON, or null when it's missing or unreadable. */
function readJson(url: URL): unknown {
	try {
		return JSON.parse(readFileSync(url, 'utf8'));
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.warn(`Ignoring ${fileURLToPath(url)}: ${errText(e)}`);
		return null;
	}
}

const writeJson = (url: URL, x: unknown) => writeFileSync(url, JSON.stringify(x, null, 2) + '\n');

async function fetchSource(name: SourceName): Promise<{ ok: boolean; body: unknown; lastModified: string | null }> {
	try {
		const { body, headers } = await getJson(URLS[name]);
		return { ok: true, body, lastModified: headers.get('last-modified') };
	} catch (e) {
		console.warn(`Couldn't fetch ${name}: ${errText(e)}`);
		return { ok: false, body: null, lastModified: null };
	}
}

/** The committer date of ScrapedDuck's newest data commit, or null when GitHub doesn't say. */
async function scrapedDuckCommit(): Promise<string | null> {
	const token = process.env.GITHUB_TOKEN;
	try {
		const { body } = await getJson(COMMITS, token ? { authorization: `Bearer ${token}` } : {});
		const date = (body as { commit?: { committer?: { date?: unknown } } }[] | null)?.[0]?.commit?.committer?.date;
		if (typeof date === 'string') return date;
		console.warn("GitHub's commit list for ScrapedDuck has no committer date.");
	} catch (e) {
		console.warn(`Couldn't get ScrapedDuck's last commit: ${errText(e)}`);
	}
	return null;
}

const names = Object.keys(URLS) as SourceName[];
const [results, commit] = await Promise.all([Promise.all(names.map(fetchSource)), scrapedDuckCommit()]);
const fetched = Object.fromEntries(names.map((n, i) => [n, { ok: results[i].ok, body: results[i].body }])) as Record<SourceName, { ok: boolean; body: unknown }>;

const prevBoard = BossesFileSchema.safeParse(readJson(BOARD));
if (!prevBoard.success) console.warn("public/data/bosses.json is missing or doesn't match the schema; building without it.");
const savedDex = readJson(DEX);
const prevProblemsRaw = readJson(PROBLEMS);
const prevProblems = Array.isArray(prevProblemsRaw) ? (prevProblemsRaw as Problem[]) : [];

try {
	let overridesRaw: unknown;
	try {
		overridesRaw = JSON.parse(readFileSync(OVERRIDES, 'utf8'));
	} catch (e) {
		throw new OverridesInvalid(errText(e));
	}
	const out = run({
		fetched,
		scrapedDuckCommit: commit,
		pgaLastModified: results[names.indexOf('pokemon-go-api')].lastModified,
		overridesRaw,
		prev: { board: prevBoard.success ? prevBoard.data : null, pokedex: savedDex, problems: prevProblems },
		now: new Date(),
	});
	if (out.write) {
		writeJson(BOARD, out.board);
		writeJson(DEX, out.pokedex);
	}
	console.log(`${out.write ? 'Wrote' : 'No change to'} public/data/bosses.json: ${out.board.bosses.length} bosses, ${out.board.events.length} events, ${out.problems.length} open problems.`);

	// A failed sprite opens a problem rather than failing the run, which would freeze every data update. A crash in the
	// sprite step counts as a failure too, so the board already written still gets its alert.
	let failed: unknown[];
	try {
		failed = await fetchSprites();
	} catch (e) {
		console.error(`Sprite download crashed: ${errText(e)}`);
		failed = [e];
	}
	// Sends the alert (sprite failures included) and saves data/problems.json; deliver() says what a failed send keeps.
	await deliver(prevProblems, out.problems, failed.length, (problems) => writeJson(PROBLEMS, problems));
} catch (e) {
	// Any other throw is a crash: it alerts once like the known errors, instead of only turning the run red.
	const known = e instanceof OverridesInvalid || e instanceof NoPokedex || e instanceof BoardInvalid;
	const err = known ? e : new Error(`The data update crashed (${errText(e).split('\n')[0]}), so nothing new was published.\nFix at a computer: see the Update data step's log.`);
	console.error(known ? e.message : e);
	await deliver(prevProblems, withFatal(prevProblems, err), 0, (problems) => writeJson(PROBLEMS, problems));
	process.exit(1);
}
