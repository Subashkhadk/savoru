import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  Heart,
  MessageCircle,
  UserPlus,
  RefreshCw,
  LogIn,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { socialService, UserNotification } from '../services/api';
import { getProfilePath } from '../utils/profileLinks';

export default function NotificationsPage() {
  const { t } = useTranslation();
  const { formatDateTime } = useLanguage();
  const {
    user,
    notifications,
    unreadCount,
    markAllNotificationsRead,
    refreshNotifications,
  } = useAuth();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshNotifications();
    } finally {
      setRefreshing(false);
    }
  };

  const handleNotificationClick = async (n: UserNotification) => {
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

  const getNotificationTypeBadge = (type: string) => {
    if (type === 'like') {
      return (
        <span className="w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-xs border-2 border-white">
          <Heart size={10} className="fill-current" />
        </span>
      );
    }
    if (type === 'comment' || type === 'reply') {
      return (
        <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs border-2 border-white">
          <MessageCircle size={10} />
        </span>
      );
    }
    if (type === 'follow') {
      return (
        <span className="w-5 h-5 rounded-full bg-[var(--color-brand-primary)] text-white flex items-center justify-center shadow-xs border-2 border-white">
          <UserPlus size={10} />
        </span>
      );
    }
    return (
      <span className="w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-xs border-2 border-white">
        <Sparkles size={10} />
      </span>
    );
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto py-8 sm:py-12">
        <div className="bg-white rounded-3xl border border-gray-200/80 shadow-xs p-6 sm:p-10 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-[var(--color-brand-primary)]/10 text-[var(--color-brand-primary)] flex items-center justify-center mx-auto">
            <Bell size={28} />
          </div>
          <h1 className="text-xl font-extrabold text-gray-900">{t('nav.notifications')}</h1>
          <p className="text-sm text-gray-600 max-w-md mx-auto leading-relaxed">
            {t('nav.noNotifications')}
          </p>
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/auth"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[var(--color-brand-primary)] text-white font-bold text-sm hover:bg-[#122a24] transition min-h-[44px]"
            >
              <LogIn size={16} />
              <span>{t('nav.signInCreate')}</span>
            </Link>
            <Link
              to="/"
              className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-3 rounded-xl bg-gray-100 text-gray-700 font-semibold text-sm hover:bg-gray-200 transition min-h-[44px]"
            >
              {t('common.backToFeed')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const displayedNotifications =
    filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Header Card */}
      <div className="bg-white rounded-3xl border border-gray-200/80 shadow-xs p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[var(--color-brand-primary)]/10 text-[var(--color-brand-primary)] flex items-center justify-center flex-shrink-0">
              <Bell size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold text-gray-900">
                  {t('nav.notifications')}
                </h1>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-xs font-bold">
                    {unreadCount}
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500">
                @{user.username}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold transition min-h-[40px] disabled:opacity-60"
              aria-label={t('common.refresh')}
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">{t('common.refresh')}</span>
            </button>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--color-brand-primary)] text-white hover:bg-[#122a24] text-xs font-bold transition min-h-[40px]"
              >
                <CheckCheck size={14} />
                <span>{t('nav.markAllRead')}</span>
              </button>
            )}
          </div>
        </div>

        {/* All / Unread Filter Segmented Control */}
        <div className="mt-4 flex items-center gap-2 border-t border-gray-100 pt-3">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition min-h-[38px] ${
              filter === 'all'
                ? 'bg-[var(--color-brand-primary)] text-white shadow-xs'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {t('feed.categories.all')} ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition min-h-[38px] ${
              filter === 'unread'
                ? 'bg-[var(--color-brand-primary)] text-white shadow-xs'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {t('nav.unread', 'Unread')} ({unreadCount})
          </button>
        </div>
      </div>

      {/* Notification List */}
      <div className="bg-white rounded-3xl border border-gray-200/80 shadow-xs overflow-hidden divide-y divide-gray-100">
        {displayedNotifications.length === 0 ? (
          <div className="p-10 sm:p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-gray-100 text-gray-400 flex items-center justify-center mx-auto">
              {filter === 'unread' ? <CheckCircle2 size={24} /> : <Bell size={24} />}
            </div>
            <p className="text-sm font-medium text-gray-500 max-w-sm mx-auto">
              {t('nav.noNotifications')}
            </p>
          </div>
        ) : (
          displayedNotifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => handleNotificationClick(n)}
              className={`w-full text-start p-4 sm:px-5 flex items-start gap-3.5 transition hover:bg-gray-50 active:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-brand-primary)] ${
                n.read ? 'bg-white' : 'bg-amber-50/45'
              }`}
            >
              <div className="relative flex-shrink-0">
                {n.actorAvatar ? (
                  <img
                    src={n.actorAvatar}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-gray-200"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                    <Bell size={18} />
                  </div>
                )}
                <div className="absolute -bottom-0.5 -end-0.5">
                  {getNotificationTypeBadge(n.type)}
                </div>
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <p className={`text-sm leading-snug ${n.read ? 'font-semibold text-gray-800' : 'font-extrabold text-gray-950'}`}>
                    {n.title}
                  </p>
                  {!n.read && (
                    <span
                      className="w-2.5 h-2.5 rounded-full bg-[var(--color-brand-primary)] flex-shrink-0 mt-1.5"
                      aria-label="Unread"
                    />
                  )}
                </div>
                <p className="text-xs sm:text-sm text-gray-600 leading-relaxed mt-0.5">
                  {n.message}
                </p>
                <span className="text-[11px] text-gray-400 font-medium mt-1.5 block">
                  {formatDateTime(n.createdAt)}
                </span>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
