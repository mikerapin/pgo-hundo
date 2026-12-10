// @ts-check
// Downloads the PokeAPI sprite for every boss in public/fixtures and public/data that public/sprites lacks.
// Usage: node scripts/fetch-sprites.mjs. Exits 1 if any download fails, after trying the rest.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';
const here = fileURLToPath(import.meta.url);

/**
 * Downloads the missing sprites and returns the ids that failed, after trying the rest.
 * @param {string} pub the public/ folder
 * @returns {Promise<number[]>}
 */
export async function fetchSprites(pub = join(dirname(here), '..', 'public')) {
  const out = join(pub, 'sprites');
  /** @type {Set<number>} */
  const ids = new Set();
  for (const dir of ['fixtures', 'data']) {
    for (const f of readdirSync(join(pub, dir)).filter((n) => n.endsWith('.json'))) {
      for (const b of JSON.parse(readFileSync(join(pub, dir, f), 'utf8')).bosses) ids.add(b.sprite);
    }
  }

  mkdirSync(out, { recursive: true });
  /** @type {number[]} */
  const failed = [];
  for (const id of [...ids].sort((a, b) => a - b)) {
    const file = join(out, `${id}.png`);
    if (existsSync(file)) continue;
    try {
      const res = await fetch(`${SRC}${id}.png`, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      console.log(`sprite ${id}: saved`);
    } catch (e) {
      // A network error or timeout counts as a failure; keep going with the rest.
      console.error(`sprite ${id}: ${e instanceof Error ? e.message : e}`);
      failed.push(id);
    }
  }
  console.log(`${ids.size} sprites referenced, ${failed.length} failed${failed.length ? `: ${failed.join(', ')}` : ''}`);
  return failed;
}

if (process.argv[1] === here) {
  const failed = await fetchSprites();
  if (failed.length) process.exit(1);
}
