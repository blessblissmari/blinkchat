import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Sparkles, Lock, Heart, Users, Wand2 } from 'lucide-react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { Avatar } from '@/components/retro/Avatar';
import { ThemeSwitcher } from '@/components/retro/ThemeSwitcher';
import { readSavedTheme } from '@/store/theme';
import { useState } from 'react';
import type { Theme } from '@/types';

export function Landing() {
  const [theme, setTheme] = useState<Theme>(readSavedTheme() ?? 'msn-classic');

  return (
    <div className="px-4 sm:px-8 py-8 sm:py-12 max-w-6xl mx-auto w-full">
      <section className="grid md:grid-cols-2 gap-6 md:gap-10 items-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <p className="bc-pill mb-4">
            <Sparkles size={12} /> messenger for the cozy internet
          </p>
          <h1 className="text-4xl sm:text-5xl font-bold leading-tight">
            Your buddy list <span className="text-bc-accent-alt">remembers</span> you.
          </h1>
          <p className="mt-4 text-bc-text-muted max-w-prose">
            BlinkChat is a small, private messenger for friend pods, fandoms, artists, RPers and
            anyone who's tired of corporate servers. Your profile is a tiny site — pick a theme,
            set a mood, leave a guestbook open. Your rooms are invite-only. No phone, no
            verification, no algorithmic shove.
          </p>
          <div className="flex flex-wrap gap-3 mt-6">
            <Link to="/register">
              <Button variant="primary">Create your buddy profile</Button>
            </Link>
            <Link to="/login">
              <Button>I already have one</Button>
            </Link>
            <ThemeSwitcher value={theme} localOnly onChange={setTheme} />
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, delay: 0.05 }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          aria-hidden
        >
          <Window title="🟢 Buddies (3/8)" className="col-span-1">
            <ul className="p-3 space-y-2 text-sm">
              {SAMPLE_BUDDIES.map((b) => (
                <li key={b.username} className="flex items-center gap-2">
                  <Avatar src={null} username={b.username} size={24} status={b.status as never} />
                  <span className="font-medium">{b.displayName}</span>
                  <span className="text-bc-text-muted ml-auto truncate max-w-[8rem]">
                    {b.statusText}
                  </span>
                </li>
              ))}
            </ul>
          </Window>

          <Window title="💬 mari & elena" className="col-span-1">
            <div className="p-3 space-y-2 text-sm">
              <div className="bc-message-bubble">hey hey, online?</div>
              <div className="bc-message-bubble from-me ml-auto">just got back, missed u 🌷</div>
              <div className="bc-message-bubble">brb getting tea — *nudge*</div>
            </div>
          </Window>

          <Window title="✨ Pixel Room" className="col-span-1 sm:col-span-2">
            <div className="p-3 grid grid-cols-3 gap-3 text-xs items-start">
              <div className="bc-pill"><Lock size={12} /> invite-only</div>
              <div className="bc-pill"><Heart size={12} /> 12 cozy</div>
              <div className="bc-pill"><Users size={12} /> 4 online</div>
            </div>
          </Window>
        </motion.div>
      </section>

      <section className="grid sm:grid-cols-3 gap-4 mt-14">
        <Card icon={<Lock size={18} />} title="Privacy first">
          No phone. No ID. Minimum data. Block & report at any time. Rooms are invite-only, hidden
          ones are hidden — there is no public global feed.
        </Card>
        <Card icon={<Wand2 size={18} />} title="Your profile is a tiny site">
          Pick a theme, drop in three favorite GIFs, set your mood. Friends sign your guestbook
          like 2003.
        </Card>
        <Card icon={<Sparkles size={18} />} title="Built for tiny communities">
          Made for friend pods of 4, art servers of 30, fandoms of 50. Not for cities of 200k.
        </Card>
      </section>

      <section className="grid sm:grid-cols-2 gap-4 mt-10">
        <Window title="Why not Discord?">
          <div className="p-4 text-sm text-bc-text-muted leading-relaxed">
            <p>
              Discord is a town square. BlinkChat is a buddy list. We don&apos;t replace it — we&apos;re
              for the chats Discord is too loud for. Smaller windows. Closer friends. The good
              parts of MSN, ICQ and MySpace, without the bad parts of 2007 web.
            </p>
          </div>
        </Window>
        <Window title="Free now, plus later">
          <div className="p-4 text-sm text-bc-text-muted leading-relaxed">
            <p>
              MVP is free for everyone: chat, profile, up to 3 rooms, every theme, GIFs. A future
              <span className="font-medium text-bc-text"> BlinkChat Plus </span>
              will add animated nicks, more rooms, sound packs, custom cursors and bigger archives —
              but we will <em>never</em> hide presence, blocking or moderation behind a paywall.
            </p>
          </div>
        </Window>
      </section>

      <footer className="text-center text-xs text-bc-text-muted mt-16 pb-6">
        Built with care on Cloudflare Workers, Pages, D1, R2, Durable Objects. Free tier all the way.
      </footer>
    </div>
  );
}

const SAMPLE_BUDDIES = [
  { username: 'mari', displayName: 'mari ✿', status: 'online', statusText: 'cozy hours' },
  { username: 'elena', displayName: 'elena.zip', status: 'away', statusText: 'brb tea' },
  { username: 'cy_b3r', displayName: 'cy_b3r', status: 'busy', statusText: 'rendering' },
];

function Card({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <article className="bc-card p-5">
      <div className="flex items-center gap-2 font-semibold mb-2 text-bc-accent-alt">
        {icon} {title}
      </div>
      <p className="text-sm text-bc-text-muted">{children}</p>
    </article>
  );
}
