import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, Upload, Sparkles } from 'lucide-react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { Avatar } from '@/components/retro/Avatar';
import { StatusPicker } from '@/components/retro/StatusPicker';
import { ThemeSwitcher } from '@/components/retro/ThemeSwitcher';
import { PushToggle } from '@/components/retro/PushToggle';
import { Badge } from '@/components/retro/Badge';
import { useAuth } from '@/store/auth';
import { setTheme } from '@/store/theme';
import { api, apiUrl, ApiError } from '@/lib/api';
import { toast } from '@/components/retro/Toaster';
import type { Status, Theme } from '@/types';
import { useT } from '@/i18n';

export function ProfileEdit() {
  const t = useT();
  const me = useAuth((s) => s.me);
  const fetchMe = useAuth((s) => s.fetchMe);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [mood, setMood] = useState('');
  const [statusText, setStatusText] = useState('');
  const [status, setStatus] = useState<Status>('online');
  const [theme, setLocalTheme] = useState<Theme>('msn-classic');
  const [favGifs, setFavGifs] = useState<string[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [vanity, setVanity] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const gifRefs = [
    useRef<HTMLInputElement | null>(null),
    useRef<HTMLInputElement | null>(null),
    useRef<HTMLInputElement | null>(null),
  ];

  useEffect(() => {
    if (!me) return;
    setDisplayName(me.displayName);
    setBio(me.bio ?? '');
    setMood(me.mood ?? '');
    setStatus(me.status);
    setStatusText(me.statusText ?? '');
    setLocalTheme(me.theme);
    setFavGifs(me.favGifs ?? []);
    setSoundEnabled(me.soundEnabled);
    setVanity(me.vanity ?? '');
  }, [me]);

  async function uploadAvatar(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) return toast(t('err.avatar_too_big'), 'error');
    try {
      const r = await api<{ url: string }>('/api/upload/avatar', {
        method: 'POST',
        raw: file,
        contentType: file.type,
      });
      await api('/api/users/me/profile', { method: 'PATCH', body: { avatarUrl: r.url } });
      await fetchMe();
      toast(t('ok.avatarUpdated'));
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    }
  }

  async function uploadGif(idx: number, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) return toast(t('err.gif_too_big'), 'error');
    try {
      const r = await api<{ url: string }>('/api/upload/gif', {
        method: 'POST',
        raw: file,
        contentType: file.type,
      });
      const next = [...favGifs];
      next[idx] = r.url;
      setFavGifs(next);
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        displayName,
        bio,
        mood,
        status,
        statusText,
        theme,
        favGifs,
        soundEnabled,
      };
      // Only include vanity if it actually changed — avoids the
      // plus_required error path for non-Plus users.
      if ((me?.vanity ?? '') !== vanity) {
        payload.vanity = vanity || null;
      }
      await api('/api/users/me/profile', {
        method: 'PATCH',
        body: payload,
      });
      setTheme(theme);
      await fetchMe();
      toast(t('ok.saved'));
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (!me) return null;
  return (
    <div className="px-3 sm:px-6 py-5 max-w-4xl mx-auto w-full grid lg:grid-cols-3 gap-5">
      <Window title={t('profile.title')} className="lg:col-span-2">
        <form onSubmit={save} className="p-5 space-y-4">
          <div className="flex items-center gap-4">
            <Avatar src={me.avatarUrl} username={me.username} size={72} status={status} />
            <div>
              <div className="font-semibold text-lg">{displayName || me.username}</div>
              <div className="text-sm text-bc-text-muted">@{me.username}</div>
              <div className="mt-2 flex gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={uploadAvatar}
                />
                <Button type="button" onClick={() => fileRef.current?.click()}>
                  <Upload size={14} /> {t('profile.avatar')}
                </Button>
              </div>
            </div>
          </div>

          <label className="block text-sm">
            <span className="text-bc-text-muted">{t('profile.displayName')}</span>
            <input
              className="bc-input mt-1"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={30}
            />
          </label>

          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="text-bc-text-muted">{t('profile.mood')}</span>
              <input
                className="bc-input mt-1"
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                maxLength={80}
              />
            </label>
            <label className="block text-sm">
              <span className="text-bc-text-muted">{t('profile.statusText')}</span>
              <input
                className="bc-input mt-1"
                value={statusText}
                onChange={(e) => setStatusText(e.target.value)}
                maxLength={80}
              />
            </label>
          </div>

          <label className="block text-sm">
            <span className="text-bc-text-muted">{t('profile.bio')}</span>
            <textarea
              className="bc-input mt-1 min-h-[6rem]"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={500}
            />
          </label>

          <fieldset className="bc-card p-3">
            <legend className="text-sm text-bc-text-muted px-1 inline-flex items-center gap-1">
              <Sparkles size={12} /> {t('profile.vanity.title')}
            </legend>
            {me.isPlus ? (
              <>
                <p className="text-xs text-bc-text-muted mb-2">
                  {t('profile.vanity.hint')}
                </p>
                <div className="flex items-center gap-2">
                  <span className="text-bc-text-muted text-sm">/v/</span>
                  <input
                    className="bc-input flex-1"
                    value={vanity}
                    onChange={(e) =>
                      setVanity(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))
                    }
                    maxLength={20}
                    placeholder={t('profile.vanity.placeholder')}
                  />
                </div>
              </>
            ) : (
              <p className="text-xs text-bc-text-muted">
                {t('profile.vanity.locked')}{' '}
                <Link to="/plus" className="bc-nick-plus font-semibold underline">
                  {t('profile.vanity.lockedCta')}
                </Link>
              </p>
            )}
          </fieldset>

          <div className="flex flex-wrap items-center gap-4">
            <StatusPicker value={status} onChange={setStatus} />
            <ThemeSwitcher
              value={theme}
              onChange={(th) => {
                setLocalTheme(th);
                setTheme(th);
              }}
            />
            <label className="text-sm inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
              />{' '}
              {t('profile.sounds')}
            </label>
          </div>

          <fieldset className="bc-card p-3">
            <legend className="text-sm text-bc-text-muted px-1">{t('push.section.title')}</legend>
            <p className="text-xs text-bc-text-muted mb-2">{t('push.section.hint')}</p>
            <PushToggle />
          </fieldset>

          <fieldset className="bc-card p-3">
            <legend className="text-sm text-bc-text-muted px-1">{t('profile.favgifs.title')}</legend>
            <div className="grid grid-cols-3 gap-3 mt-1">
              {[0, 1, 2].map((i) => (
                <div key={i} className="text-center">
                  <div className="aspect-square border border-bc-border rounded-md grid place-items-center bg-bc-surface-alt overflow-hidden">
                    {favGifs[i] ? (
                      <img
                        src={apiUrl(favGifs[i] ?? '')}
                        alt={`fav ${i + 1}`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs text-bc-text-muted">{t('common.empty')}</span>
                    )}
                  </div>
                  <input
                    ref={gifRefs[i]}
                    type="file"
                    accept="image/gif,image/webp"
                    className="hidden"
                    onChange={(e) => uploadGif(i, e)}
                  />
                  <Button
                    type="button"
                    className="mt-1 w-full !justify-center"
                    onClick={() => gifRefs[i]?.current?.click()}
                  >
                    <Upload size={12} /> {t('profile.favgifs.replace')}
                  </Button>
                </div>
              ))}
            </div>
          </fieldset>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={busy}>
              <Save size={14} /> {busy ? t('profile.busy') : t('profile.save')}
            </Button>
          </div>
        </form>
      </Window>

      <aside className="space-y-5">
        <Window title={t('profile.badges')}>
          <div className="p-4 flex flex-wrap gap-2">
            {(me.badges?.length ? me.badges : ['founder']).map((b) => (
              <Badge key={b} id={b} />
            ))}
          </div>
        </Window>
        <Window title={t('profile.privacy.title')}>
          <p className="p-4 text-sm text-bc-text-muted">{t('profile.privacy.body')}</p>
        </Window>
      </aside>
    </div>
  );
}
