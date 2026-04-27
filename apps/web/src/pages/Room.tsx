import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Send, Settings, Hash } from 'lucide-react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { Avatar } from '@/components/retro/Avatar';
import { Lightbox } from '@/components/retro/Lightbox';
import { ReactionRow } from '@/components/retro/Reactions';
import { MessageActions } from '@/components/retro/MessageActions';
import { useAuth } from '@/store/auth';
import { api, apiUrl, ApiError } from '@/lib/api';
import { connectWs, type WsClient } from '@/lib/ws';
import type { RoomInfo, RoomMember, RoomMessage } from '@/types';
import { renderBody, relativeTime } from '@/lib/text';
import { setTheme } from '@/store/theme';
import { sounds } from '@/lib/sound';
import { toast } from '@/components/retro/Toaster';
import { useT } from '@/i18n';
import type { Key } from '@/i18n/strings';
import { applyDelete, applyEdit, applyReact, toggleMyReaction } from '@/lib/messageOps';

interface RoomPayload {
  room: RoomInfo;
  members: RoomMember[];
  viewerRole: 'owner' | 'mod' | 'member';
}

function errKey(code: string): Key {
  switch (code) {
    case 'cannot_edit':
      return 'err.cannot_edit';
    case 'edit_window_expired':
      return 'err.edit_window_expired';
    case 'invalid_emoji':
      return 'err.invalid_emoji';
    default:
      return 'common.failed';
  }
}

export function Room() {
  const t = useT();
  const { slug } = useParams<{ slug: string }>();
  const me = useAuth((s) => s.me);
  const [data, setData] = useState<RoomPayload | null>(null);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [presence, setPresence] = useState<Set<string>>(new Set());
  const [typing, setTyping] = useState<Set<string>>(new Set());
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const wsRef = useRef<WsClient | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const typingTimers = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!slug) return;
    let alive = true;
    void api<RoomPayload>(`/api/rooms/${slug}`).then((p) => {
      if (!alive) return;
      setData(p);
      setTheme(p.room.theme as never);
    });
    void api<{ messages: RoomMessage[] }>(`/api/rooms/${slug}/messages`).then((r) =>
      alive ? setMessages(r.messages) : null,
    );
    const ws = connectWs(`/ws/room/${slug}`, {
      onMessage: (data) => {
        const ev = data as { type: string } & Record<string, unknown>;
        if (ev.type === 'msg') {
          const m: RoomMessage = {
            id: String(ev.id),
            senderId: String(ev.senderId),
            body: String(ev.body ?? ''),
            kind: (ev.kind as RoomMessage['kind']) ?? 'text',
            createdAt: Number(ev.createdAt ?? Date.now()),
            senderUsername: ev.senderUsername as string,
          };
          setMessages((cur) => [...cur, m]);
          if (m.senderId !== me?.id && me?.soundEnabled !== false) sounds.message();
        } else if (ev.type === 'msg.edit') {
          setMessages((cur) =>
            applyEdit(cur, String(ev.id), String(ev.body ?? ''), Number(ev.editedAt ?? Date.now())),
          );
        } else if (ev.type === 'msg.delete') {
          setMessages((cur) => applyDelete(cur, String(ev.id)));
        } else if (ev.type === 'react') {
          if (!me?.id) return;
          // Skip echoes of our own reaction — applied optimistically at click.
          if (String(ev.userId) === me.id) return;
          setMessages((cur) =>
            applyReact(
              cur,
              {
                id: String(ev.id),
                emoji: String(ev.emoji),
                userId: String(ev.userId),
                action: ev.action === 'removed' ? 'removed' : 'added',
              },
              me.id,
            ),
          );
        } else if (ev.type === 'presence') {
          const arr = Array.isArray(ev.members) ? (ev.members as string[]) : [];
          setPresence(new Set(arr));
        } else if (ev.type === 'typing') {
          const u = String(ev.username ?? '');
          if (!u || u === me?.username) return;
          setTyping((cur) => {
            const next = new Set(cur);
            next.add(u);
            return next;
          });
          if (typingTimers.current[u]) window.clearTimeout(typingTimers.current[u]);
          typingTimers.current[u] = window.setTimeout(() => {
            setTyping((cur) => {
              const n = new Set(cur);
              n.delete(u);
              return n;
            });
          }, 2500);
        } else if (ev.type === 'error') {
          const errCode = String(ev.error ?? 'error');
          if (errCode === 'slowmode') {
            const seconds = Math.ceil(Number(ev.retryInMs ?? 0) / 1000) || 1;
            toast(`${t('err.slowmode')} (${seconds}s)`, 'error');
          } else {
            toast(String(ev.error ?? 'error'), 'error');
          }
        }
      },
    });
    wsRef.current = ws;
    return () => {
      alive = false;
      ws.close();
    };
  }, [slug, me?.id, me?.soundEnabled, me?.username, t]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length]);

  function send(e: FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    wsRef.current?.send({ type: 'msg', body, kind: 'text' });
    setDraft('');
  }

  async function react(id: string, emoji: string) {
    if (!me?.id || !data) return;
    setMessages((cur) => toggleMyReaction(cur, id, emoji).messages);
    try {
      await api(`/api/rooms/${data.room.slug}/messages/${id}/react`, {
        method: 'POST',
        body: { emoji },
      });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'failed';
      toast(t(errKey(code)), 'error');
    }
  }

  async function deleteMessage(id: string) {
    if (!data) return;
    if (!confirm(t('msg.confirmDelete'))) return;
    setMessages((cur) => applyDelete(cur, id));
    try {
      await api(`/api/rooms/${data.room.slug}/messages/${id}`, { method: 'DELETE' });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'failed';
      toast(t(errKey(code)), 'error');
    }
  }

  function startEdit(m: RoomMessage) {
    setEditingId(m.id);
    setEditingDraft(m.body);
  }

  async function commitEdit() {
    if (!editingId || !data) return;
    const id = editingId;
    const body = editingDraft.trim();
    if (!body) {
      setEditingId(null);
      return;
    }
    try {
      await api(`/api/rooms/${data.room.slug}/messages/${id}`, {
        method: 'PATCH',
        body: { body },
      });
      setMessages((cur) => applyEdit(cur, id, body, Date.now()));
      setEditingId(null);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'failed';
      toast(t(errKey(code)), 'error');
    }
  }

  if (!data)
    return (
      <div className="grid h-[60vh] place-items-center text-bc-text-muted animate-twinkle">
        {t('common.loading')}
      </div>
    );

  const { room, members, viewerRole } = data;
  const canMod = viewerRole === 'owner' || viewerRole === 'mod';

  return (
    <div className="px-3 sm:px-6 py-4 max-w-6xl mx-auto w-full grid lg:grid-cols-4 gap-4 flex-1">
      <Window
        title={
          <span className="flex items-center gap-2">
            <Hash size={14} /> {room.name}
          </span>
        }
        className="lg:col-span-3 flex flex-col h-[calc(100vh-7rem)]"
        footer={
          <form onSubmit={send} className="flex gap-2 p-3">
            <input
              className="bc-input flex-1"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                wsRef.current?.send({ type: 'typing' });
              }}
              maxLength={2000}
              placeholder={t('room.placeholder', { slug: room.slug })}
              aria-label={t('room.aria', { name: room.name })}
            />
            <Button type="submit" variant="primary">
              <Send size={14} /> {t('common.send')}
            </Button>
          </form>
        }
      >
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
          {room.description && (
            <div className="bc-card p-3 text-sm text-bc-text-muted">{room.description}</div>
          )}
          {messages.length === 0 ? (
            <p className="text-sm text-bc-text-muted text-center py-10">{t('room.empty')}</p>
          ) : (
            messages.map((m) => {
              const mine = m.senderId === me?.id;
              const editable =
                mine && m.kind === 'text' && Date.now() - m.createdAt < 1000 * 60 * 15;
              return (
                <article
                  key={m.id}
                  className="group flex items-start gap-2"
                  title={new Date(m.createdAt).toLocaleString()}
                >
                  <Avatar src={null} username={m.senderUsername ?? '?'} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-bc-text-muted flex items-center gap-2">
                      <Link
                        to={`/u/${m.senderUsername}`}
                        className="font-medium text-bc-text hover:underline"
                      >
                        @{m.senderUsername}
                      </Link>
                      <span>· {relativeTime(m.createdAt)}</span>
                      {m.editedAt ? <span className="italic">({t('msg.edited')})</span> : null}
                      <span className="ml-auto">
                        <MessageActions
                          canEdit={editable}
                          canDelete={mine || canMod}
                          onEdit={() => startEdit(m)}
                          onDelete={() => void deleteMessage(m.id)}
                          onReact={(e) => void react(m.id, e)}
                        />
                      </span>
                    </div>
                    {m.kind === 'gif' ? (
                      <button
                        type="button"
                        onClick={() => setLightbox(m.body)}
                        className="mt-1 inline-block rounded-md overflow-hidden border border-bc-border focus:outline-none focus:ring-2 focus:ring-bc-accent"
                        aria-label="Open GIF"
                      >
                        <img src={apiUrl(m.body)} alt="gif" className="max-w-xs" loading="lazy" />
                      </button>
                    ) : editingId === m.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void commitEdit();
                        }}
                        className="flex gap-1 mt-1"
                      >
                        <input
                          autoFocus
                          className="bc-input flex-1"
                          value={editingDraft}
                          onChange={(e) => setEditingDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          maxLength={2000}
                        />
                        <Button type="submit" variant="primary">
                          {t('msg.editSave')}
                        </Button>
                        <Button type="button" onClick={() => setEditingId(null)}>
                          {t('msg.editCancel')}
                        </Button>
                      </form>
                    ) : (
                      <div className="mt-1 break-words">{renderBody(m.body)}</div>
                    )}
                    <ReactionRow
                      reactions={m.reactions ?? []}
                      onToggle={(e) => void react(m.id, e)}
                    />
                  </div>
                </article>
              );
            })
          )}
          {typing.size > 0 && (
            <div className="text-xs text-bc-text-muted italic">
              {t('room.typing', { names: [...typing].slice(0, 3).join(', ') })}
            </div>
          )}
        </div>
      </Window>

      <aside className="space-y-4">
        <Window title={t('room.members')}>
          <ul className="p-3 space-y-2 text-sm">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-2">
                <Avatar
                  src={m.avatarUrl}
                  username={m.username}
                  size={24}
                  status={presence.has(m.id) ? 'online' : 'offline'}
                />
                <Link to={`/u/${m.username}`} className="font-medium hover:underline truncate">
                  {m.displayName}
                </Link>
                {m.role !== 'member' && (
                  <span className="bc-pill text-[10px] uppercase">{m.role}</span>
                )}
              </li>
            ))}
          </ul>
        </Window>
        {canMod && (
          <Link to={`/room/${room.slug}/settings`} className="bc-button w-full !justify-center">
            <Settings size={14} /> {t('room.settings')}
          </Link>
        )}
      </aside>
      {lightbox && <Lightbox src={lightbox} alt="GIF" onClose={() => setLightbox(null)} />}
    </div>
  );
}
