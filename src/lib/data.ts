import { BossesFileSchema, type BossesFile } from '../data/schema';

// `?fixture=<name>` swaps in a test file; the name can't climb out of fixtures/.
export function dataUrl(search: string, base: string): string {
  const name = new URLSearchParams(search).get('fixture');
  return name && /^[a-z0-9-]+$/.test(name) ? `${base}fixtures/${name}.json` : `${base}data/bosses.json`;
}

export async function loadBosses(url: string): Promise<BossesFile> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return BossesFileSchema.parse(await res.json());
}
