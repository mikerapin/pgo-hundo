import { GitHubError, githubSession } from './github';
import { TOKEN_KEY, TOKEN_TTL_MS, savedToken } from './token';

const TOKEN = 'github_pat_SECRET123';
const T0 = new Date(2026, 11, 10, 12, 0);
const TEXT = '[{"note":"Flabébé 🎉"}]';
const LONG = `[{"note":"Flabébé 🎉"},{"note":"${'é'.repeat(80)}"}]`;

// GitHub sends base64 with a newline every 60 characters.
const gh64 = (s: string) => {
  const b = btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  return b.replace(/(.{60})/g, '$1\n');
};
// A plain object: Node's Response needs Buffer, which this file stubs out.
const reply = (status: number, body: unknown = {}, headers: Record<string, string> = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new Headers(headers),
  json: async () => body,
}) as Response;
const readOk = () => reply(200, { content: gh64(TEXT), sha: 'abc123' });

const fetchMock = vi.fn();
let logs: ReturnType<typeof vi.spyOn>[];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('Buffer', undefined);
  fetchMock.mockReset();
  localStorage.clear();
  logs = (['log', 'warn', 'error', 'info', 'debug'] as const).map((m) => vi.spyOn(console, m));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const session = (clock = () => T0) => githubSession(TOKEN, clock);
const fail = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(GitHubError);
    return e as GitHubError;
  }
  throw new Error('expected a GitHubError');
};

describe('requests', () => {
  it('sends the headers, no-store, and the token only as a header', async () => {
    fetchMock.mockResolvedValue(readOk());
    await session().read('data/overrides.json');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.github.com/repos/mikerapin/pgo-hundo/contents/data/overrides.json?ref=main');
    expect(init.cache).toBe('no-store');
    expect(init.headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    });
    expect(url).not.toContain(TOKEN);
  });

  it('reads UTF-8 through GitHub-style wrapped base64', async () => {
    fetchMock.mockResolvedValue(reply(200, { content: gh64(LONG), sha: 'abc123' }));
    expect(gh64(LONG)).toContain('\n');
    expect(await session().read('data/x.json')).toEqual({ text: LONG, sha: 'abc123' });
  });

  it('writes content that decodes back to the text', async () => {
    fetchMock.mockResolvedValue(reply(200));
    await session().writeOverrides(TEXT, 'sha1', 'fix: a note');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.github.com/repos/mikerapin/pgo-hundo/contents/data/overrides.json');
    expect(init.method).toBe('PUT');
    expect(init.cache).toBe('no-store');
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ message: 'fix: a note', sha: 'sha1', branch: 'main' });
    const bytes = Uint8Array.from(atob(body.content), (c) => c.charCodeAt(0));
    expect(new TextDecoder().decode(bytes)).toBe(TEXT);
  });

  it('encodes large text without overflowing the stack', async () => {
    fetchMock.mockResolvedValue(reply(200));
    const big = 'é🎉'.repeat(100_000);
    await session().writeOverrides(big, 's', 'm');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(new TextDecoder().decode(Uint8Array.from(atob(body.content), (c) => c.charCodeAt(0)))).toBe(big);
  });
});

describe('verify', () => {
  it('refuses a token without the prefix, without calling GitHub', async () => {
    const e = await fail(githubSession('ghp_abc').verify());
    expect(e.kind).toBe('auth');
    expect(e.message).toBe('Use a fine-grained token made for pgo-hundo only. It starts with github_pat_.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a token with a pasted stray character, without calling GitHub', async () => {
    for (const t of ['github_pat_abc\u200bdef', 'github_pat_abc\ndef', 'github_pat_abc def']) {
      const e = await fail(githubSession(t).verify());
      expect([e.kind, e.message]).toEqual(['auth', 'This token has a space or another stray character in it. Copy it again.']);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a token without the prefix on every call, without calling GitHub or storing it', async () => {
    const s = githubSession('ghp_abc');
    for (const p of [s.read('data/overrides.json'), s.writeOverrides('[]', 's', 'm')]) {
      const e = await fail(p);
      expect([e.kind, e.message]).toEqual(['auth', 'Use a fine-grained token made for pgo-hundo only. It starts with github_pat_.']);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('reads data/overrides.json and remembers the token', async () => {
    fetchMock.mockResolvedValue(readOk());
    await session().verify();
    expect(fetchMock.mock.calls[0][0]).toContain('/contents/data/overrides.json?ref=main');
    expect(savedToken(T0)).toBe(TOKEN);
  });

  it('reports a network failure with the read copy', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const e = await fail(session().verify());
    expect([e.kind, e.sent, e.message]).toEqual(['network', false, "Couldn't reach GitHub. Check your connection, then try again."]);
  });
});

describe('errors', () => {
  const AUTH = "GitHub didn't accept this token. Check that you copied all of it, or make a new one.";
  const RATE = "GitHub's rate limit is used up. Try again in a few minutes.";
  const NOREAD = "This token can't read pgo-hundo. Give it access to that repository with Contents: Read and write.";
  const NOWRITE = 'This token can read but not save. Give it Contents: Read and write.';
  const read = () => session().read('data/overrides.json');
  const write = () => session().writeOverrides('[]', 's', 'm');

  it.each([
    ['read 401', read, 401, {}, 'auth', AUTH],
    ['write 401', write, 401, {}, 'auth', AUTH],
    ['read 403 rate', read, 403, { 'x-ratelimit-remaining': '0' }, 'rate', RATE],
    ['write 403 rate', write, 403, { 'x-ratelimit-remaining': '0' }, 'rate', RATE],
    ['read 403', read, 403, {}, 'forbidden', NOREAD],
    ['read 404', read, 404, {}, 'forbidden', NOREAD],
    ['write 403', write, 403, {}, 'forbidden', NOWRITE],
    ['write 409', write, 409, {}, 'conflict', 'data/overrides.json changed on GitHub since this page loaded.'],
    ['write 422', write, 422, {}, 'other', 'GitHub returned an error (HTTP 422). Try again in a minute.'],
    ['read 500', read, 500, {}, 'other', 'GitHub returned an error (HTTP 500). Try again in a minute.'],
  ] as const)('%s', async (_n, call, status, headers, kind, message) => {
    fetchMock.mockResolvedValue(reply(status, { message: 'x' }, headers));
    const e = await fail(call());
    expect([e.kind, e.message, e.sent]).toEqual([kind, message, false]);
  });

  it('marks a write that got a 5xx as sent, since GitHub may have committed it', async () => {
    fetchMock.mockResolvedValue(reply(502, { message: 'x' }));
    const e = await fail(write());
    expect([e.kind, e.sent, e.message]).toEqual(['other', true, 'GitHub returned an error (HTTP 502), so it may or may not have saved.']);
  });

  it('marks a thrown write as sent', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const e = await fail(write());
    expect([e.kind, e.sent, e.message]).toEqual(['network', true, "Couldn't hear back from GitHub, so it may or may not have saved."]);
  });

  const hang = () => fetchMock.mockImplementation((_u, init) => new Promise((_res, rej) => {
    init.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
  }));
  const NOREACH = "Couldn't reach GitHub. Check your connection, then try again.";
  const NOHEAR = "Couldn't hear back from GitHub, so it may or may not have saved.";

  it.each([
    ['read', read, false, NOREACH],
    ['write', write, true, NOHEAR],
  ] as const)('times out a hung %s at exactly 20 seconds', async (_n, call, sent, copy) => {
    hang();
    let settled = false;
    const p = fail(call()).finally(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(19_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const e = await p;
    expect([e.kind, e.sent, e.message]).toEqual(['network', sent, copy]);
  });

  it('times out a stalled read body at exactly 20 seconds', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, headers: new Headers(), json: () => new Promise(() => {}) });
    let settled = false;
    const p = fail(read()).finally(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(19_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const e = await p;
    expect([e.kind, e.sent, e.message]).toEqual(['network', false, NOREACH]);
  });

  it('maps a 2xx body that is not JSON to other, with the real status', async () => {
    fetchMock.mockResolvedValue({
      ok: true, status: 203, headers: new Headers(), json: () => Promise.reject(new SyntaxError('Unexpected token <')),
    });
    const e = await fail(read());
    expect([e.kind, e.sent, e.message]).toEqual(['other', false, 'GitHub returned an error (HTTP 203). Try again in a minute.']);
  });

  it('maps a read whose connection drops mid-body to network, not an HTTP 200 error', async () => {
    fetchMock.mockResolvedValue({
      ok: true, status: 200, headers: new Headers(), json: () => Promise.reject(new TypeError('network error')),
    });
    const e = await fail(read());
    expect([e.kind, e.sent, e.message]).toEqual(['network', false, NOREACH]);
  });

  it('never puts the token in a message or a console call', async () => {
    for (const status of [401, 403, 404, 409, 422, 500]) {
      fetchMock.mockResolvedValue(reply(status, { message: TOKEN }));
      const e1 = await fail(read());
      const e2 = await fail(write());
      expect(e1.message + e2.message).not.toContain(TOKEN);
    }
    fetchMock.mockRejectedValue(new TypeError(`bad ${TOKEN}`));
    expect((await fail(write())).message).not.toContain(TOKEN);
    for (const spy of logs) expect(spy).not.toHaveBeenCalled();
  });
});

describe('remembering the token', () => {
  const stored = () => JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null');

  it('stores {token, savedAt} and refreshes savedAt on each success', async () => {
    let now = T0;
    const s = githubSession(TOKEN, () => now);
    fetchMock.mockResolvedValue(readOk());
    await s.read('data/overrides.json');
    expect(stored()).toEqual({ token: TOKEN, savedAt: T0.getTime() });
    now = new Date(T0.getTime() + 3600_000);
    fetchMock.mockResolvedValue(reply(200));
    await s.writeOverrides('[]', 's', 'm');
    expect(stored().savedAt).toBe(now.getTime());
  });

  it('does not refresh savedAt on failure', async () => {
    let now = T0;
    const s = githubSession(TOKEN, () => now);
    fetchMock.mockResolvedValue(readOk());
    await s.read('data/overrides.json');
    now = new Date(T0.getTime() + 3600_000);
    fetchMock.mockResolvedValue(reply(500));
    await fail(s.read('data/overrides.json'));
    expect(stored().savedAt).toBe(T0.getTime());
  });

  it('still succeeds when storage throws', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    fetchMock.mockResolvedValue(readOk());
    expect(await session().read('data/overrides.json')).toMatchObject({ sha: 'abc123' });
    fetchMock.mockResolvedValue(reply(200));
    await expect(session().writeOverrides('[]', 's', 'm')).resolves.toBeUndefined();
  });

  it('does not store the token when a success lands after close()', async () => {
    const s = session();
    let finish!: (r: Response) => void;
    fetchMock.mockReturnValue(new Promise<Response>((r) => { finish = r; }));
    const p = s.read('data/overrides.json');
    s.close();
    finish(readOk());
    await p;
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });
});

describe('savedToken', () => {
  const put = (savedAt: number) => localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: TOKEN, savedAt }));

  it('returns the token up to 24 hours, then null and removes it', () => {
    put(T0.getTime());
    expect(savedToken(new Date(T0.getTime() + TOKEN_TTL_MS))).toBe(TOKEN);
    expect(savedToken(new Date(T0.getTime() + TOKEN_TTL_MS + 1))).toBeNull();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('returns null and removes an unparseable entry', () => {
    localStorage.setItem(TOKEN_KEY, 'not json');
    expect(savedToken(T0)).toBeNull();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('returns null for a missing entry', () => {
    expect(savedToken(T0)).toBeNull();
  });
});
