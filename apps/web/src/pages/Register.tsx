import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { useAuth } from '@/store/auth';
import { toast } from '@/components/retro/Toaster';
import { ApiError } from '@/lib/api';
import { sounds } from '@/lib/sound';

export function Register() {
  const navigate = useNavigate();
  const me = useAuth((s) => s.me);
  const config = useAuth((s) => s.config);
  const fetchConfig = useAuth((s) => s.fetchConfig);
  const register = useAuth((s) => s.register);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState('');
  const turnstileRef = useRef<TurnstileInstance>(null);

  useEffect(() => {
    if (me) navigate('/dashboard', { replace: true });
  }, [me, navigate]);

  useEffect(() => {
    if (!config) void fetchConfig();
  }, [config, fetchConfig]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await register(
        username.trim().toLowerCase(),
        password,
        displayName.trim() || username.trim(),
        token || undefined,
      );
      sounds.signin();
      navigate('/profile', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) toast(prettyErr(err.code), 'error');
      else toast('Sign-up failed', 'error');
      turnstileRef.current?.reset();
      setToken('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid place-items-center px-4 py-10 flex-1">
      <Window title="Make a buddy profile" className="w-full max-w-md">
        <form onSubmit={onSubmit} className="p-5 space-y-3">
          <label className="block text-sm">
            <span className="text-bc-text-muted">Username (lowercase, 3–20)</span>
            <input
              className="bc-input mt-1"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              minLength={3}
              maxLength={20}
              pattern="[a-z0-9_]+"
              autoComplete="username"
            />
          </label>
          <label className="block text-sm">
            <span className="text-bc-text-muted">Display name (the cute one)</span>
            <input
              className="bc-input mt-1"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={30}
            />
          </label>
          <label className="block text-sm">
            <span className="text-bc-text-muted">Password (min 8 chars)</span>
            <input
              type="password"
              className="bc-input mt-1"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </label>
          <p className="text-xs text-bc-text-muted">
            We don&apos;t collect your phone or email. You can log in only with your username and
            password — pick something memorable.
          </p>
          {config?.useTurnstile && config.turnstileSiteKey && (
            <Turnstile
              ref={turnstileRef}
              siteKey={config.turnstileSiteKey}
              onSuccess={setToken}
              options={{ theme: 'auto' }}
            />
          )}
          <div className="flex items-center justify-between pt-2">
            <Link to="/login" className="text-sm text-bc-accent-alt hover:underline">
              Already have one?
            </Link>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? 'Creating…' : 'Create profile'}
            </Button>
          </div>
        </form>
      </Window>
    </div>
  );
}

function prettyErr(code: string): string {
  switch (code) {
    case 'username_taken':
      return 'That username is taken.';
    case 'invalid_username':
      return 'Use 3–20 lowercase letters, numbers or _.';
    case 'password_too_short':
      return 'Password must be at least 8 characters.';
    case 'captcha_failed':
      return 'Captcha failed. Reload the page and try again.';
    default:
      return code.replace(/_/g, ' ');
  }
}
