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

  it('rejects a blockId from an event the boss is not in', () => {
    const j = raw('go-fest-2026-sunday');
    const block = { id: 'other-b1', name: null, start: '2026-07-13T10:00', end: '2026-07-13T11:00' };
    j.events.push({ ...j.events[0], id: 'other', blocks: [block] });
    const boss = j.bosses.find((b: { blockId: string | null }) => b.blockId);
    boss.blockId = block.id;
    expect(BossesFileSchema.safeParse(j).success).toBe(false);
    boss.eventIds.push('other');
    expect(BossesFileSchema.safeParse(j).success).toBe(true);
  });

  // Each would parse to NaN or roll over to another day, and the render would throw or show the wrong time.
  it.each(['2026-12-09T25:00Z', '2026-12-09T06:00+25:00', '2026-13-45T06:00Z', '2026-02-30T06:00Z', '2026-12-09T25:00'])(
    'rejects the time %s',
    (t) => {
      const j = raw('normal-day');
      j.events[0].end = t;
      expect(BossesFileSchema.safeParse(j).success).toBe(false);
    },
  );

  it('rejects an updatedAt that is not a real time', () => {
    const j = raw('normal-day');
    j.updatedAt = '2026-12-09T25:00Z';
    expect(BossesFileSchema.safeParse(j).success).toBe(false);
  });

  it("accepts a local time in the player's DST gap rather than failing the whole file", () => {
    const j = raw('normal-day');
    j.events[0].end = '2026-03-08T02:30'; // New York skips 2:00 to 3:00 AM that day
    expect(BossesFileSchema.safeParse(j).success).toBe(true);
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
