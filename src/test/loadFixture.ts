import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BossesFileSchema, type BossesFile } from '../data/schema';

export function loadFixture(name: string): BossesFile {
  const json = JSON.parse(readFileSync(join(process.cwd(), 'public/fixtures', `${name}.json`), 'utf8'));
  return BossesFileSchema.parse(json);
}
