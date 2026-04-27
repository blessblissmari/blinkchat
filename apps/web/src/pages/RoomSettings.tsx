import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Save, Copy, Shield } from 'lucide-react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { ThemeSwitcher } from '@/components/retro/ThemeSwitcher';
import { api, ApiError } from '@/lib/api';
import type { RoomAuditEntry, RoomInfo, RoomMember, Theme } from '@/types';
import { toast } from '@/components/retro/Toaster';
import { useT } from '@/i18n';

const SLOWMODE_OPTIONS: number[] = [0, 5, 10, 30, 60, 300, 900];

function describeAudit(e: RoomAuditEntry): string {
  let payload: Record<string, unknown> = {};
  if (e.payload) {
    try {
      payload = JSON.parse(e.payload);
    } catch {
      /* noop */
    }
  }
  const summary = Object.entries(payload)
    .map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(', ');
  return summary ? `${e.action} (${summary})` : e.action;
}

interface RoomPayload {
  room: RoomInfo;
  members: RoomMember[];
  viewerRole: 'owner' | 'mod' | 'member';
}

export function RoomSettings() {
  const t = useT();
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<RoomPayload | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [theme, setTheme] = useState<Theme>('msn-classic');
  const [visibility, setVisibility] = useState<'invite' | 'hidden'>('invite');
  const [slowmode, setSlowmode] = useState(0);
  const [lockdown, setLockdown] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [audit, setAudit] = useState<RoomAuditEntry[]>([]);

  const load = useCallback(async () => {
    if (!slug) return;
    const p = await api<RoomPayload>(`/api/rooms/${slug}`);
    setData(p);
    setName(p.room.name);
    setDescription(p.room.description ?? '');
    setTheme(p.room.theme as Theme);
    setVisibility(p.room.visibility);
    setSlowmode(p.room.slowmodeSeconds ?? 0);
    setLockdown(Boolean(p.room.lockdown));
    if (p.viewerRole !== 'member') {
      try {
        const a = await api<{ audit: RoomAuditEntry[] }>(`/api/rooms/${slug}/audit`);
        setAudit(a.audit);
      } catch {
        /* mods only — non-mod members never reach here. */
      }
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/api/rooms/${slug}`, {
        method: 'PATCH',
        body: {
          name,
          description,
          theme,
          visibility,
          slowmodeSeconds: slowmode,
          lockdown,
        },
      });
      toast(t('ok.saved'));
      void load();
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    }
  }

  async function genInvite() {
    try {
      const r = await api<{ code: string }>(`/api/rooms/${slug}/invites`, { method: 'POST' });
      setCode(r.code);
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    }
  }

  async function setRole(username: string, role: 'mod' | 'member') {
    try {
      await api(`/api/rooms/${slug}/members/${username}/role`, { method: 'POST', body: { role } });
      void load();
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    }
  }
  async function muteUser(username: string) {
    await api(`/api/rooms/${slug}/members/${username}/mute`, { method: 'POST', body: { minutes: 10 } }).catch(() => null);
    toast(t('rs.muted10m'));
  }
  async function banUser(username: string) {
    await api(`/api/rooms/${slug}/members/${username}/ban`, { method: 'POST' }).catch(() => null);
    toast(t('rs.banned'));
    void load();
  }

  if (!data)
    return (
      <div className="grid h-[60vh] place-items-center text-bc-text-muted">{t('common.loading')}</div>
    );
  if (data.viewerRole === 'member')
    return (
      <div className="p-6">
        <p className="text-bc-text-muted">{t('rs.noPerm')}</p>
        <Link to={`/room/${slug}`} className="text-bc-accent-alt hover:underline">
          {t('rs.back')}
        </Link>
      </div>
    );

  return (
    <div className="px-3 sm:px-6 py-5 max-w-4xl mx-auto w-full grid lg:grid-cols-2 gap-5">
      <Window title={t('rs.title')}>
        <form onSubmit={save} className="p-5 space-y-3">
          <label className="block text-sm">
            <span className="text-bc-text-muted">{t('rs.name')}</span>
            <input className="bc-input mt-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
          </label>
          <label className="block text-sm">
            <span className="text-bc-text-muted">{t('rs.desc')}</span>
            <textarea className="bc-input mt-1 min-h-[5rem]" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={280} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <ThemeSwitcher value={theme} onChange={(th) => setTheme(th)} />
            <label className="text-sm inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={visibility === 'hidden'}
                onChange={(e) => setVisibility(e.target.checked ? 'hidden' : 'invite')}
              />{' '}
              {t('rs.hidden')}
            </label>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="text-bc-text-muted">{t('rs.slowmode')}</span>
              <select
                className="bc-input mt-1"
                value={slowmode}
                onChange={(e) => setSlowmode(Number(e.target.value))}
              >
                {SLOWMODE_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s === 0
                      ? t('rs.slowmode.off')
                      : s < 60
                        ? `${s}s`
                        : `${Math.round(s / 60)}m`}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-bc-text-muted">{t('rs.lockdown')}</span>
              <span className="mt-2 inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={lockdown}
                  onChange={(e) => setLockdown(e.target.checked)}
                />
                <Shield size={14} className={lockdown ? 'text-bc-accent' : 'text-bc-text-muted'} />
                <span className="text-bc-text-muted">{t('rs.lockdownHint')}</span>
              </span>
            </label>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary"><Save size={14} /> {t('common.save')}</Button>
          </div>
        </form>
      </Window>

      <Window title={t('rs.invites')}>
        <div className="p-5 space-y-3">
          <Button onClick={genInvite} variant="primary">{t('rs.createInvite')}</Button>
          {code && (
            <div className="bc-card p-3 flex items-center gap-2">
              <code className="font-mono select-all">{code}</code>
              <Button
                onClick={() => {
                  void navigator.clipboard.writeText(code);
                  toast(t('common.copied'));
                }}
                aria-label={t('rs.copyInvite')}
              >
                <Copy size={14} /> {t('common.copy')}
              </Button>
            </div>
          )}
          <p className="text-xs text-bc-text-muted">{t('rs.codeNote')}</p>
        </div>
      </Window>

      <Window title={t('room.members')} className="lg:col-span-2">
        <ul className="p-4 space-y-2 text-sm">
          {data.members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 bc-card p-2">
              <Link to={`/u/${m.username}`} className="font-medium hover:underline flex-1 truncate">
                {m.displayName} <span className="text-bc-text-muted">@{m.username}</span>
              </Link>
              <span className="bc-pill text-[10px] uppercase">{m.role}</span>
              {data.viewerRole === 'owner' && m.role !== 'owner' && (
                <Button onClick={() => setRole(m.username, m.role === 'mod' ? 'member' : 'mod')}>
                  {m.role === 'mod' ? t('rs.demote') : t('rs.makeMod')}
                </Button>
              )}
              {m.role !== 'owner' && (
                <>
                  <Button onClick={() => muteUser(m.username)}>{t('rs.mute10m')}</Button>
                  <Button variant="danger" onClick={() => banUser(m.username)}>{t('rs.ban')}</Button>
                </>
              )}
            </li>
          ))}
        </ul>
      </Window>

      <Window title={t('rs.audit')} className="lg:col-span-2">
        {audit.length === 0 ? (
          <p className="p-4 text-sm text-bc-text-muted">{t('rs.auditEmpty')}</p>
        ) : (
          <ul className="p-3 space-y-1 text-xs font-mono max-h-[40vh] overflow-y-auto">
            {audit.map((e) => (
              <li key={e.id} className="bc-card !p-2 flex flex-wrap gap-2">
                <span className="text-bc-text-muted">
                  {new Date(e.createdAt).toLocaleString()}
                </span>
                <span className="font-medium">@{e.actorName ?? '?'}</span>
                <span className="text-bc-accent-alt">{describeAudit(e)}</span>
              </li>
            ))}
          </ul>
        )}
      </Window>
    </div>
  );
}
