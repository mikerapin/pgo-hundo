import type { Change } from './changes';

const KEY = 'pgo-hundo-edit-pending';

export function loadPending(): Change[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? (v as Change[]) : [];
  } catch {
    return [];
  }
}

export function storePending(c: Change[]): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(c));
  } catch { /* storage full or off: the changes stay in memory */ }
}

export const clearPending = (): void => sessionStorage.removeItem(KEY);
