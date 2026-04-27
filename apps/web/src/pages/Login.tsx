import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { useAuth } from '@/store/auth';
import { toast } from '@/components/retro/Toaster';
import { ApiError } from '@/lib/api';
import { sounds } from '@/lib/sound';
import { useT } from '@/i18n';
import type { Key } from '@/i18n/strings';

export function Login() {
  const navigate = useNavigate();
  const t = useT();
  const me = useAuth((s) => s.me);
  const config = useAuth((s) => s.config);
  const fetchConfig = useAuth((s) => s.fetchConfig);
  const login = useAuth((s) => s.login);
  const [username, setUsername] = useState('');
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
      await login(username.trim().toLowerCase(), password, token || undefined);
      sounds.signin();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) toast(t(prettyErrKey(err.code)), 'error');
      else toast(t('common.failed'), 'error');
      turnstileRef.current?.reset();
      setToken('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid place-items-center px-4 py-10 flex-1">
      <Window title={t('auth.login.title')} className="w-full max-w-sm">
        <form onSubmit={onSubmit} className="p-5 space-y-3">
          <label className="block text-sm">
            <span className="text-bc-text-muted">{t('auth.login.username')}</span>
            <input
              className="bc-input mt-1"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              minLength={3}
              maxLength={20}
              pattern="[a-zA-Z0-9_]+"
            />
          </label>
          <label className="block text-sm">
            <span className="text-bc-text-muted">{t('auth.login.password')}</span>
            <input
              type="password"
              className="bc-input mt-1"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
            />
          </label>
          {config?.useTurnstile && config.turnstileSiteKey && (
            <Turnstile
              ref={turnstileRef}
              siteKey={config.turnstileSiteKey}
              onSuccess={setToken}
              options={{ theme: 'auto' }}
            />
          )}
          <div className="flex items-center justify-between pt-2">
            <Link to="/register" className="text-sm text-bc-accent-alt hover:underline">
              {t('auth.login.noAccount')}
            </Link>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? t('auth.login.busy') : t('auth.login.submit')}
            </Button>
          </div>
        </form>
      </Window>
    </div>
  );
}

function prettyErrKey(code: string): Key {
  switch (code) {
    case 'invalid_credentials':
      return 'err.invalid_credentials';
    case 'rate_limited':
      return 'err.rate_limited';
    case 'captcha_failed':
      return 'err.captcha_failed';
    default:
      return 'common.failed';
  }
}
