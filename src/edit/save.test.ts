import type { AddEntry, Overrides } from '../data/overrides';
import { applyChanges, commitMessage, formatOverrides, type Change } from './changes';
import { GitHubError, type Session } from './github';
import { saveChanges } from './save';

const NOW = new Date(2026, 11, 10, 12, 0);
const remove = (id: string): Change => ({ kind: 'remove', bossId: id, until: '2026-12-20T00:00', label: `Remove ${id}` });
const other: Overrides = [{ action: 'remove', boss: 'OTHER', until: '2026-12-25T00:00' }];

// A fake GitHub: `files` is what each read returns in turn (the last one repeats).
function gh(files: string[], write: (text: string, sha: string, message: string) => Promise<void> = async () => {}) {
  let n = 0;
  return {
    verify: vi.fn(),
    close: vi.fn(),
    read: vi.fn(async () => ({ text: files[Math.min(n, files.length - 1)], sha: `sha${n++}` })),
    writeOverrides: vi.fn(write),
  } satisfies Session;
}
const conflict = () => new GitHubError('conflict', 'changed');

describe('saveChanges', () => {
  it('writes exactly the formatted result with the commit message and the read sha', async () => {
    const changes = [remove('A')];
    const s = gh([formatOverrides(other)]);
    expect(await saveChanges(s, changes, NOW)).toBe('saved');
    expect(s.writeOverrides).toHaveBeenCalledWith(formatOverrides(applyChanges(other, changes, NOW)), 'sha0', commitMessage(changes));
  });

  it('after one conflict re-reads, so an entry added on GitHub in between survives', async () => {
    const theirs: Overrides = [...other, { action: 'remove', boss: 'THEIRS', until: '2026-12-26T00:00' }];
    let first = true;
    const s = gh([formatOverrides(other), formatOverrides(theirs)], async () => {
      if (first) {
        first = false;
        throw conflict();
      }
    });
    expect(await saveChanges(s, [remove('A')], NOW)).toBe('saved');
    expect(s.writeOverrides).toHaveBeenCalledTimes(2);
    const [text, sha] = s.writeOverrides.mock.calls[1];
    expect(sha).toBe('sha1');
    expect(text).toContain('THEIRS');
    expect(text).toContain('"boss":"A"');
  });

  it('rethrows the second conflict and never writes a third time', async () => {
    const s = gh([formatOverrides(other)], async () => {
      throw conflict();
    });
    await expect(saveChanges(s, [remove('A')], NOW)).rejects.toMatchObject({ kind: 'conflict' });
    expect(s.writeOverrides).toHaveBeenCalledTimes(2);
  });

  it('finds the changes already in the file after a lost reply: unchanged, no duplicates, no write', async () => {
    const changes = [remove('A')];
    const saved = formatOverrides(applyChanges(other, changes, NOW));
    const s = gh([saved]);
    expect(await saveChanges(s, changes, NOW)).toBe('unchanged');
    expect(s.writeOverrides).not.toHaveBeenCalled();
  });

  it('rethrows other errors as they are', async () => {
    const err = new GitHubError('network', 'lost', true);
    const s = gh([formatOverrides(other)], async () => {
      throw err;
    });
    await expect(saveChanges(s, [remove('A')], NOW)).rejects.toBe(err);
    expect(s.writeOverrides).toHaveBeenCalledTimes(1);
  });

  it('refuses to save over a file it cannot read', async () => {
    const s = gh(['{oops']);
    await expect(saveChanges(s, [remove('A')], NOW)).rejects.toMatchObject({ kind: 'other', message: expect.stringContaining("can't be read") });
    expect(s.writeOverrides).not.toHaveBeenCalled();
  });

  it('writes nothing when the result is not a valid file', async () => {
    const bad: Change = { kind: 'add', entry: { action: 'add', boss: 'X', battle: 'raid', tier: 4 as 5, start: '2026-12-12T10:00', end: '2026-12-12T11:00', shiny: false }, label: 'Bad' };
    const s = gh([formatOverrides(other)]);
    await expect(saveChanges(s, [bad], NOW)).rejects.toMatchObject({ kind: 'other', message: expect.stringContaining('valid') });
    expect(s.writeOverrides).not.toHaveBeenCalled();
  });

  it('adds an entry once however many times the same add is saved', async () => {
    const entry: AddEntry = { action: 'add', boss: 'Mewtwo', battle: 'raid', tier: 5, start: '2026-12-12T10:00', end: '2026-12-12T11:00', shiny: false };
    const changes: Change[] = [{ kind: 'add', entry, label: 'Add Mewtwo' }];
    const written: string[] = [];
    const s = gh(['[]\n'], async () => {});
    await saveChanges(s, changes, NOW);
    written.push(s.writeOverrides.mock.calls[0][0]);
    const again = gh([written[0]]);
    expect(await saveChanges(again, changes, NOW)).toBe('unchanged');
  });
});
