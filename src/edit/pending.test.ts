import { loadPending, storePending } from './pending';
import type { Change } from './changes';

const KEY = 'pgo-hundo-edit-pending';
const good: Change[] = [
  { kind: 'remove', bossId: 'A', until: '2026-12-20T00:00', label: 'Remove A' },
  { kind: 'edit', bossId: 'A', set: { shiny: true }, until: '2026-12-20T00:00', label: 'Edit A' },
  { kind: 'alias', entry: { action: 'alias', source: 'x', name: 'x', boss: 'MEWTWO' }, label: 'Match x' },
  { kind: 'delete', entry: { action: 'remove', boss: 'A', until: '2026-12-20T00:00' }, label: 'Delete' },
];

beforeEach(() => sessionStorage.clear());

describe('loadPending', () => {
  it('restores what was stored', () => {
    storePending(good);
    expect(loadPending()).toEqual(good);
  });
  it.each([
    ['null item', '[null]'],
    ['unknown kind', '[{"kind":"x","label":"y"}]'],
    ['missing label', '[{"kind":"remove","bossId":"A","until":"2026-12-20T00:00"}]'],
    ['bad entry', '[{"kind":"delete","entry":{"action":"nope"},"label":"y"}]'],
    ['add holding an alias', '[{"kind":"add","entry":{"action":"alias","source":"a","name":"a","boss":"B"},"label":"y"}]'],
    ['one bad among good', JSON.stringify([...good, { kind: 'edit', label: 'z' }])],
    ['not a list', '{"a":1}'],
    ['invalid JSON', '{oops'],
  ])('drops %s and starts empty', (_, raw) => {
    sessionStorage.setItem(KEY, raw);
    expect(loadPending()).toEqual([]);
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });
});
