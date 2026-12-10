import { OverridesSchema } from '../data/overrides';
import type { Change } from './changes';

const KEY = 'pgo-hundo-edit-pending';

const valid = (entry: unknown, action?: string) => {
  const r = OverridesSchema.safeParse([entry]);
  return r.success && (action === undefined || r.data[0].action === action);
};

function isChange(c: unknown): c is Change {
  if (!c || typeof c !== 'object') return false;
  const x = c as Record<string, unknown>;
  if (typeof x.label !== 'string') return false;
  switch (x.kind) {
    case 'edit': return valid({ action: 'edit', boss: x.bossId, set: x.set, until: x.until });
    case 'remove': return valid({ action: 'remove', boss: x.bossId, until: x.until });
    case 'add': return valid(x.entry, 'add');
    case 'alias': return valid(x.entry, 'alias');
    case 'delete': return valid(x.entry);
    default: return false;
  }
}

// Anything stale or corrupt drops the whole stored list rather than blanking the page.
export function loadPending(): Change[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    if (Array.isArray(v) && v.every(isChange)) return v;
  } catch { /* fall through */ }
  clearPending();
  return [];
}

export function storePending(c: Change[]): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(c));
  } catch { /* storage full or off: the changes stay in memory */ }
}

export function clearPending(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch { /* storage blocked: nothing was stored */ }
}
