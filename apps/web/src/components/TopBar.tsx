import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LogOut, Settings, MessageSquare, Users, Home, Shield, Sparkles } from 'lucide-react';
import { useAuth } from '@/store/auth';
import { Avatar } from './retro/Avatar';
import { LangSwitcher } from './retro/LangSwitcher';
import { useT } from '@/i18n';

export function TopBar() {
  const me = useAuth((s) => s.me);
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();
  const t = useT();

  return (
    <header className="border-b border-bc-border bg-gradient-to-b from-white/40 to-transparent backdrop-blur supports-[backdrop-filter]:bg-bc-surface/40 px-3 sm:px-5 py-2 flex items-center gap-3 sticky top-0 z-30">
      <Link
        to={me ? '/dashboard' : '/'}
        className="flex items-center gap-2 font-deco text-bc-accent-alt"
      >
        <span className="text-lg">●</span>
        <span className="text-sm sm:text-base">{t('brand.name')}</span>
      </Link>
      {me ? (
        <nav className="hidden sm:flex items-center gap-1 ml-3 text-sm">
          <NavLink to="/dashboard" className={({ isActive }) => navCls(isActive)}>
            <Home size={14} /> {t('nav.buddies')}
          </NavLink>
          <NavLink to="/profile" className={({ isActive }) => navCls(isActive)}>
            <Settings size={14} /> {t('nav.profile')}
          </NavLink>
          <NavLink to="/plus" className={({ isActive }) => navCls(isActive)}>
            <Sparkles size={14} className={me.isPlus ? 'bc-nick-plus' : ''} /> {t('nav.plus')}
          </NavLink>
          {me.isAdmin ? (
            <NavLink to="/admin/badges" className={({ isActive }) => navCls(isActive)}>
              <Shield size={14} /> {t('nav.admin')}
            </NavLink>
          ) : null}
        </nav>
      ) : (
        <nav className="hidden sm:flex items-center gap-3 ml-3 text-sm">
          <Link to="/login" className="text-bc-text/80 hover:text-bc-text">
            {t('nav.login')}
          </Link>
          <Link to="/register" className="bc-button bc-button-primary text-xs">
            {t('nav.signup')}
          </Link>
        </nav>
      )}
      <div className="ml-auto flex items-center gap-2">
        <LangSwitcher className="hidden sm:inline-flex" />
        {me ? (
          <>
            <Link
              to={`/u/${me.username}`}
              className="hidden sm:flex items-center gap-2 text-sm bc-pill"
              title={t('nav.profile')}
            >
              <Avatar src={me.avatarUrl} username={me.username} size={20} status={me.status} />
              <span className={`font-medium ${me.isPlus ? 'bc-nick-plus' : ''}`}>{me.displayName}</span>
              <span className="text-bc-text-muted">@{me.username}</span>
            </Link>
            <button
              type="button"
              className="bc-button"
              aria-label={t('nav.signout')}
              onClick={async () => {
                await logout();
                navigate('/');
              }}
            >
              <LogOut size={14} />
              <span className="hidden sm:inline">{t('nav.signout')}</span>
            </button>
          </>
        ) : (
          <Link to="/register" className="sm:hidden bc-button bc-button-primary text-xs">
            <MessageSquare size={14} /> {t('nav.signup')}
          </Link>
        )}
        {me && (
          <Link
            to="/dashboard"
            className="sm:hidden bc-button text-xs"
            aria-label={t('nav.dashboard')}
          >
            <Users size={14} />
          </Link>
        )}
      </div>
    </header>
  );
}

function navCls(active: boolean) {
  return [
    'inline-flex items-center gap-1 px-2 py-1 rounded-md',
    active
      ? 'bg-bc-surface text-bc-accent-alt border border-bc-border'
      : 'text-bc-text/80 hover:text-bc-text',
  ].join(' ');
}
