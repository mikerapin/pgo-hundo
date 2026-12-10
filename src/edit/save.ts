import { OverridesSchema } from '../data/overrides';
import { applyChanges, commitMessage, formatOverrides, type Change } from './changes';
import { GitHubError, type Session } from './github';

const PATH = 'data/overrides.json';
const UNREADABLE = "data/overrides.json can't be read. Fix it on GitHub at a computer.";

// Applying twice gives the same file, so a retry after a lost reply finds the changes already there.
// One conflict gets one fresh read; a second one is thrown, never forced.
export async function saveChanges(s: Session, changes: Change[], now: Date): Promise<'saved' | 'unchanged'> {
  for (let attempt = 0; ; attempt++) {
    const { text, sha } = await s.read(PATH);
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new GitHubError('other', UNREADABLE);
    }
    const parsed = OverridesSchema.safeParse(json);
    if (!parsed.success) throw new GitHubError('other', UNREADABLE);
    const entries = applyChanges(parsed.data, changes, now);
    if (!OverridesSchema.safeParse(entries).success) {
      throw new GitHubError('other', "These changes couldn't be saved because they don't make a valid data/overrides.json.");
    }
    const next = formatOverrides(entries);
    if (next === formatOverrides(parsed.data)) return 'unchanged';
    try {
      await s.writeOverrides(next, sha, commitMessage(changes));
      return 'saved';
    } catch (e) {
      if (!(e instanceof GitHubError && e.kind === 'conflict' && attempt === 0)) throw e;
    }
  }
}
