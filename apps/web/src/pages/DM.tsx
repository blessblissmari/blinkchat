import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Bell, Send } from 'lucide-react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { Avatar } from '@/components/retro/Avatar';
import { Lightbox } from '@/components/retro/Lightbox';
import { ReactionRow } from '@/components/retro/Reactions';
import { MessageActions } from '@/components/retro/MessageActions';
import { WinkPicker, winkDisplay } from '@/components/retro/WinkPicker';
import { api, apiUrl, ApiError } from '@/lib/api';
import { connectWs, type WsClient } from '@/lib/ws';
import { useAuth } from '@/store/auth';
import type { Message, PublicProfile } from '@/types';
import { renderBody, relativeTime } from '@/lib/text';
import { sounds } from '@/lib/sound';
import { toast } from '@/components/retro/Toaster';
import { useT } from '@/i18n';
import type { Key } from '@/i18n/strings';
import { applyDelete, applyEdit, applyReact, toggleMyReaction } from '@/lib/messageOps';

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

export function DM() {
  const t = useT();
  const { username } = useParams<{ username: string }>();
  const me = useAuth((s) => s.me);
  const [messages, setMessages] = useState<Message[]>([]);
  const [buddy, setBuddy] = useState<PublicProfile | null>(null);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState<string | null>(null);
  const [nudging, setNudging] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [floatingWink, setFloatingWink] = useState<{ emoji: string; key: number } | null>(null);
  const wsRef = useRef<WsClient | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const typingClear = useRef<number | null>(null);

  useEffect(() => {
    if (!username) return;
    setMessages([]);
    let alive = true;
    void api<PublicProfile>(`/api/users/by-username/${username}`).then((p) => {
      if (alive) setBuddy(p);
    });
    void api<{ messages: Message[] }>(`/api/dms/with/${username}/messages`).then((r) => {
      if (alive) setMessages(r.messages);
    });

    const ws = connectWs(`/ws/dm/${username}`, {
      onMessage: (data: unknown) => {
        const ev = data as { type: string } & Record<string, unknown>;
        if (ev.type === 'msg') {
          const m: Message = {
            id: String(ev.id),
            senderId: String(ev.senderId),
            body: String(ev.body ?? ''),
            kind: (ev.kind as Message['kind']) ?? 'text',
            createdAt: Number(ev.createdAt ?? Date.now()),
          };
          setMessages((cur) => [...cur, m]);
          if (m.senderId !== me?.id && me?.soundEnabled !== false) {
            if (m.kind === 'nudge') {
              sounds.nudge();
              setNudging(true);
              setTimeout(() => setNudging(false), 700);
            } else if (m.kind === 'wink') {
              sounds.message();
              const display = winkDisplay(m.body);
              if (display) setFloatingWink({ emoji: display.emoji, key: Date.now() });
            } else {
              sounds.message();
            }
          }
        } else if (ev.type === 'msg.edit') {
          setMessages((cur) => applyEdit(cur, String(ev.id), String(ev.body ?? ''), Number(ev.editedAt ?? Date.now())));
        } else if (ev.type === 'msg.delete') {
          setMessages((cur) => applyDelete(cur, String(ev.id)));
        } else if (ev.type === 'react') {
          if (!me?.id) return;
          // Skip echoes of our own reaction — the click site applied an
          // optimistic toggle already; replaying the server event would
          // double-count it.
          if (String(ev.userId) === me.id) return;
          setMessages((cur) =>
            applyReact(cur, {
              id: String(ev.id),
              emoji: String(ev.emoji),
              userId: String(ev.userId),
              action: ev.action === 'removed' ? 'removed' : 'added',
            }, me.id),
          );
        } else if (ev.type === 'typing') {
          const tu = String(ev.username ?? '');
          if (tu && tu !== me?.username) {
            setTyping(tu);
            if (typingClear.current) window.clearTimeout(typingClear.current);
            typingClear.current = window.setTimeout(() => setTyping(null), 2500);
          }
        }
      },
    });
    wsRef.current = ws;
    return () => {
      alive = false;
      ws.close();
    };
  }, [username, me?.id, me?.soundEnabled, me?.username]);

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

  function nudge() {
    if (!wsRef.current?.isOpen()) {
      toast(t('dm.notConnected'), 'error');
      return;
    }
    wsRef.current.send({ type: 'nudge' });
    sounds.nudge();
    setNudging(true);
    setTimeout(() => setNudging(false), 700);
  }

  function sendWink(name: string) {
    if (!wsRef.current?.isOpen()) {
      toast(t('dm.notConnected'), 'error');
      return;
    }
    wsRef.current.send({ type: 'wink', name });
    const display = winkDisplay(name);
    if (display) setFloatingWink({ emoji: display.emoji, key: Date.now() });
    sounds.message();
  }

  async function react(id: string, emoji: string) {
    if (!me?.id) return;
    setMessages((cur) => toggleMyReaction(cur, id, emoji).messages);
    try {
      await api(`/api/dms/messages/${id}/react`, { method: 'POST', body: { emoji } });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'failed';
      toast(t(errKey(code)), 'error');
    }
  }

  async function deleteMessage(id: string) {
    if (!confirm(t('msg.confirmDelete'))) return;
    setMessages((cur) => applyDelete(cur, id));
    try {
      await api(`/api/dms/messages/${id}`, { method: 'DELETE' });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'failed';
      toast(t(errKey(code)), 'error');
    }
  }

  function startEdit(m: Message) {
    setEditingId(m.id);
    setEditingDraft(m.body);
  }

  async function commitEdit() {
    if (!editingId) return;
    const id = editingId;
    const body = editingDraft.trim();
    if (!body) {
      setEditingId(null);
      return;
    }
    try {
      await api(`/api/dms/messages/${id}`, { method: 'PATCH', body: { body } });
      setMessages((cur) => applyEdit(cur, id, body, Date.now()));
      setEditingId(null);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'failed';
      toast(t(errKey(code)), 'error');
    }
  }

  const title = useMemo(
    () => (
      <span className="flex items-center gap-2">
        <Avatar src={buddy?.avatarUrl ?? null} username={buddy?.username ?? username ?? ''} size={20} status={buddy?.status} />
        {buddy?.displayName ?? username}
        {buddy?.statusText && <span className="text-xs text-white/80">· {buddy.statusText}</span>}
      </span>
    ),
    [buddy, username],
  );

  return (
    <div
      className={`px-3 sm:px-6 py-4 max-w-3xl mx-auto w-full flex-1 flex relative ${
        nudging ? 'animate-nudge' : ''
      }`}
    >
      {floatingWink && (
        <span
          key={floatingWink.key}
          aria-hidden
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-24 text-5xl animate-winkFloat"
          onAnimationEnd={() => setFloatingWink(null)}
        >
          {floatingWink.emoji}
        </span>
      )}
      <Window title={title} className="flex-1 flex flex-col h-[calc(100vh-7rem)] sm:h-[calc(100vh-9rem)]">
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-2">
          {messages.length === 0 ? (
            <p className="text-sm text-bc-text-muted text-center py-10">
              {t('dm.empty', { name: buddy?.displayName ?? username ?? '' })}
            </p>
          ) : (
            messages.map((m) => {
              const mine = m.senderId === me?.id;
              const editable =
                mine && m.kind === 'text' && Date.now() - m.createdAt < 1000 * 60 * 15;
              if (m.kind === 'nudge') {
                return (
                  <div key={m.id} className="flex justify-center" title={new Date(m.createdAt).toLocaleString()}>
                    <div className="bc-pill text-xs">
                      <Bell size={12} /> {mine ? t('common.you') : (buddy?.displayName ?? '@' + username)}{' '}
                      {t('dm.nudge.sentBy')} · {relativeTime(m.createdAt)}
                    </div>
                  </div>
                );
              }
              if (m.kind === 'wink') {
                const display = winkDisplay(m.body);
                return (
                  <div key={m.id} className="flex justify-center" title={new Date(m.createdAt).toLocaleString()}>
                    <div className="bc-pill text-xs">
                      <span aria-hidden>{display?.emoji ?? '✨'}</span>{' '}
                      {mine ? t('common.you') : (buddy?.displayName ?? '@' + username)}{' '}
                      {t('dm.wink.sentBy')} · {relativeTime(m.createdAt)}
                    </div>
                  </div>
                );
              }
              return (
                <div
                  key={m.id}
                  className={`group flex items-end gap-1 ${mine ? 'justify-end' : 'justify-start'}`}
                  title={new Date(m.createdAt).toLocaleString()}
                >
                  {mine && (
                    <MessageActions
                      canEdit={editable}
                      canDelete
                      onEdit={() => startEdit(m)}
                      onDelete={() => void deleteMessage(m.id)}
                      onReact={(e) => void react(m.id, e)}
                      align="right"
                    />
                  )}
                  <div className={`flex flex-col ${mine ? 'items-end' : 'items-start'} max-w-[75%]`}>
                    {m.kind === 'gif' ? (
                      <button
                        type="button"
                        onClick={() => setLightbox(m.body)}
                        className="block rounded-md overflow-hidden border border-bc-border focus:outline-none focus:ring-2 focus:ring-bc-accent"
                        aria-label="Open GIF"
                      >
                        <img src={apiUrl(m.body)} alt="gif" className="max-w-full" loading="lazy" />
                      </button>
                    ) : editingId === m.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void commitEdit();
                        }}
                        className="flex gap-1 w-full"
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
                      <div className={`bc-message-bubble ${mine ? 'from-me' : ''}`}>
                        {renderBody(m.body)}
                        {m.editedAt ? (
                          <span className="ml-1 text-[10px] opacity-70 italic">({t('msg.edited')})</span>
                        ) : null}
                      </div>
                    )}
                    <ReactionRow reactions={m.reactions ?? []} onToggle={(e) => void react(m.id, e)} />
                  </div>
                  {!mine && (
                    <MessageActions
                      onReact={(e) => void react(m.id, e)}
                    />
                  )}
                </div>
              );
            })
          )}
          {typing && (
            <div className="text-xs text-bc-text-muted italic">{t('dm.typing', { name: typing })}</div>
          )}
        </div>
        <form onSubmit={send} className="flex gap-2 p-3 border-t border-bc-border flex-wrap">
          <input
            className="bc-input flex-1 min-w-[160px]"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              wsRef.current?.send({ type: 'typing' });
            }}
            placeholder={t('dm.placeholder')}
            aria-label={t('dm.placeholder')}
            maxLength={2000}
          />
          <WinkPicker onSend={sendWink} />
          <Button type="button" onClick={nudge} title={t('dm.nudge')} aria-label={t('dm.nudge')}>
            <Bell size={14} /> {t('dm.nudge')}
          </Button>
          <Button type="submit" variant="primary" aria-label={t('common.send')}>
            <Send size={14} /> {t('common.send')}
          </Button>
        </form>
      </Window>
      {lightbox && <Lightbox src={lightbox} alt="GIF" onClose={() => setLightbox(null)} />}
    </div>
  );
}
