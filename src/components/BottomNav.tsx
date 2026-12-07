import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, Compass, Plus, Bell, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';

interface BottomNavProps {
  onOpenCreatePost?: () => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ onOpenCreatePost }) => {
  const { t } = useTranslation();
  const location = useLocation();
  const { user, unreadCount, isPendingApproval } = useAuth();

  const isHome = location.pathname === '/';
  const isExplore =
    location.pathname === '/explore' ||
    location.pathname.startsWith('/discover/') ||
    location.pathname.startsWith('/places/');
  const isNotifications = location.pathname === '/notifications';
  const profilePath = user && isPendingApproval ? '/auth' : '/profile';
  const isProfile =
    location.pathname === '/profile' ||
    (Boolean(user && isPendingApproval) && location.pathname === '/auth');

  return (
    <>
      {/* Mobile & Tablet Fixed Facebook-Style Bottom Navigation Bar */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200/90 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] pb-[env(safe-area-inset-bottom,0px)]"
        aria-label="Primary Navigation"
      >
        <div className="w-full max-w-2xl mx-auto grid grid-cols-5 items-stretch h-16 px-1 sm:px-4">
          {/* 1. Home */}
          <Link
            to="/"
            aria-current={isHome ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] min-w-0 px-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-brand-primary)] ${
              isHome
                ? 'text-[var(--color-brand-primary)] font-bold'
                : 'text-gray-500 hover:text-gray-900 font-medium'
            }`}
          >
            {isHome && (
              <span
                className="absolute top-0 inset-x-3 sm:inset-x-5 h-[3px] rounded-b-full bg-[var(--color-brand-primary)]"
                aria-hidden="true"
              />
            )}
            <Home size={21} className={isHome ? 'stroke-[2.4]' : 'stroke-[1.85]'} />
            <span className="text-[10px] sm:text-[11px] leading-tight truncate max-w-full">
              {t('common.home')}
            </span>
          </Link>

          {/* 2. Explore */}
          <Link
            to="/explore"
            aria-current={isExplore ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] min-w-0 px-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-brand-primary)] ${
              isExplore
                ? 'text-[var(--color-brand-primary)] font-bold'
                : 'text-gray-500 hover:text-gray-900 font-medium'
            }`}
          >
            {isExplore && (
              <span
                className="absolute top-0 inset-x-3 sm:inset-x-5 h-[3px] rounded-b-full bg-[var(--color-brand-primary)]"
                aria-hidden="true"
              />
            )}
            <Compass size={21} className={isExplore ? 'stroke-[2.4]' : 'stroke-[1.85]'} />
            <span className="text-[10px] sm:text-[11px] leading-tight truncate max-w-full">
              {t('common.explore')}
            </span>
          </Link>

          {/* 3. Create Post */}
          {onOpenCreatePost ? (
            <button
              type="button"
              onClick={onOpenCreatePost}
              aria-label={t('createPost.title')}
              title={t('createPost.title')}
              className="group relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] min-w-0 px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-brand-primary)]"
            >
              <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-tr from-[var(--color-brand-primary)] to-amber-500 text-white flex items-center justify-center shadow-sm shadow-[var(--color-brand-primary)]/25 group-hover:scale-105 group-active:scale-95 transition-transform">
                <Plus size={19} className="stroke-[2.6]" />
              </span>
              <span className="text-[10px] sm:text-[11px] font-bold text-gray-700 leading-tight truncate max-w-full">
                {t('common.create')}
              </span>
            </button>
          ) : (
            <Link
              to="/profile?action=create"
              aria-label={t('createPost.title')}
              title={t('createPost.title')}
              className="group relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] min-w-0 px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-brand-primary)]"
            >
              <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-tr from-[var(--color-brand-primary)] to-amber-500 text-white flex items-center justify-center shadow-sm shadow-[var(--color-brand-primary)]/25 group-hover:scale-105 group-active:scale-95 transition-transform">
                <Plus size={19} className="stroke-[2.6]" />
              </span>
              <span className="text-[10px] sm:text-[11px] font-bold text-gray-700 leading-tight truncate max-w-full">
                {t('common.create')}
              </span>
            </Link>
          )}

          {/* 4. Notifications */}
          <Link
            to="/notifications"
            aria-current={isNotifications ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] min-w-0 px-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-brand-primary)] ${
              isNotifications
                ? 'text-[var(--color-brand-primary)] font-bold'
                : 'text-gray-500 hover:text-gray-900 font-medium'
            }`}
          >
            {isNotifications && (
              <span
                className="absolute top-0 inset-x-3 sm:inset-x-5 h-[3px] rounded-b-full bg-[var(--color-brand-primary)]"
                aria-hidden="true"
              />
            )}
            <span className="relative inline-flex items-center justify-center">
              <Bell size={21} className={isNotifications ? 'stroke-[2.4]' : 'stroke-[1.85]'} />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -end-2 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none flex items-center justify-center ring-2 ring-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </span>
            <span className="text-[10px] sm:text-[11px] leading-tight truncate max-w-full">
              {t('nav.notifications')}
            </span>
          </Link>

          {/* 5. Profile */}
          <Link
            to={profilePath}
            aria-current={isProfile ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] min-w-0 px-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-brand-primary)] ${
              isProfile
                ? 'text-[var(--color-brand-primary)] font-bold'
                : 'text-gray-500 hover:text-gray-900 font-medium'
            }`}
          >
            {isProfile && (
              <span
                className="absolute top-0 inset-x-3 sm:inset-x-5 h-[3px] rounded-b-full bg-[var(--color-brand-primary)]"
                aria-hidden="true"
              />
            )}
            {user?.avatar ? (
              <img
                src={user.avatar}
                alt={user.username}
                referrerPolicy="no-referrer"
                className={`w-[22px] h-[22px] rounded-full object-cover transition-all ${
                  isProfile
                    ? 'ring-2 ring-[var(--color-brand-primary)] ring-offset-1'
                    : 'ring-1 ring-gray-300'
                }`}
              />
            ) : (
              <User size={21} className={isProfile ? 'stroke-[2.4]' : 'stroke-[1.85]'} />
            )}
            <span className="text-[10px] sm:text-[11px] leading-tight truncate max-w-full">
              {t('common.profile')}
            </span>
          </Link>
        </div>
      </nav>

      {/* Desktop Normal-Flow Footer (Never fixed on desktop) */}
      <footer
        className="hidden lg:block w-full mt-auto bg-white/95 backdrop-blur-md border-t border-gray-200/80 shadow-[0_-2px_10px_rgba(0,0,0,0.04)] px-8 py-2.5"
        aria-label="Footer Navigation"
      >
        <div className="w-full max-w-4xl mx-auto flex items-center justify-around">
          <Link
            to="/"
            className={`flex flex-col items-center gap-1 py-1 px-4 rounded-xl transition ${
              isHome
                ? 'text-[var(--color-brand-primary)] font-bold'
                : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <Home size={20} className={isHome ? 'stroke-[2.4]' : 'stroke-[1.8]'} />
            <span className="text-[11px] tracking-tight">{t('common.home')}</span>
          </Link>

          <Link
            to="/explore"
            className={`flex flex-col items-center gap-1 py-1 px-4 rounded-xl transition ${
              isExplore
                ? 'text-[var(--color-brand-primary)] font-bold'
                : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <Compass size={20} className={isExplore ? 'stroke-[2.4]' : 'stroke-[1.8]'} />
            <span className="text-[11px] tracking-tight">{t('common.explore')}</span>
          </Link>

          {onOpenCreatePost ? (
            <button
              type="button"
              onClick={onOpenCreatePost}
              className="flex flex-col items-center group focus:outline-none py-0.5 px-4"
              title={t('createPost.title')}
            >
              <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[var(--color-brand-primary)] to-amber-500 text-white flex items-center justify-center shadow-md shadow-[var(--color-brand-primary)]/25 group-hover:scale-105 group-active:scale-95 transition-all">
                <Plus size={20} className="stroke-[2.5]" />
              </div>
              <span className="text-[11px] font-bold text-gray-700 mt-1">{t('common.create')}</span>
            </button>
          ) : (
            <Link
              to="/profile?action=create"
              className="flex flex-col items-center group focus:outline-none py-0.5 px-4"
              title={t('createPost.title')}
            >
              <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[var(--color-brand-primary)] to-amber-500 text-white flex items-center justify-center shadow-md shadow-[var(--color-brand-primary)]/25 group-hover:scale-105 group-active:scale-95 transition-all">
                <Plus size={20} className="stroke-[2.5]" />
              </div>
              <span className="text-[11px] font-bold text-gray-700 mt-1">{t('common.create')}</span>
            </Link>
          )}

          <Link
            to="/notifications"
            className={`relative flex flex-col items-center gap-1 py-1 px-4 rounded-xl transition ${
              isNotifications
                ? 'text-[var(--color-brand-primary)] font-bold'
                : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <span className="relative">
              <Bell size={20} className={isNotifications ? 'stroke-[2.4]' : 'stroke-[1.8]'} />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -end-2 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </span>
            <span className="text-[11px] tracking-tight">{t('nav.notifications')}</span>
          </Link>

          <Link
            to={profilePath}
            className={`flex flex-col items-center gap-1 py-1 px-4 rounded-xl transition ${
              isProfile
                ? 'text-[var(--color-brand-primary)] font-bold'
                : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <User size={20} className={isProfile ? 'stroke-[2.4]' : 'stroke-[1.8]'} />
            <span className="text-[11px] tracking-tight">{t('common.profile')}</span>
          </Link>
        </div>
      </footer>
    </>
  );
};

export default BottomNav;
