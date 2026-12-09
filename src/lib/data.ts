import { BossesFileSchema, type BossesFile } from '../data/schema';

// `?fixture=<name>` swaps in a test file; the name can't climb out of fixtures/.
export function dataUrl(search: string, base: string): string {
  const name = new URLSearchParams(search).get('fixture');
  if (name !== null && /^[a-z0-9-]+$/.test(name)) return `${base}fixtures/${name}.json`;
  if (name !== null) console.warn(`Ignoring ?fixture=${name}: use lowercase letters, digits, and hyphens.`);
  return `${base}data/bosses.json`;
}

export async function loadBosses(url: string): Promise<BossesFile> {
  const res = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return BossesFileSchema.parse(await res.json());
}
