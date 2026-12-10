import type { Problem } from '../../pipeline/problems';
import { OverridesSchema, type Overrides } from '../data/overrides';
import type { BossesFile } from '../data/schema';
import { loadBosses } from '../lib/data';
import type { Session } from './github';

// `problems` is null when data/problems.json couldn't be read.
export type EditData = { board: BossesFile; entries: Overrides; problems: Problem[] | null };

export class OverridesUnreadable extends Error {
  constructor(issue: string) {
    super(issue);
    this.name = 'OverridesUnreadable';
  }
}

async function readOverrides(s: Session): Promise<Overrides> {
  const { text } = await s.read('data/overrides.json');
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new OverridesUnreadable((e as Error).message);
  }
  const r = OverridesSchema.safeParse(json);
  if (r.success) return r.data;
  const i = r.error.issues[0];
  throw new OverridesUnreadable(`${i.path.join('.') || 'file'}: ${i.message}`);
}

async function readProblems(s: Session): Promise<Problem[] | null> {
  try {
    const json: unknown = JSON.parse((await s.read('data/problems.json')).text);
    if (Array.isArray(json)) return json as Problem[];
    throw new Error('not a list');
  } catch (e) {
    console.warn(`Couldn't read data/problems.json: ${(e as Error).message}`);
    return null;
  }
}

export async function loadEditData(s: Session): Promise<EditData> {
  const [board, entries, problems] = await Promise.all([loadBosses('/data/bosses.json'), readOverrides(s), readProblems(s)]);
  return { board, entries, problems };
}
