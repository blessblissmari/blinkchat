import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, UserPlus, Users, MessageSquare, Hash } from 'lucide-react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { Avatar } from '@/components/retro/Avatar';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/components/retro/Toaster';
import type { Friend, FriendRequest, RoomInfo } from '@/types';
import { useT } from '@/i18n';

interface FriendsPayload {
  friends: Friend[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
}

interface RoomsPayload {
  rooms: (RoomInfo & { role: string })[];
}

export function Dashboard() {
  const t = useT();
  const [friends, setFriends] = useState<FriendsPayload | null>(null);
  const [rooms, setRooms] = useState<RoomsPayload | null>(null);
  const [addUser, setAddUser] = useState('');
  const [newRoomOpen, setNewRoomOpen] = useState(false);

  async function refresh() {
    try {
      const [f, r] = await Promise.all([
        api<FriendsPayload>('/api/friends/'),
        api<RoomsPayload>('/api/rooms/'),
      ]);
      setFriends(f);
      setRooms(r);
    } catch {
      // ignore — show empty state
    }
  }

  useEffect(() => {
    void refresh();
    const id = setInterval(refresh, 15_000);
    return () => clearInterval(id);
  }, []);

  async function sendRequest(e: FormEvent) {
    e.preventDefault();
    const u = addUser.trim().toLowerCase();
    if (!u) return;
    try {
      const r = await api<{ state: string }>(`/api/friends/request/${u}`, { method: 'POST' });
      toast(r.state === 'accepted' ? t('pp.becameBuddies') : t('pp.requestSent'));
      setAddUser('');
      void refresh();
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    }
  }

  async function respond(id: string, action: 'accept' | 'reject') {
    try {
      await api(`/api/friends/${action}/${id}`, { method: 'POST' });
      void refresh();
    } catch {
      toast(t('common.failed'), 'error');
    }
  }

  return (
    <div className="px-3 sm:px-6 py-5 max-w-6xl mx-auto w-full grid lg:grid-cols-3 gap-5">
      <div className="space-y-5 lg:col-span-2">
        <Window title={<><Users size={14} /> {t('dash.buddies')}</>}>
          <div className="p-4">
            <form onSubmit={sendRequest} className="flex gap-2 mb-4">
              <input
                className="bc-input"
                placeholder={t('dash.addBuddy')}
                value={addUser}
                onChange={(e) => setAddUser(e.target.value)}
                aria-label={t('dash.addBuddy')}
              />
              <Button type="submit" variant="primary" aria-label={t('common.add')}>
                <UserPlus size={14} /> {t('common.add')}
              </Button>
            </form>
            {friends?.incoming?.length ? (
              <section className="mb-4" aria-labelledby="incoming-h">
                <h3 id="incoming-h" className="text-xs uppercase tracking-wide text-bc-text-muted mb-2">
                  {t('dash.incomingTitle')}
                </h3>
                <ul className="space-y-2">
                  {friends.incoming.map((r) => (
                    <li key={r.id} className="flex items-center gap-2 bc-card p-2">
                      <Avatar src={r.requesterAvatarUrl ?? null} username={r.requesterUsername ?? ''} size={28} />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium truncate">{r.requesterDisplayName}</div>
                        <div className="text-xs text-bc-text-muted truncate">@{r.requesterUsername}</div>
                      </div>
                      <Button onClick={() => respond(r.id, 'accept')} variant="primary">{t('common.accept')}</Button>
                      <Button onClick={() => respond(r.id, 'reject')}>{t('common.skip')}</Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {!friends ? (
              <Loading />
            ) : friends.friends.length === 0 ? (
              <EmptyHint title={t('dash.empty.buddies.title')} hint={t('dash.empty.buddies.hint')} />
            ) : (
              <ul className="grid sm:grid-cols-2 gap-2">
                {friends.friends.map((f) => (
                  <li key={f.id} className="bc-card flex items-center gap-3 p-3">
                    <Avatar src={f.avatarUrl} username={f.username} size={36} status={f.status} />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{f.displayName}</div>
                      <div className="text-xs text-bc-text-muted truncate">
                        @{f.username}
                        {f.statusText ? ` · ${f.statusText}` : ''}
                      </div>
                    </div>
                    <Link to={`/dm/${f.username}`} aria-label={`${t('pp.action.chat')} — ${f.displayName}`}>
                      <Button>
                        <MessageSquare size={14} /> {t('pp.action.chat')}
                      </Button>
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            {friends?.outgoing?.length ? (
              <section className="mt-4">
                <h3 className="text-xs uppercase tracking-wide text-bc-text-muted mb-2">{t('dash.outgoing')}</h3>
                <ul className="text-sm text-bc-text-muted space-y-1">
                  {friends.outgoing.map((r) => (
                    <li key={r.id}>{t('dash.outgoing.line', { name: r.addresseeUsername ?? '' })}</li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </Window>

        <Window title={<><Hash size={14} /> {t('dash.rooms')}</>}>
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-bc-text-muted">{t('dash.rooms.note')}</p>
              <Button variant="primary" onClick={() => setNewRoomOpen((v) => !v)}>
                <Plus size={14} /> {t('dash.rooms.new')}
              </Button>
            </div>
            {newRoomOpen && <NewRoomForm onCreated={() => { setNewRoomOpen(false); void refresh(); }} />}
            {!rooms ? (
              <Loading />
            ) : rooms.rooms.length === 0 ? (
              <EmptyHint title={t('dash.rooms.empty.title')} hint={t('dash.rooms.empty.hint')} />
            ) : (
              <ul className="grid sm:grid-cols-2 gap-2">
                {rooms.rooms.map((r) => (
                  <li key={r.id} className="bc-card p-3">
                    <Link to={`/room/${r.slug}`} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                    <div className="text-xs text-bc-text-muted">
                      {r.role === 'owner' ? t('dash.room.role.owner') : t('dash.room.role.other', { role: r.role })} ·{' '}
                      {r.visibility === 'hidden' ? 'hidden' : t('landing.demo.invite')} ·{' '}
                      <span>{r.theme}</span>
                    </div>
                    {r.description && (
                      <p className="text-sm mt-1 line-clamp-2">{r.description}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <JoinRoomForm onJoined={refresh} />
          </div>
        </Window>
      </div>

      <aside className="space-y-5">
        <Window title={t('dash.tips.title')}>
          <ul className="p-4 text-sm space-y-2 text-bc-text-muted">
            <li>· {t('dash.tips.1')}</li>
            <li>· {t('dash.tips.2')}</li>
            <li>· {t('dash.tips.3')}</li>
          </ul>
        </Window>
      </aside>
    </div>
  );
}

function NewRoomForm({ onCreated }: { onCreated: () => void }) {
  const t = useT();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/api/rooms/', { method: 'POST', body: { name, slug, description } });
      toast(t('ok.roomCreated'));
      onCreated();
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="bc-card p-3 grid sm:grid-cols-2 gap-2">
      <input className="bc-input" placeholder={t('dash.newRoom.namePh')} value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />
      <input className="bc-input" placeholder={t('dash.newRoom.slugPh')} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} required pattern="[a-z0-9-]+" minLength={3} maxLength={32} />
      <input className="bc-input sm:col-span-2" placeholder={t('dash.newRoom.descPh')} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={280} />
      <div className="sm:col-span-2 flex justify-end">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? t('dash.newRoom.busy') : t('dash.newRoom.create')}
        </Button>
      </div>
    </form>
  );
}

function JoinRoomForm({ onJoined }: { onJoined: () => void }) {
  const t = useT();
  const [code, setCode] = useState('');
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api(`/api/rooms/join/${code.trim().toLowerCase()}`, { method: 'POST' });
          toast(t('ok.roomJoined'));
          setCode('');
          onJoined();
        } catch (err) {
          if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
        }
      }}
      className="flex gap-2 items-center"
    >
      <input
        className="bc-input"
        placeholder={t('dash.room.invitePh')}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        aria-label={t('dash.room.invitePh')}
      />
      <Button type="submit">{t('dash.room.join')}</Button>
    </form>
  );
}

function Loading() {
  return <div className="text-sm text-bc-text-muted animate-twinkle">★ …</div>;
}

function EmptyHint({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="bc-card p-4 text-sm text-bc-text-muted">
      <div className="font-medium text-bc-text mb-1">{title}</div>
      {hint}
    </div>
  );
}
