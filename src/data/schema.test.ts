import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BossesFileSchema } from './schema';
import { loadFixture } from '../test/loadFixture';

const NAMES = ['go-fest-2026-sunday', 'go-tour-kalos', 'go-wild-area', 'max-battle-day', 'normal-day', 'super-mega-raid-day'];
const raw = (n: string) => JSON.parse(readFileSync(join(process.cwd(), 'public/fixtures', `${n}.json`), 'utf8'));

describe('BossesFileSchema', () => {
  it.each(NAMES)('fixture %s parses', (n) => {
    expect(loadFixture(n).bosses.length).toBeGreaterThan(0);
  });

  it('rejects end before start', () => {
    const j = raw('normal-day');
    j.bosses[0].end = '2026-12-08T00:00';
    expect(BossesFileSchema.safeParse(j).success).toBe(false);
  });

  it('rejects unknown blockId', () => {
    const j = raw('go-fest-2026-sunday');
    j.bosses.find((b: { blockId: string | null }) => b.blockId).blockId = 'nope';
    expect(BossesFileSchema.safeParse(j).success).toBe(false);
  });

  it('rejects duplicate boss ids', () => {
    const j = raw('normal-day');
    j.bosses.push(structuredClone(j.bosses[0]));
    expect(BossesFileSchema.safeParse(j).success).toBe(false);
  });

  it('rejects weather "clear"', () => {
    const j = raw('normal-day');
    j.bosses[0].weather = ['clear'];
    expect(BossesFileSchema.safeParse(j).success).toBe(false);
  });
});
