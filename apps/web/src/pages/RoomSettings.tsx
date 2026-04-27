import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Save, Copy } from 'lucide-react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { ThemeSwitcher } from '@/components/retro/ThemeSwitcher';
import { api, ApiError } from '@/lib/api';
import type { RoomInfo, RoomMember, Theme } from '@/types';
import { toast } from '@/components/retro/Toaster';

interface RoomPayload {
  room: RoomInfo;
  members: RoomMember[];
  viewerRole: 'owner' | 'mod' | 'member';
}

export function RoomSettings() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<RoomPayload | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [theme, setTheme] = useState<Theme>('msn-classic');
  const [visibility, setVisibility] = useState<'invite' | 'hidden'>('invite');
  const [code, setCode] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!slug) return;
    const p = await api<RoomPayload>(`/api/rooms/${slug}`);
    setData(p);
    setName(p.room.name);
    setDescription(p.room.description ?? '');
    setTheme(p.room.theme as Theme);
    setVisibility(p.room.visibility);
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/api/rooms/${slug}`, {
        method: 'PATCH',
        body: { name, description, theme, visibility },
      });
      toast('Saved ✿');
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
    toast('Muted for 10 min.');
  }
  async function banUser(username: string) {
    await api(`/api/rooms/${slug}/members/${username}/ban`, { method: 'POST' }).catch(() => null);
    toast('Banned.');
    void load();
  }

  if (!data) return <div className="grid h-[60vh] place-items-center text-bc-text-muted">★ Loading…</div>;
  if (data.viewerRole === 'member')
    return (
      <div className="p-6">
        <p className="text-bc-text-muted">You don&apos;t have permission to manage this room.</p>
        <Link to={`/room/${slug}`} className="text-bc-accent-alt hover:underline">Back to room →</Link>
      </div>
    );

  return (
    <div className="px-3 sm:px-6 py-5 max-w-4xl mx-auto w-full grid lg:grid-cols-2 gap-5">
      <Window title="Room settings">
        <form onSubmit={save} className="p-5 space-y-3">
          <label className="block text-sm">
            <span className="text-bc-text-muted">Name</span>
            <input className="bc-input mt-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
          </label>
          <label className="block text-sm">
            <span className="text-bc-text-muted">Description</span>
            <textarea className="bc-input mt-1 min-h-[5rem]" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={280} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <ThemeSwitcher value={theme} onChange={(t) => setTheme(t)} />
            <label className="text-sm inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={visibility === 'hidden'}
                onChange={(e) => setVisibility(e.target.checked ? 'hidden' : 'invite')}
              />{' '}
              Hidden (not listable)
            </label>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary"><Save size={14} /> Save</Button>
          </div>
        </form>
      </Window>

      <Window title="Invites">
        <div className="p-5 space-y-3">
          <Button onClick={genInvite} variant="primary">Create invite code</Button>
          {code && (
            <div className="bc-card p-3 flex items-center gap-2">
              <code className="font-mono select-all">{code}</code>
              <Button
                onClick={() => {
                  void navigator.clipboard.writeText(code);
                  toast('Copied');
                }}
                aria-label="Copy invite"
              >
                <Copy size={14} /> Copy
              </Button>
            </div>
          )}
          <p className="text-xs text-bc-text-muted">
            Codes can be used 25 times and expire after 7 days.
          </p>
        </div>
      </Window>

      <Window title="Members" className="lg:col-span-2">
        <ul className="p-4 space-y-2 text-sm">
          {data.members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 bc-card p-2">
              <Link to={`/u/${m.username}`} className="font-medium hover:underline flex-1 truncate">
                {m.displayName} <span className="text-bc-text-muted">@{m.username}</span>
              </Link>
              <span className="bc-pill text-[10px] uppercase">{m.role}</span>
              {data.viewerRole === 'owner' && m.role !== 'owner' && (
                <Button onClick={() => setRole(m.username, m.role === 'mod' ? 'member' : 'mod')}>
                  {m.role === 'mod' ? 'Demote' : 'Make mod'}
                </Button>
              )}
              {m.role !== 'owner' && (
                <>
                  <Button onClick={() => muteUser(m.username)}>Mute 10m</Button>
                  <Button variant="danger" onClick={() => banUser(m.username)}>Ban</Button>
                </>
              )}
            </li>
          ))}
        </ul>
      </Window>
    </div>
  );
}
