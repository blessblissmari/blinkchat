import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ShieldAlert, MessageSquare, UserPlus, UserX } from 'lucide-react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { Avatar } from '@/components/retro/Avatar';
import { Badge } from '@/components/retro/Badge';
import { Lightbox } from '@/components/retro/Lightbox';
import { setTheme } from '@/store/theme';
import { useAuth } from '@/store/auth';
import { api, apiUrl, ApiError } from '@/lib/api';
import { toast } from '@/components/retro/Toaster';
import type { GuestbookEntry, PublicProfile as PP } from '@/types';
import { renderBody, relativeTime } from '@/lib/text';
import { useT } from '@/i18n';
import type { Key } from '@/i18n/strings';

export function PublicProfile() {
  const t = useT();
  const { username, vanity } = useParams<{ username?: string; vanity?: string }>();
  const me = useAuth((s) => s.me);
  const [profile, setProfile] = useState<PP | null>(null);
  const [entries, setEntries] = useState<GuestbookEntry[]>([]);
  const [note, setNote] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [lightbox, setLightbox] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const lookup = async (): Promise<PP | null> => {
      if (username) return api<PP>(`/api/users/by-username/${username}`);
      if (vanity) return api<PP>(`/api/users/by-vanity/${vanity}`);
      return null;
    };
    void lookup().then((p) => {
      if (!alive || !p) return;
      setProfile(p);
      setTheme(p.theme as never);
      void api<{ entries: GuestbookEntry[] }>(
        `/api/users/by-username/${p.username}/guestbook`,
      ).then((r) => alive && setEntries(r.entries));
    });
    return () => {
      alive = false;
    };
  }, [username, vanity]);

  const handle = profile?.username ?? username ?? '';

  async function postNote(e: FormEvent) {
    e.preventDefault();
    if (!handle || !note.trim()) return;
    try {
      await api(`/api/users/by-username/${handle}/guestbook`, {
        method: 'POST',
        body: { body: note },
      });
      setNote('');
      const r = await api<{ entries: GuestbookEntry[] }>(`/api/users/by-username/${handle}/guestbook`);
      setEntries(r.entries);
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    }
  }

  async function block() {
    if (!handle) return;
    try {
      await api(`/api/users/block/${handle}`, { method: 'POST' });
      toast(t('pp.blocked'));
    } catch {
      toast(t('common.failed'), 'error');
    }
  }

  async function addBuddy() {
    if (!handle) return;
    try {
      await api(`/api/friends/request/${handle}`, { method: 'POST' });
      toast(t('pp.requestSent'));
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    }
  }

  async function submitReport(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/api/reports/', {
        method: 'POST',
        body: { targetUsername: handle, reason },
      });
      toast(t('pp.report.thanks'));
      setReportOpen(false);
      setReason('');
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    }
  }

  if (!profile)
    return (
      <div className="grid h-[60vh] place-items-center text-bc-text-muted animate-twinkle">
        {t('common.loading')}
      </div>
    );

  return (
    <div className="px-3 sm:px-6 py-5 max-w-5xl mx-auto w-full grid lg:grid-cols-3 gap-5">
      <Window title={`${profile.displayName} — @${profile.username}`} className="lg:col-span-2">
        <div className="p-5">
          <div className="flex flex-wrap items-start gap-4">
            <Avatar src={profile.avatarUrl} username={profile.username} size={84} status={profile.status} />
            <div className="flex-1 min-w-0">
              <h1
                className={`text-2xl font-semibold ${
                  profile.badges?.includes('plus') ? 'bc-nick-plus' : ''
                }`}
              >
                {profile.displayName}
              </h1>
              <p className="text-sm text-bc-text-muted">
                @{profile.username}
                {profile.vanity ? ` · /v/${profile.vanity}` : ''} ·{' '}
                {t(`status.${profile.status}` as Key)}
                {profile.statusText ? ` · ${profile.statusText}` : ''}
              </p>
              {profile.mood && <p className="mt-2 italic">“{profile.mood}”</p>}
              {profile.badges?.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {profile.badges.map((b) => (
                    <Badge key={b} id={b} />
                  ))}
                </div>
              )}
            </div>
            {me && me.username !== profile.username ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Link to={`/dm/${profile.username}`}>
                  <Button variant="primary"><MessageSquare size={14} /> {t('pp.action.chat')}</Button>
                </Link>
                <Button onClick={addBuddy}><UserPlus size={14} /> {t('pp.action.add')}</Button>
                <Button onClick={block}><UserX size={14} /> {t('pp.action.block')}</Button>
                <Button onClick={() => setReportOpen((v) => !v)} variant="danger">
                  <ShieldAlert size={14} /> {t('common.report')}
                </Button>
              </div>
            ) : null}
          </div>

          {profile.bio && (
            <section className="mt-4">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-bc-text-muted">{t('pp.about')}</h2>
              <p className="mt-1 whitespace-pre-line">{renderBody(profile.bio)}</p>
            </section>
          )}

          {profile.favGifs?.filter(Boolean).length ? (
            <section className="mt-4">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-bc-text-muted">{t('pp.favgifs')}</h2>
              <div className="grid grid-cols-3 gap-2 mt-1">
                {profile.favGifs.map((g, i) =>
                  g ? (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setLightbox(g)}
                      className="block w-full aspect-square overflow-hidden rounded-md border border-bc-border focus:outline-none focus:ring-2 focus:ring-bc-accent"
                      aria-label="Open GIF"
                    >
                      <img
                        src={apiUrl(g)}
                        alt=""
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    </button>
                  ) : null,
                )}
              </div>
            </section>
          ) : null}

          {reportOpen && (
            <form onSubmit={submitReport} className="bc-card mt-4 p-3">
              <label className="block text-sm">
                <span className="text-bc-text-muted">{t('pp.report.q')}</span>
                <textarea
                  className="bc-input mt-1 min-h-[5rem]"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                  maxLength={500}
                />
              </label>
              <div className="flex justify-end mt-2">
                <Button type="submit" variant="danger">{t('pp.report.submit')}</Button>
              </div>
            </form>
          )}
        </div>
      </Window>

      <Window title={t('pp.guestbook')}>
        <div className="p-4 space-y-3">
          {me ? (
            <form onSubmit={postNote} className="space-y-2">
              <textarea
                className="bc-input min-h-[4rem]"
                placeholder={t('pp.guestbook.placeholder')}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={280}
                aria-label={t('pp.guestbook')}
              />
              <div className="flex justify-end">
                <Button type="submit" variant="primary">{t('pp.guestbook.sign')}</Button>
              </div>
            </form>
          ) : (
            <p className="text-sm text-bc-text-muted">
              <Link to="/login" className="text-bc-accent-alt hover:underline">{t('nav.login')}</Link> — {t('pp.guestbook.signinTo')}
            </p>
          )}
          {entries.length === 0 ? (
            <p className="text-sm text-bc-text-muted">{t('pp.guestbook.empty')}</p>
          ) : (
            <ul className="space-y-2">
              {entries.map((e) => (
                <li key={e.id} className="bc-card p-2">
                  <div className="text-xs text-bc-text-muted">
                    <Link to={`/u/${e.authorUsername}`} className="hover:underline">
                      {e.authorDisplayName}
                    </Link>{' '}
                    · {relativeTime(e.createdAt)}
                  </div>
                  <p className="mt-1 whitespace-pre-line">{renderBody(e.body)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Window>
      {lightbox && <Lightbox src={lightbox} alt="GIF" onClose={() => setLightbox(null)} />}
    </div>
  );
}
