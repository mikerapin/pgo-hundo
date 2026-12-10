export const TOKEN_KEY = 'pgo-hundo-edit-token';
export const TOKEN_TTL_MS = 24 * 3600_000;

// Storage can be blocked (Safari with all cookies off): it then reads as empty, and the page asks for a token each visit.
export function savedToken(now: Date): string | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (raw === null) return null;
    try {
      const { token, savedAt } = JSON.parse(raw);
      if (typeof token === 'string' && typeof savedAt === 'number' && now.getTime() - savedAt <= TOKEN_TTL_MS) return token;
    } catch { /* unparseable: fall through and drop it */ }
    localStorage.removeItem(TOKEN_KEY);
  } catch { /* blocked */ }
  return null;
}

export function rememberToken(token: string, now: Date): void {
  localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, savedAt: now.getTime() }));
}

export function forgetToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch { /* blocked: nothing was stored */ }
}
