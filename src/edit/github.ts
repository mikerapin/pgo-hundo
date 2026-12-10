import { rememberToken } from './token';

const API = 'https://api.github.com';
const REPO = 'mikerapin/pgo-hundo';
const BRANCH = 'main';
const OVERRIDES = 'data/overrides.json';
const TIMEOUT_MS = 20_000;

export type GitHubErrorKind = 'auth' | 'forbidden' | 'rate' | 'conflict' | 'network' | 'other';

export class GitHubError extends Error {
  kind: GitHubErrorKind;
  /** True when a write may have reached GitHub. */
  sent: boolean;
  constructor(kind: GitHubErrorKind, message: string, sent = false) {
    super(message);
    this.name = 'GitHubError';
    this.kind = kind;
    this.sent = sent;
  }
}

export interface Session {
  verify(): Promise<void>;
  read(path: string): Promise<{ text: string; sha: string }>;
  writeOverrides(text: string, sha: string, message: string): Promise<void>;
  close(): void;
}

const CHUNK = 0x8000;

function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

function decodeBase64(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function httpError(res: Response, write: boolean): GitHubError {
  const { status } = res;
  if (status === 401) return new GitHubError('auth', "GitHub didn't accept this token. Check that you copied all of it, or make a new one.");
  if (status === 403 && res.headers.get('x-ratelimit-remaining') === '0') {
    return new GitHubError('rate', "GitHub's rate limit is used up. Try again in a few minutes.");
  }
  if (write && status === 403) return new GitHubError('forbidden', 'This token can read but not save. Give it Contents: Read and write.');
  if (!write && (status === 403 || status === 404)) {
    return new GitHubError('forbidden', "This token can't read pgo-hundo. Give it access to that repository with Contents: Read and write.");
  }
  if (write && status === 409) return new GitHubError('conflict', 'data/overrides.json changed on GitHub since this page loaded.');
  if (write && status >= 500) return new GitHubError('other', `GitHub returned an error (HTTP ${status}), so it may or may not have saved.`, true);
  return other(status);
}

const other = (status: number) => new GitHubError('other', `GitHub returned an error (HTTP ${status}). Try again in a minute.`);

export function githubSession(token: string, clock: () => Date = () => new Date()): Session {
  let closed = false;

  const ok = () => {
    if (closed) return;
    // Best-effort: a save that already landed must not fail because storage is full or disabled.
    try {
      rememberToken(token, clock());
    } catch { /* ignore */ }
  };

  // The 20 s timeout covers the whole request, body read included.
  async function request(path: string, init: { method?: string; body?: string } = {}, wantJson = false): Promise<{ body: unknown; status: number }> {
    // Every call checks, so a token pasted anywhere on the page is held to it.
    if (!token.startsWith('github_pat_')) {
      throw new GitHubError('auth', 'Use a fine-grained token made for pgo-hundo only. It starts with github_pat_.');
    }
    if (!/^github_pat_\w+$/.test(token)) {
      throw new GitHubError('auth', 'This token has a space or another stray character in it. Copy it again.');
    }
    const write = init.method === 'PUT';
    const ctl = new AbortController();
    const timedOut = new Promise<never>((_, reject) => {
      ctl.signal.addEventListener('abort', () => reject(new Error('timeout')));
    });
    timedOut.catch(() => {}); // avoid an unhandled rejection when the request finishes first
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    let res: Response;
    let body: unknown;
    try {
      res = await Promise.race([fetch(`${API}${path}`, {
        ...init,
        cache: 'no-store',
        signal: ctl.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      }), timedOut]);
      if (res.ok && wantJson) {
        try {
          body = await Promise.race([res.json(), timedOut]);
        } catch (e) {
          // A body that arrived but doesn't parse is GitHub's fault; a timeout or a dropped connection is the network's.
          if (!(e instanceof SyntaxError)) throw e;
          throw other(res.status);
        }
      }
    } catch (e) {
      if (e instanceof GitHubError) throw e;
      throw write
        ? new GitHubError('network', "Couldn't hear back from GitHub, so it may or may not have saved.", true)
        : new GitHubError('network', "Couldn't reach GitHub. Check your connection, then try again.");
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw httpError(res, write);
    return { body, status: res.status };
  }

  const read: Session['read'] = async (path) => {
    const { body, status } = await request(`/repos/${REPO}/contents/${path}?ref=${BRANCH}`, {}, true);
    const file = body as { content: string; sha: string };
    let out: { text: string; sha: string };
    try {
      out = { text: decodeBase64(file.content), sha: file.sha };
    } catch {
      throw other(status);
    }
    ok();
    return out;
  };

  return {
    read,
    async verify() {
      await read(OVERRIDES);
    },
    async writeOverrides(text, sha, message) {
      await request(`/repos/${REPO}/contents/${OVERRIDES}`, {
        method: 'PUT',
        body: JSON.stringify({ message, content: encodeBase64(text), sha, branch: BRANCH }),
      });
      ok();
    },
    close() {
      closed = true;
    },
  };
}
