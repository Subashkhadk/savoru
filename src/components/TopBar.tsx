import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Search,
  Menu,
  X,
  ChevronRight,
  ChevronLeft,
  Flame,
  ArrowRight,
  ArrowLeft,
  Bell,
  LogIn,
  CheckCheck,
  Clock,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { hamburgerMenuItems } from '../utils/navItems';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { socialService, UserNotification } from '../services/api';
import { getProfilePath } from '../utils/profileLinks';
import LanguageSelectorButton, { FirstLoginLanguageSuggestionCard } from './LanguageSelector';

interface TopBarProps {
  onOpenCreatePost?: () => void;
}

export const TopBar: React.FC<TopBarProps> = () => {
  const { t } = useTranslation();
  const { isRtl, formatDateTime } = useLanguage();
  const { user, notifications, unreadCount, markAllNotificationsRead, refreshNotifications, isPendingApproval } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setIsMenuOpen(false);
    setIsNotifOpen(false);
  }, [location.pathname]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setIsSearchFocused(false);
      searchInputRef.current?.blur();
    }
  };

  const handleQuickTagClick = (tag: string) => {
    setSearchQuery(tag);
    navigate(`/search?q=${encodeURIComponent(tag)}`);
    setIsSearchFocused(false);
  };

  const handleNotificationClick = async (n: UserNotification) => {
    setIsNotifOpen(false);
    if (!n.read) {
      socialService
        .markNotificationsRead(n.id)
        .then(() => refreshNotifications())
        .catch(() => {});
    }
    if ((n.type === 'like' || n.type === 'comment' || n.type === 'reply') && n.referenceId) {
      navigate(`/posts/${encodeURIComponent(n.referenceId)}`);
    } else if (n.type === 'follow' && (n.actorId || n.referenceId)) {
      navigate(getProfilePath(n.actorId || n.referenceId!, user));
    } else if (n.actorId) {
      navigate(getProfilePath(n.actorId, user));
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-gray-100 shadow-xs">
        <div className="w-full px-3 sm:px-5 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Logo & Brand */}
          <Link
            to="/"
            className="flex items-center gap-2 group flex-shrink-0"
            title="SAVORU - Global Cultural Food Discovery"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[var(--color-brand-primary)] to-[var(--color-brand-accent,#e2725b)] flex items-center justify-center text-white font-black shadow-md shadow-[var(--color-brand-primary)]/20 group-hover:scale-105 transition-transform">
              <Flame className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-1 leading-none">
                <span className="font-extrabold text-base tracking-tight text-[var(--color-brand-primary)]">
                  SAVORU
                </span>
                <span className="text-[10px] font-medium text-amber-600 bg-amber-50 px-1 py-0.5 rounded border border-amber-200 hidden sm:inline">
                  サヴォル
                </span>
              </div>
              <p className="text-[10px] text-gray-400 font-medium tracking-tight hidden sm:block">{t('brand.tagline')}</p>
            </div>
          </Link>

          {/* Top Bar Search Input */}
          <div className="flex-1 min-w-0 mx-1 sm:mx-3 max-w-2xl relative">
            <form onSubmit={handleSearchSubmit} className="relative w-full">
              <Search
                size={15}
                className="absolute start-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setIsSearchFocused(true)}
                placeholder={t('nav.searchPlaceholder')}
                className="w-full ps-8 pe-7 py-1.5 sm:py-2 rounded-xl text-xs bg-gray-50 border border-gray-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/30 focus:border-[var(--color-brand-primary)] transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute end-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5"
                >
                  <X size={13} />
                </button>
              )}
            </form>

            {isSearchFocused && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setIsSearchFocused(false)}
                />
                <div className="absolute inset-x-0 top-full mt-1.5 bg-white rounded-xl shadow-xl border border-gray-100 p-3 z-20 animate-in fade-in slide-in-from-top-1">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-gray-100 text-[11px] text-gray-400 font-medium">
                    <span>{t('nav.quickSearchTitle')}</span>
                    <span>{t('nav.tapToSearch')}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Best ramen in Tokyo',
                      'Famous food in Kathmandu',
                      'Hotels near Kyoto Station',
                      'Traditional food in Osaka',
                      'Paris',
                      'Bangkok',
                      'Nepali Momo',
                      'Neapolitan Pizza',
                    ].map(
                      (tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleQuickTagClick(tag)}
                          className="px-2.5 py-1 text-xs rounded-lg bg-gray-50 hover:bg-amber-50 hover:text-amber-800 text-gray-700 border border-gray-100 transition flex items-center gap-1"
                        >
                          <span>{tag}</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Right Controls: Notifications + Auth + Universal Hamburger */}
          <div className="flex items-center gap-1.5 flex-shrink-0 relative">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => setIsNotifOpen(!isNotifOpen)}
                  className="hidden lg:inline-flex relative p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 transition"
                  aria-label={t('nav.notifications')}
                >
                  <Bell size={18} />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                <Link
                  to={isPendingApproval ? '/auth' : '/profile'}
                  className="hidden lg:flex relative items-center gap-1.5 p-1 pe-2 rounded-xl bg-gray-100 hover:bg-gray-200 transition"
                  title={`@${user.username}`}
                >
                  <img
                    src={user.avatar}
                    alt={user.username}
                    className="w-7 h-7 rounded-lg object-cover"
                  />
                  {isPendingApproval && (
                    <Clock size={12} className="text-amber-600 flex-shrink-0" />
                  )}
                </Link>
              </>
            ) : (
              <Link
                to="/auth"
                className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold hover:bg-[#122a24] transition"
              >
                <LogIn size={14} />
                <span className="hidden sm:inline">{t('common.signIn')}</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className={`p-2 rounded-xl transition flex items-center justify-center ${
                isMenuOpen
                  ? 'bg-red-50 text-red-600'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
              }`}
              aria-label={t('brand.navHub')}
              aria-expanded={isMenuOpen}
            >
              {isMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>

            {/* Notifications Dropdown (Desktop TopBar) */}
            {isNotifOpen && user && (
              <>
                <div className="hidden lg:block fixed inset-0 z-10" onClick={() => setIsNotifOpen(false)} />
                <div className="hidden lg:block absolute end-0 top-full mt-2 w-80 max-w-[90vw] bg-white rounded-2xl shadow-2xl border border-gray-100 z-30 overflow-hidden">
                  <div className="p-3 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
                    <span className="text-xs font-black text-gray-900">{t('nav.notifications')}</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="text-[11px] font-bold text-[var(--color-brand-primary)] hover:underline flex items-center gap-1"
                      >
                        <CheckCheck size={13} /> {t('nav.markAllRead')}
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-gray-100">
                    {notifications.length === 0 ? (
                      <div className="p-5 text-center text-xs text-gray-400">
                        {t('nav.noNotifications')}
                      </div>
                    ) : (
                      notifications.slice(0, 15).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleNotificationClick(n)}
                          className={`w-full text-left p-3 text-xs flex items-start gap-2.5 hover:bg-gray-50 transition ${
                            n.read ? 'bg-white' : 'bg-amber-50/40'
                          }`}
                        >
                          {n.actorAvatar ? (
                            <img
                              src={n.actorAvatar}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-7 h-7 rounded-full object-cover flex-shrink-0"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
                              <Bell size={13} />
                            </div>
                          )}
                          <div className="flex-1 min-w-0 text-start">
                            <div className="font-bold text-gray-900">{n.title}</div>
                            <p className="text-gray-600 text-[11px] leading-snug mt-0.5">{n.message}</p>
                            <span className="text-[10px] text-gray-400 mt-1 block">
                              {formatDateTime(n.createdAt)}
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hamburger Menu Slide-Out Drawer & Overlay (Universal Navigation) */}
      {isMenuOpen && (
        <div className={`fixed inset-0 z-50 flex ${isRtl ? 'justify-start' : 'justify-end'}`}>
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
            onClick={() => setIsMenuOpen(false)}
          />

          <div className={`relative w-80 sm:w-96 max-w-[88vw] bg-white h-full shadow-2xl flex flex-col justify-between z-10 pointer-events-auto animate-in duration-200 ${isRtl ? 'slide-in-from-left' : 'slide-in-from-right'}`}>
            <div className="overflow-y-auto">
              <div className="p-4 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-amber-50/50 to-orange-50/30">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[var(--color-brand-primary)] flex items-center justify-center text-white">
                    <Flame size={18} className="text-amber-300" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-sm text-[var(--color-brand-primary)]">
                      {t('brand.discoveryTitle')}
                    </h3>
                    <p className="text-[11px] text-gray-500">{t('brand.navHub')}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMenuOpen(false)}
                  aria-label={t('common.close')}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-3 space-y-1.5">
                <p className="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  {t('nav.coreExperiences')}
                </p>

                {hamburgerMenuItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = location.pathname === item.path;
                  const translatedName =
                    item.path === '/explore'
                      ? t('nav.worldExplore')
                      : item.path === '/kuji'
                      ? t('nav.kuji')
                      : item.path === '/ai'
                      ? t('nav.aiChef')
                      : item.path === '/planner'
                      ? t('nav.planner')
                      : item.name;
                  const translatedDesc =
                    item.path === '/explore'
                      ? t('nav.worldExploreDesc')
                      : item.path === '/kuji'
                      ? t('nav.kujiDesc')
                      : item.path === '/ai'
                      ? t('nav.aiChefDesc')
                      : item.path === '/planner'
                      ? t('nav.plannerDesc')
                      : item.description;
                  return (
                    <Link
                      key={item.name}
                      to={item.path}
                      onClick={() => setIsMenuOpen(false)}
                      className={`flex items-start gap-3 p-3 rounded-xl transition ${
                        isActive
                          ? 'bg-[var(--color-brand-highlight,#faeade)] text-[var(--color-brand-primary)] font-semibold shadow-xs'
                          : 'hover:bg-gray-50 text-gray-700'
                      }`}
                    >
                      <div
                        className={`p-2 rounded-lg ${
                          isActive
                            ? 'bg-[var(--color-brand-primary)] text-white'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        <Icon size={18} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold truncate">{translatedName}</span>
                          {item.badge && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 flex-shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </div>
                        {item.jpName && (
                          <span className="text-[11px] text-gray-400 block font-normal">
                            {item.jpName}
                          </span>
                        )}
                        {translatedDesc && (
                          <p className="text-[11px] text-gray-500 line-clamp-1 mt-0.5 font-normal">
                            {translatedDesc}
                          </p>
                        )}
                      </div>
                      {isRtl ? (
                        <ChevronLeft size={16} className="text-gray-300 self-center flex-shrink-0" />
                      ) : (
                        <ChevronRight size={16} className="text-gray-300 self-center flex-shrink-0" />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>

            <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] border-t border-gray-100 bg-gray-50/50 space-y-2">
              <FirstLoginLanguageSuggestionCard compact />
              <LanguageSelectorButton variant="drawer" />
              <Link
                to="/profile"
                onClick={() => setIsMenuOpen(false)}
                className="flex items-center justify-between px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg transition"
              >
                <span>{t('nav.profileCollections')}</span>
                {isRtl ? (
                  <ArrowLeft size={14} className="text-gray-400" />
                ) : (
                  <ArrowRight size={14} className="text-gray-400" />
                )}
              </Link>
              <Link
                to="/auth"
                onClick={() => setIsMenuOpen(false)}
                className="flex items-center justify-between px-3 py-2 text-xs font-semibold text-[var(--color-brand-primary)] hover:bg-gray-100 rounded-lg transition"
              >
                <span>
                  {user
                    ? t('nav.accountUser', { username: user.username })
                    : t('nav.signInCreate')}
                </span>
                {isRtl ? (
                  <ArrowLeft size={14} className="text-gray-400" />
                ) : (
                  <ArrowRight size={14} className="text-gray-400" />
                )}
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default TopBar;
