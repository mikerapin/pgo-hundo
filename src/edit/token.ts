export const TOKEN_KEY = 'pgo-hundo-edit-token';
export const TOKEN_TTL_MS = 24 * 3600_000;

export function savedToken(now: Date): string | null {
  const raw = localStorage.getItem(TOKEN_KEY);
  if (raw === null) return null;
  try {
    const { token, savedAt } = JSON.parse(raw);
    if (typeof token === 'string' && typeof savedAt === 'number' && now.getTime() - savedAt <= TOKEN_TTL_MS) return token;
  } catch { /* unparseable: fall through and drop it */ }
  localStorage.removeItem(TOKEN_KEY);
  return null;
}

export function rememberToken(token: string, now: Date): void {
  localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, savedAt: now.getTime() }));
}

export function forgetToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}
