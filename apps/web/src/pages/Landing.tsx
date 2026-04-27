import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Sparkles, Lock, Heart, Users, Wand2 } from 'lucide-react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { Avatar } from '@/components/retro/Avatar';
import { ThemeSwitcher } from '@/components/retro/ThemeSwitcher';
import { LangSwitcher } from '@/components/retro/LangSwitcher';
import { readSavedTheme } from '@/store/theme';
import { useState } from 'react';
import type { Theme } from '@/types';
import { useT } from '@/i18n';

export function Landing() {
  const [theme, setTheme] = useState<Theme>(readSavedTheme() ?? 'msn-classic');
  const t = useT();

  return (
    <div className="px-4 sm:px-8 py-8 sm:py-12 max-w-6xl mx-auto w-full">
      <section className="grid md:grid-cols-2 gap-6 md:gap-10 items-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <p className="bc-pill mb-4">
            <Sparkles size={12} /> {t('landing.pill')}
          </p>
          <h1 className="text-4xl sm:text-5xl font-bold leading-tight">
            {t('landing.h1.before')}{' '}
            <span className="text-bc-accent-alt">{t('landing.h1.accent')}</span>{' '}
            {t('landing.h1.after')}
          </h1>
          <p className="mt-2 text-sm text-bc-text-muted">{t('brand.tagline')}</p>
          <p className="mt-4 text-bc-text-muted max-w-prose">{t('landing.lead')}</p>
          <div className="flex flex-wrap gap-3 mt-6">
            <Link to="/register">
              <Button variant="primary">{t('landing.cta.primary')}</Button>
            </Link>
            <Link to="/login">
              <Button>{t('landing.cta.secondary')}</Button>
            </Link>
            <ThemeSwitcher value={theme} localOnly onChange={setTheme} />
            <LangSwitcher />
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, delay: 0.05 }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          aria-hidden
        >
          <Window title={t('landing.demo.buddies')} className="col-span-1">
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

          <Window title={t('landing.demo.dm')} className="col-span-1">
            <div className="p-3 space-y-2 text-sm">
              <div className="bc-message-bubble">{t('landing.demo.dm.1')}</div>
              <div className="bc-message-bubble from-me ml-auto">{t('landing.demo.dm.2')}</div>
              <div className="bc-message-bubble">{t('landing.demo.dm.3')}</div>
            </div>
          </Window>

          <Window title={t('landing.demo.room')} className="col-span-1 sm:col-span-2">
            <div className="p-3 grid grid-cols-3 gap-3 text-xs items-start">
              <div className="bc-pill">
                <Lock size={12} /> {t('landing.demo.invite')}
              </div>
              <div className="bc-pill">
                <Heart size={12} /> {t('landing.demo.cozy')}
              </div>
              <div className="bc-pill">
                <Users size={12} /> {t('landing.demo.online')}
              </div>
            </div>
          </Window>
        </motion.div>
      </section>

      <section className="grid sm:grid-cols-3 gap-4 mt-14">
        <Card icon={<Lock size={18} />} title={t('landing.card.privacy.title')}>
          {t('landing.card.privacy.body')}
        </Card>
        <Card icon={<Wand2 size={18} />} title={t('landing.card.profile.title')}>
          {t('landing.card.profile.body')}
        </Card>
        <Card icon={<Sparkles size={18} />} title={t('landing.card.tiny.title')}>
          {t('landing.card.tiny.body')}
        </Card>
      </section>

      <section className="grid sm:grid-cols-2 gap-4 mt-10">
        <Window title={t('landing.why.title')}>
          <div className="p-4 text-sm text-bc-text-muted leading-relaxed">
            <p>{t('landing.why.body')}</p>
          </div>
        </Window>
        <Window title={t('landing.plus.title')}>
          <div className="p-4 text-sm text-bc-text-muted leading-relaxed">
            <p>{t('landing.plus.body')}</p>
          </div>
        </Window>
      </section>

      <footer className="text-center text-xs text-bc-text-muted mt-16 pb-6">
        {t('landing.foot')}
      </footer>
    </div>
  );
}

const SAMPLE_BUDDIES = [
  { username: 'mari', displayName: 'mari ✿', status: 'online', statusText: 'cozy hours' },
  { username: 'elena', displayName: 'elena.zip', status: 'away', statusText: 'brb tea' },
  { username: 'cy_b3r', displayName: 'cy_b3r', status: 'busy', statusText: 'rendering' },
];

function Card({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <article className="bc-card p-5">
      <div className="flex items-center gap-2 font-semibold mb-2 text-bc-accent-alt">
        {icon} {title}
      </div>
      <p className="text-sm text-bc-text-muted">{children}</p>
    </article>
  );
}
