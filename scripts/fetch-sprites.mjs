// @ts-check
// Downloads the PokeAPI sprite for every boss in public/fixtures and public/data that public/sprites lacks.
// Usage: node scripts/fetch-sprites.mjs. Exits 1 if any download fails, after trying the rest.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';
const pub = fileURLToPath(new URL('../public/', import.meta.url));
const out = join(pub, 'sprites');

/** @type {Set<number>} */
const ids = new Set();
for (const dir of ['fixtures', 'data']) {
  for (const f of readdirSync(join(pub, dir)).filter((n) => n.endsWith('.json'))) {
    for (const b of JSON.parse(readFileSync(join(pub, dir, f), 'utf8')).bosses) ids.add(b.sprite);
  }
}

mkdirSync(out, { recursive: true });
let failed = 0;
for (const id of [...ids].sort((a, b) => a - b)) {
  const file = join(out, `${id}.png`);
  if (existsSync(file)) continue;
  const res = await fetch(`${SRC}${id}.png`);
  if (!res.ok) {
    console.error(`sprite ${id}: HTTP ${res.status}`);
    failed++;
    continue;
  }
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  console.log(`sprite ${id}: saved`);
}
console.log(`${ids.size} sprites referenced, ${failed} failed`);
if (failed) process.exit(1);
