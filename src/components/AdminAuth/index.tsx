import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import './style.css';

const STORAGE_KEY = 'admin_auth';

type Props = { children: ComponentChildren };

export const AdminAuth = ({ children }: Props) => {
  const [authed, setAuthed] = useState(() => sessionStorage.getItem(STORAGE_KEY) === 'true');
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: Event) => {
    e.preventDefault();
    const password = import.meta.env.VITE_ADMIN_PASSWORD;
    if (input === password) {
      sessionStorage.setItem(STORAGE_KEY, 'true');
      setAuthed(true);
    } else {
      setError('Incorrect password');
    }
  };

  if (authed) return <>{children}</>;

  if (!import.meta.env.VITE_ADMIN_PASSWORD) {
    return (
      <div class="admin-auth">
        <div class="admin-auth-form">
          <h2>Admin Access</h2>
          <p><code>VITE_ADMIN_PASSWORD</code> is not configured.</p>
          <p>
            Add it to <code>.env.local</code> for local dev, or add a{' '}
            <code>VITE_ADMIN_PASSWORD</code> secret in GitHub Actions for deployment.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div class="admin-auth">
      <form class="admin-auth-form" onSubmit={handleSubmit} aria-label="Admin login">
        <h2>Admin Access</h2>
        <label for="admin-password">Password</label>
        <input
          id="admin-password"
          type="password"
          value={input}
          onInput={(e) => setInput((e.target as HTMLInputElement).value)}
          autoFocus
        />
        {error && <span class="event-form-error" role="alert">{error}</span>}
        <button type="submit">Login</button>
      </form>
    </div>
  );
};
