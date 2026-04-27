import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import {
  currentPushState,
  pushSupported,
  sendTestPush,
  subscribePush,
  unsubscribePush,
  type PushState,
} from '@/lib/push';
import { useT } from '@/i18n';
import { toast } from '@/components/retro/Toaster';
import { Button } from '@/components/retro/Button';

/**
 * Tiny on/off toggle for Web Push, with a "send test" action when subscribed.
 * Hidden if the runtime doesn't support push or the server hasn't configured
 * VAPID keys yet.
 */
export function PushToggle() {
  const t = useT();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!pushSupported()) {
      setState('unsupported');
      return;
    }
    void currentPushState().then(setState);
  }, []);

  if (!state || state === 'unsupported' || state === 'disabled-server') return null;

  const subscribed = state === 'subscribed';
  const denied = state === 'denied';

  const onToggle = async () => {
    setBusy(true);
    try {
      const next = subscribed ? await unsubscribePush() : await subscribePush();
      setState(next);
      if (next === 'subscribed') toast(t('push.toggle.on'));
      else if (next === 'unsubscribed') toast(t('push.toggle.off'));
      else if (next === 'denied') toast(t('push.toggle.denied'));
    } catch {
      toast(t('push.toggle.error'));
    } finally {
      setBusy(false);
    }
  };

  const onTest = async () => {
    setBusy(true);
    try {
      const r = await sendTestPush();
      toast(`${t('push.test.sent')} (${r.sent})`);
    } catch {
      toast(t('push.toggle.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant={subscribed ? 'primary' : 'default'}
        onClick={onToggle}
        disabled={busy || denied}
        aria-pressed={subscribed}
      >
        {subscribed ? <Bell size={14} /> : <BellOff size={14} />}
        <span className="ml-1.5">
          {denied ? t('push.toggle.denied') : subscribed ? t('push.toggle.on') : t('push.toggle.subscribe')}
        </span>
      </Button>
      {subscribed && (
        <Button onClick={onTest} disabled={busy}>
          {t('push.test.button')}
        </Button>
      )}
    </div>
  );
}
