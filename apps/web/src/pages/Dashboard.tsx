import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, UserPlus, Users, MessageSquare, Hash } from 'lucide-react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { Avatar } from '@/components/retro/Avatar';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/components/retro/Toaster';
import type { Friend, FriendRequest, RoomInfo } from '@/types';

interface FriendsPayload {
  friends: Friend[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
}

interface RoomsPayload {
  rooms: (RoomInfo & { role: string })[];
}

export function Dashboard() {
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
    const t = setInterval(refresh, 15_000);
    return () => clearInterval(t);
  }, []);

  async function sendRequest(e: FormEvent) {
    e.preventDefault();
    const u = addUser.trim().toLowerCase();
    if (!u) return;
    try {
      const r = await api<{ state: string }>(`/api/friends/request/${u}`, { method: 'POST' });
      toast(r.state === 'accepted' ? 'You are now buddies! ✿' : 'Request sent.');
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
      toast('Failed', 'error');
    }
  }

  return (
    <div className="px-3 sm:px-6 py-5 max-w-6xl mx-auto w-full grid lg:grid-cols-3 gap-5">
      <div className="space-y-5 lg:col-span-2">
        <Window title={<><Users size={14} /> Buddy list</>}>
          <div className="p-4">
            <form onSubmit={sendRequest} className="flex gap-2 mb-4">
              <input
                className="bc-input"
                placeholder="Add a buddy by @username"
                value={addUser}
                onChange={(e) => setAddUser(e.target.value)}
                aria-label="Add buddy"
              />
              <Button type="submit" variant="primary" aria-label="Send request">
                <UserPlus size={14} /> Add
              </Button>
            </form>
            {friends?.incoming?.length ? (
              <section className="mb-4" aria-labelledby="incoming-h">
                <h3 id="incoming-h" className="text-xs uppercase tracking-wide text-bc-text-muted mb-2">
                  Wants to be buddies
                </h3>
                <ul className="space-y-2">
                  {friends.incoming.map((r) => (
                    <li key={r.id} className="flex items-center gap-2 bc-card p-2">
                      <Avatar src={r.requesterAvatarUrl ?? null} username={r.requesterUsername ?? ''} size={28} />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium truncate">{r.requesterDisplayName}</div>
                        <div className="text-xs text-bc-text-muted truncate">@{r.requesterUsername}</div>
                      </div>
                      <Button onClick={() => respond(r.id, 'accept')} variant="primary">Accept</Button>
                      <Button onClick={() => respond(r.id, 'reject')}>Skip</Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {!friends ? (
              <Loading />
            ) : friends.friends.length === 0 ? (
              <EmptyHint
                title="No buddies yet."
                hint="Add someone by their @username — when they accept, they'll show up here with their status and mood."
              />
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
                    <Link to={`/dm/${f.username}`} aria-label={`Chat with ${f.displayName}`}>
                      <Button>
                        <MessageSquare size={14} /> Chat
                      </Button>
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            {friends?.outgoing?.length ? (
              <section className="mt-4">
                <h3 className="text-xs uppercase tracking-wide text-bc-text-muted mb-2">Pending invites</h3>
                <ul className="text-sm text-bc-text-muted space-y-1">
                  {friends.outgoing.map((r) => (
                    <li key={r.id}>
                      You invited <strong>@{r.addresseeUsername}</strong>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </Window>

        <Window title={<><Hash size={14} /> Rooms</>}>
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-bc-text-muted">
                Up to 3 free rooms. Invite-only by default; share an invite code with buddies.
              </p>
              <Button variant="primary" onClick={() => setNewRoomOpen((v) => !v)}>
                <Plus size={14} /> New room
              </Button>
            </div>
            {newRoomOpen && <NewRoomForm onCreated={() => { setNewRoomOpen(false); void refresh(); }} />}
            {!rooms ? (
              <Loading />
            ) : rooms.rooms.length === 0 ? (
              <EmptyHint title="No rooms yet." hint="Make one for your closest friends, or join one with an invite code." />
            ) : (
              <ul className="grid sm:grid-cols-2 gap-2">
                {rooms.rooms.map((r) => (
                  <li key={r.id} className="bc-card p-3">
                    <Link to={`/room/${r.slug}`} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                    <div className="text-xs text-bc-text-muted">
                      {r.role === 'owner' ? 'You own this' : `Role: ${r.role}`} ·{' '}
                      {r.visibility === 'hidden' ? 'hidden' : 'invite-only'} ·{' '}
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
        <Window title="Tips">
          <ul className="p-4 text-sm space-y-2 text-bc-text-muted">
            <li>· Themes save automatically when you change them in your profile.</li>
            <li>· Use <strong>Invisible</strong> when you want to lurk — buddies see you offline.</li>
            <li>· Need quiet? Block + Report from any profile.</li>
          </ul>
        </Window>
      </aside>
    </div>
  );
}

function NewRoomForm({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/api/rooms/', {
        method: 'POST',
        body: { name, slug, description },
      });
      toast('Room created ✿');
      onCreated();
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="bc-card p-3 grid sm:grid-cols-2 gap-2">
      <input className="bc-input" placeholder="Room name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />
      <input className="bc-input" placeholder="slug-like-this" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} required pattern="[a-z0-9-]+" minLength={3} maxLength={32} />
      <input className="bc-input sm:col-span-2" placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={280} />
      <div className="sm:col-span-2 flex justify-end">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Creating…' : 'Create room'}
        </Button>
      </div>
    </form>
  );
}

function JoinRoomForm({ onJoined }: { onJoined: () => void }) {
  const [code, setCode] = useState('');
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api(`/api/rooms/join/${code.trim().toLowerCase()}`, { method: 'POST' });
          toast('Joined ✿');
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
        placeholder="Have an invite code?"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        aria-label="Invite code"
      />
      <Button type="submit">Join</Button>
    </form>
  );
}

function Loading() {
  return <div className="text-sm text-bc-text-muted animate-twinkle">★ Loading…</div>;
}

function EmptyHint({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="bc-card p-4 text-sm text-bc-text-muted">
      <div className="font-medium text-bc-text mb-1">{title}</div>
      {hint}
    </div>
  );
}
