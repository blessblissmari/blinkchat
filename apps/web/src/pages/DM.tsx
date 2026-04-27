import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Bell, Send } from 'lucide-react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { Avatar } from '@/components/retro/Avatar';
import { api } from '@/lib/api';
import { connectWs, type WsClient } from '@/lib/ws';
import { useAuth } from '@/store/auth';
import type { Message, PublicProfile } from '@/types';
import { renderBody, relativeTime } from '@/lib/text';
import { sounds } from '@/lib/sound';
import { toast } from '@/components/retro/Toaster';
import { useT } from '@/i18n';

export function DM() {
  const t = useT();
  const { username } = useParams<{ username: string }>();
  const me = useAuth((s) => s.me);
  const [messages, setMessages] = useState<Message[]>([]);
  const [buddy, setBuddy] = useState<PublicProfile | null>(null);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState<string | null>(null);
  const [nudging, setNudging] = useState(false);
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
            } else {
              sounds.message();
            }
          }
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
    <div className={`px-3 sm:px-6 py-4 max-w-3xl mx-auto w-full flex-1 flex ${nudging ? 'animate-nudge' : ''}`}>
      <Window title={title} className="flex-1 flex flex-col h-[calc(100vh-7rem)] sm:h-[calc(100vh-9rem)]">
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-2">
          {messages.length === 0 ? (
            <p className="text-sm text-bc-text-muted text-center py-10">
              {t('dm.empty', { name: buddy?.displayName ?? username ?? '' })}
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.senderId === me?.id ? 'justify-end' : 'justify-start'}`}
                title={new Date(m.createdAt).toLocaleString()}
              >
                {m.kind === 'nudge' ? (
                  <div className="bc-pill text-xs">
                    <Bell size={12} /> {m.senderId === me?.id ? t('common.you') : (buddy?.displayName ?? '@' + username)} {t('dm.nudge.sentBy')} ·{' '}
                    {relativeTime(m.createdAt)}
                  </div>
                ) : m.kind === 'gif' ? (
                  <img
                    src={m.body}
                    alt="gif"
                    className="max-w-[60%] rounded-md border border-bc-border"
                    loading="lazy"
                  />
                ) : (
                  <div className={`bc-message-bubble ${m.senderId === me?.id ? 'from-me' : ''}`}>
                    {renderBody(m.body)}
                  </div>
                )}
              </div>
            ))
          )}
          {typing && (
            <div className="text-xs text-bc-text-muted italic">{t('dm.typing', { name: typing })}</div>
          )}
        </div>
        <form onSubmit={send} className="flex gap-2 p-3 border-t border-bc-border">
          <input
            className="bc-input flex-1"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              wsRef.current?.send({ type: 'typing' });
            }}
            placeholder={t('dm.placeholder')}
            aria-label={t('dm.placeholder')}
            maxLength={2000}
          />
          <Button type="button" onClick={nudge} title={t('dm.nudge')} aria-label={t('dm.nudge')}>
            <Bell size={14} /> {t('dm.nudge')}
          </Button>
          <Button type="submit" variant="primary" aria-label={t('common.send')}>
            <Send size={14} /> {t('common.send')}
          </Button>
        </form>
      </Window>
    </div>
  );
}
