import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { Avatar } from '@/components/retro/Avatar';
import { Badge } from '@/components/retro/Badge';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/components/retro/Toaster';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { clearBadgeCatalog } from '@/lib/badges';

interface CatalogBadge {
  id: string;
  label: string;
  description: string | null;
  emoji: string | null;
  kind: 'classic' | 'plus' | string;
  createdAt: number;
}

interface UserBadgeRow extends CatalogBadge {
  owned: boolean;
}

interface UserPayload {
  user: { id: string; username: string };
  badges: UserBadgeRow[];
}

export function AdminBadges() {
  const t = useT();
  const me = useAuth((s) => s.me);
  const navigate = useNavigate();
  const [catalog, setCatalog] = useState<CatalogBadge[]>([]);
  const [username, setUsername] = useState('');
  const [target, setTarget] = useState<UserPayload | null>(null);
  const [loading, setLoading] = useState(false);

  // Frontend gate. Server enforces ADMIN_USERNAMES anyway.
  useEffect(() => {
    if (me && me.isAdmin === false) navigate('/dashboard', { replace: true });
  }, [me, navigate]);

  const loadCatalog = useCallback(async () => {
    try {
      const r = await api<{ badges: CatalogBadge[] }>('/api/admin/badges');
      setCatalog(r.badges);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) navigate('/dashboard', { replace: true });
      else toast(t('common.failed'), 'error');
    }
  }, [navigate, t]);
  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  async function searchUser(e: FormEvent) {
    e.preventDefault();
    const u = username.trim().toLowerCase();
    if (!u) return;
    setLoading(true);
    try {
      const r = await api<UserPayload>(`/api/admin/users/${encodeURIComponent(u)}/badges`);
      setTarget(r);
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
      setTarget(null);
    } finally {
      setLoading(false);
    }
  }

  async function toggle(badgeId: string, owned: boolean) {
    if (!target) return;
    try {
      if (owned) {
        await api(`/api/admin/users/${target.user.username}/badges/${badgeId}`, { method: 'DELETE' });
      } else {
        await api(`/api/admin/users/${target.user.username}/badges`, {
          method: 'POST',
          body: { id: badgeId },
        });
      }
      clearBadgeCatalog();
      const r = await api<UserPayload>(`/api/admin/users/${target.user.username}/badges`);
      setTarget(r);
      toast(owned ? t('badges.admin.revoked') : t('badges.admin.granted'));
    } catch (err) {
      if (err instanceof ApiError) toast(err.code.replace(/_/g, ' '), 'error');
    }
  }

  return (
    <div className="p-3 sm:p-5 max-w-3xl mx-auto w-full space-y-4">
      <Window title={t('badges.admin.title')}>
        <p className="text-sm text-bc-text-muted px-2 pt-2">{t('badges.admin.hint')}</p>

        <form onSubmit={searchUser} className="p-2 flex gap-2">
          <input
            className="bc-input flex-1"
            placeholder={t('badges.admin.searchPh')}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            pattern="[a-zA-Z0-9_]+"
            minLength={3}
            maxLength={20}
          />
          <Button type="submit" variant="primary" disabled={loading}>
            {t('badges.admin.search')}
          </Button>
        </form>

        {target ? (
          <div className="p-2 space-y-3">
            <div className="flex items-center gap-3 bc-card p-2">
              <Avatar src={null} username={target.user.username} size={32} status="online" />
              <div>
                <div className="text-sm font-medium">@{target.user.username}</div>
                <div className="flex flex-wrap gap-1 mt-1">
                  {target.badges.filter((b) => b.owned).map((b) => (
                    <Badge key={b.id} id={b.id} />
                  ))}
                  {target.badges.filter((b) => b.owned).length === 0 ? (
                    <span className="text-xs text-bc-text-muted">{t('badges.admin.none')}</span>
                  ) : null}
                </div>
              </div>
            </div>

            <ul className="grid sm:grid-cols-2 gap-2">
              {target.badges.map((b) => (
                <li key={b.id} className="bc-card p-2 flex items-center gap-2">
                  <Badge id={b.id} />
                  <span className="text-xs text-bc-text-muted flex-1 truncate" title={b.description ?? ''}>
                    {b.description}
                  </span>
                  <Button
                    type="button"
                    variant={b.owned ? undefined : 'primary'}
                    onClick={() => toggle(b.id, b.owned)}
                  >
                    {b.owned ? t('badges.admin.revoke') : t('badges.admin.grant')}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Window>

      <Window title={t('badges.admin.catalog')}>
        <ul className="p-2 space-y-1">
          {catalog.map((b) => (
            <li key={b.id} className="flex items-center gap-2 text-sm">
              <Badge id={b.id} />
              <span className="text-bc-text-muted">{b.description}</span>
              <span className="ml-auto text-xs text-bc-text-muted">{b.kind}</span>
            </li>
          ))}
          {catalog.length === 0 ? (
            <li className="text-xs text-bc-text-muted">{t('badges.admin.empty')}</li>
          ) : null}
        </ul>
      </Window>
    </div>
  );
}
