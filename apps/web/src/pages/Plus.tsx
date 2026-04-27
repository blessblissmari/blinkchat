import { Link } from 'react-router-dom';
import { Sparkles, Star } from 'lucide-react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { useAuth } from '@/store/auth';
import { useT } from '@/i18n';

export function Plus() {
  const t = useT();
  const me = useAuth((s) => s.me);
  const isPlus = Boolean(me?.isPlus);

  return (
    <div className="px-3 sm:px-6 py-6 max-w-3xl mx-auto w-full">
      <Window title={t('plus.title')}>
        <div className="p-6 space-y-5">
          <div className="flex items-center gap-3">
            <Sparkles className="bc-nick-plus" size={28} />
            <h1 className="text-3xl font-bold bc-nick-plus">{t('plus.heading')}</h1>
          </div>

          <p className="text-bc-text-muted leading-relaxed">{t('plus.intro')}</p>

          <ul className="grid sm:grid-cols-2 gap-2 text-sm">
            <li className="bc-card !p-3 flex items-start gap-2">
              <Star size={14} className="mt-1 text-bc-accent" />
              <span>{t('plus.feat.nick')}</span>
            </li>
            <li className="bc-card !p-3 flex items-start gap-2">
              <Star size={14} className="mt-1 text-bc-accent" />
              <span>{t('plus.feat.vanity')}</span>
            </li>
            <li className="bc-card !p-3 flex items-start gap-2">
              <Star size={14} className="mt-1 text-bc-accent" />
              <span>{t('plus.feat.gif')}</span>
            </li>
            <li className="bc-card !p-3 flex items-start gap-2">
              <Star size={14} className="mt-1 text-bc-accent" />
              <span>{t('plus.feat.support')}</span>
            </li>
          </ul>

          <div className="bc-card !p-4 text-sm space-y-2">
            <p className="font-semibold">{t('plus.price')}</p>
            <p className="text-bc-text-muted">{t('plus.priceNote')}</p>
          </div>

          {isPlus ? (
            <div className="flex items-center gap-3">
              <span className="bc-pill bc-badge-plus !text-xs">PLUS</span>
              <span className="text-bc-text-muted">{t('plus.alreadyActive')}</span>
              <Link to="/profile">
                <Button variant="primary">{t('plus.openProfile')}</Button>
              </Link>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                variant="primary"
                onClick={() => {
                  window.alert(t('plus.soonBody'));
                }}
              >
                <Sparkles size={14} /> {t('plus.cta')}
              </Button>
              <Link to="/profile">
                <Button>{t('plus.maybeLater')}</Button>
              </Link>
            </div>
          )}

          <p className="text-xs text-bc-text-muted">{t('plus.fineprint')}</p>
        </div>
      </Window>
    </div>
  );
}
