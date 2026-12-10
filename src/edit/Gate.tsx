import { useState } from 'preact/hooks';

export function Gate({ error, initial = '', onUnlock }: { error: string | null; initial?: string; onUnlock: (token: string) => void }) {
  const [token, setToken] = useState(initial);
  return (
    <main class="box gate">
      <h1>Edit PGo Hundo</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (token.trim()) onUnlock(token.trim());
        }}
      >
        <label for="gh-token">GitHub token</label>
        <input
          id="gh-token"
          class="gate-input"
          type="password"
          autocomplete="off"
          autocapitalize="off"
          spellcheck={false}
          value={token}
          aria-describedby="gh-help"
          aria-invalid={error ? true : undefined}
          onInput={(e) => setToken(e.currentTarget.value)}
        />
        {error && <p class="gate-error" role="alert">{error}</p>}
        <button type="submit" class="gate-go">Unlock</button>
      </form>
      <p id="gh-help" class="gate-help">
        Paste a fine-grained token for pgo-hundo with Contents: Read and write. This browser remembers it for 24 hours after each use.{' '}
        <a href="https://github.com/mikerapin/pgo-hundo#edit-page">How to make a token</a>
      </p>
    </main>
  );
}
