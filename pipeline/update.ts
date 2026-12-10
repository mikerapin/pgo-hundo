// Fetches the sources, runs the pipeline, writes the data files, downloads new sprites, and sends the alert.
// Usage: npm run update-data. Exits 1 when data/overrides.json is invalid or there's no Pokédex, after writing nothing.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BossesFileSchema } from '../src/data/schema.ts';
import { sendTelegram } from './alerts.ts';
import type { SourceName } from './checks.ts';
import type { PokedexEntry } from './pokedex.ts';
import type { Problem } from './problems.ts';
import { NoPokedex, OverridesInvalid, run } from './run.ts';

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

/** GETs JSON with a 30-second timeout, trying once more on any failure. */
async function getJson(url: string, headers: Record<string, string> = {}): Promise<{ body: unknown; headers: Headers }> {
	let last: unknown;
	for (let i = 0; i < 2; i++) {
		try {
			const res = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return { body: await res.json(), headers: res.headers };
		} catch (e) {
			last = e;
		}
	}
	throw last;
}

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

async function alert(text: string) {
	try {
		await sendTelegram(text);
	} catch (e) {
		console.warn(`Couldn't send the Telegram alert: ${errText(e)}`);
	}
}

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
		prev: {
			board: prevBoard.success ? prevBoard.data : null,
			pokedex: readJson(DEX) as Record<string, PokedexEntry> | null,
			problems: prevProblems,
		},
		now: new Date(),
	});
	if (out.write) {
		writeJson(BOARD, out.board);
		writeJson(DEX, out.pokedex);
	}
	if (JSON.stringify(out.problems) !== JSON.stringify(prevProblems)) writeJson(PROBLEMS, out.problems);
	console.log(`${out.write ? 'Wrote' : 'No change to'} public/data/bosses.json: ${out.board.bosses.length} bosses, ${out.board.events.length} events, ${out.problems.length} open problems.`);

	// A missing sprite shows one broken image; failing here would freeze every data update, so it only warns.
	const sprites = spawnSync(process.execPath, [fileURLToPath(file('scripts/fetch-sprites.mjs'))], { stdio: 'inherit' });
	if (sprites.status !== 0) console.warn('Some sprites failed to download; the next run tries them again.');

	if (out.alert) await alert(out.alert);
} catch (e) {
	if (!(e instanceof OverridesInvalid || e instanceof NoPokedex)) throw e;
	console.error(e.message);
	await alert(e.message);
	process.exit(1);
}
