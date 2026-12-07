import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Search,
  UserPlus,
  UserCheck,
  Users,
  Crown,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { socialService, FollowListUser } from '../services/api';
import { useAuth, useSocialEvent } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getProfilePath } from '../utils/profileLinks';

export type FollowListTab = 'followers' | 'following';

interface FollowListModalProps {
  isOpen: boolean;
  initialTab: FollowListTab;
  targetUserId: string;
  targetUsername: string;
  targetDisplayName?: string;
  followersCount: number;
  followingCount: number;
  onClose: () => void;
  onCountsUpdated?: (counts: { followersCount: number; followingCount: number }) => void;
}

const PAGE_SIZE = 20;

export const FollowListModal: React.FC<FollowListModalProps> = ({
  isOpen,
  initialTab,
  targetUserId,
  targetUsername,
  targetDisplayName,
  followersCount: propFollowersCount,
  followingCount: propFollowingCount,
  onClose,
  onCountsUpdated,
}) => {
  const { t } = useTranslation();
  const { formatNumber } = useLanguage();
  const { user: currentUser, isAuthenticatedActive, refreshMe } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<FollowListTab>(initialTab);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [users, setUsers] = useState<FollowListUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [counts, setCounts] = useState({
    followersCount: propFollowersCount,
    followingCount: propFollowingCount,
  });
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const loadMoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setQuery('');
      setDebouncedQuery('');
      setFeedbackMsg(null);
      setCounts({
        followersCount: propFollowersCount,
        followingCount: propFollowingCount,
      });
    }
  }, [isOpen, initialTab, propFollowersCount, propFollowingCount]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  const fetchPage = useCallback(
    async (offset: number, append: boolean) => {
      if (!isOpen || !targetUserId) return;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      try {
        const fetcher =
          activeTab === 'followers' ? socialService.getFollowers : socialService.getFollowing;
        const res = await fetcher(targetUserId, {
          q: debouncedQuery || undefined,
          limit: PAGE_SIZE,
          offset,
        });
        const incoming = res.data?.users || [];
        setUsers((prev) => {
          const map = new Map<string, FollowListUser>();
          if (append) {
            for (const u of prev) map.set(u.id, u);
          }
          for (const u of incoming) map.set(u.id, u);
          return Array.from(map.values());
        });
        setHasMore(Boolean(res.data?.hasMore));
        setNextOffset(res.data?.nextOffset ?? offset + incoming.length);
        const nextCounts = {
          followersCount: res.data?.followersCount ?? counts.followersCount,
          followingCount: res.data?.followingCount ?? counts.followingCount,
        };
        setCounts(nextCounts);
        onCountsUpdated?.(nextCounts);
      } catch {
        if (!append) setUsers([]);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [isOpen, targetUserId, activeTab, debouncedQuery]
  );

  useEffect(() => {
    if (isOpen) {
      void fetchPage(0, false);
    }
  }, [isOpen, activeTab, debouncedQuery, fetchPage]);

  // Auto-load next page on scroll near bottom
  useEffect(() => {
    if (!isOpen || !hasMore || loading || loadingMore) return;
    const el = loadMoreRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void fetchPage(nextOffset, true);
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isOpen, hasMore, loading, loadingMore, nextOffset, fetchPage]);

  useSocialEvent('user:follow_updated', (payload) => {
    if (!isOpen || !payload) return;
    if (payload.targetUserId === targetUserId) {
      setCounts((prev) => {
        const next = {
          followersCount: payload.followersCount ?? prev.followersCount,
          followingCount: payload.followingCount ?? prev.followingCount,
        };
        onCountsUpdated?.(next);
        return next;
      });
    } else if (
      payload.followerId === targetUserId &&
      typeof payload.followerFollowingCount === 'number'
    ) {
      setCounts((prev) => {
        const next = {
          ...prev,
          followingCount: payload.followerFollowingCount,
        };
        onCountsUpdated?.(next);
        return next;
      });
    }

    if (currentUser && payload.followerId === currentUser.id && payload.targetUserId) {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === payload.targetUserId
            ? { ...u, isFollowedByMe: Boolean(payload.following) }
            : u
        )
      );
    }
  });

  if (!isOpen) return null;

  const handleOpenUserProfile = (rowUserId: string) => {
    onClose();
    navigate(getProfilePath(rowUserId, currentUser));
  };

  const handleToggleRowFollow = async (rowUser: FollowListUser) => {
    if (!isAuthenticatedActive) {
      setFeedbackMsg(t('profile.signInToFollow'));
      return;
    }
    if (rowUser.isSelf || (currentUser && rowUser.id === currentUser.id)) return;
    if (pendingIds[rowUser.id]) return;

    setPendingIds((prev) => ({ ...prev, [rowUser.id]: true }));
    setFeedbackMsg(null);
    try {
      const res = await socialService.toggleFollow(rowUser.id);
      const isNowFollowing = Boolean(res.data?.following);
      setUsers((prev) =>
        prev.map((u) => (u.id === rowUser.id ? { ...u, isFollowedByMe: isNowFollowing } : u))
      );

      // Update profile counts immediately
      if (currentUser && targetUserId === currentUser.id) {
        setCounts((prev) => {
          const next = {
            ...prev,
            followingCount:
              typeof res.data?.followerFollowingCount === 'number'
                ? res.data.followerFollowingCount
                : Math.max(0, prev.followingCount + (isNowFollowing ? 1 : -1)),
          };
          onCountsUpdated?.(next);
          return next;
        });
        void refreshMe();
      } else if (rowUser.id === targetUserId) {
        setCounts((prev) => {
          const next = {
            ...prev,
            followersCount: res.data?.followersCount ?? prev.followersCount,
          };
          onCountsUpdated?.(next);
          return next;
        });
      }
    } catch (err: any) {
      setFeedbackMsg(err?.response?.data?.error || 'Could not update follow status.');
    } finally {
      setPendingIds((prev) => {
        const copy = { ...prev };
        delete copy[rowUser.id];
        return copy;
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={
        activeTab === 'followers'
          ? t('profile.followersModalTitle')
          : t('profile.followingModalTitle')
      }
    >
      <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} />

      <div className="relative w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-gray-100 overflow-hidden z-10 h-[84dvh] sm:h-auto sm:max-h-[84vh] flex flex-col pb-[env(safe-area-inset-bottom,0px)]">
        {/* Mobile sheet drag handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-gray-200" />
        </div>

        {/* Header */}
        <div className="px-4 py-3 sm:py-4 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-amber-50/60 to-orange-50/30">
          <div className="min-w-0">
            <h3 className="font-extrabold text-sm sm:text-base text-gray-900 truncate">
              {targetDisplayName || `@${targetUsername}`}
            </h3>
            <p className="text-[11px] text-gray-500 truncate">@{targetUsername}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition min-h-[40px] min-w-[40px] flex items-center justify-center"
            aria-label={t('common.close')}
          >
            <X size={18} />
          </button>
        </div>

        {/* Switchable Followers / Following Tabs */}
        <div className="grid grid-cols-2 border-b border-gray-100 bg-white tabular-nums">
          <button
            type="button"
            onClick={() => setActiveTab('followers')}
            className={`py-3 px-2 text-xs font-extrabold border-b-2 transition min-h-[44px] truncate ${
              activeTab === 'followers'
                ? 'border-[var(--color-brand-primary)] text-[var(--color-brand-primary)] bg-amber-50/30'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            {t('profile.followersModalTitle')} ({formatNumber(counts.followersCount)})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('following')}
            className={`py-3 px-2 text-xs font-extrabold border-b-2 transition min-h-[44px] truncate ${
              activeTab === 'following'
                ? 'border-[var(--color-brand-primary)] text-[var(--color-brand-primary)] bg-amber-50/30'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            {t('profile.followingModalTitle')} ({formatNumber(counts.followingCount)})
          </button>
        </div>

        {/* Search Filter */}
        <div className="p-3 border-b border-gray-100">
          <div className="relative">
            <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('profile.searchUsersPlaceholder')}
              className="w-full ps-9 pe-8 py-2.5 rounded-xl text-xs bg-gray-50 border border-gray-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1"
                aria-label={t('common.close')}
              >
                <X size={13} />
              </button>
            )}
          </div>

          {feedbackMsg && (
            <div className="mt-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <AlertCircle size={13} className="text-amber-600 flex-shrink-0" />
                <span>{feedbackMsg}</span>
              </span>
              {!isAuthenticatedActive && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('/auth');
                  }}
                  className="font-extrabold underline text-[var(--color-brand-primary)] flex-shrink-0"
                >
                  {t('common.signIn')}
                </button>
              )}
            </div>
          )}
        </div>

        {/* List Content */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2 overscroll-contain">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-gray-400">
              <Loader2 size={22} className="animate-spin text-[var(--color-brand-primary)]" />
              <span>{t('common.loading')}</span>
            </div>
          ) : users.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-gray-100 text-gray-400 flex items-center justify-center mx-auto">
                <Users size={22} />
              </div>
              <p className="text-sm font-bold text-gray-800">
                {debouncedQuery
                  ? t('profile.noMatchingUsers')
                  : activeTab === 'followers'
                  ? t('profile.noFollowersYet')
                  : t('profile.noFollowingYet')}
              </p>
              {!debouncedQuery && (
                <p className="text-xs text-gray-500 max-w-xs mx-auto">
                  {activeTab === 'followers'
                    ? t('profile.noFollowersDesc')
                    : t('profile.noFollowingDesc')}
                </p>
              )}
            </div>
          ) : (
            <>
              {users.map((rowUser) => {
                const isSelf = Boolean(
                  rowUser.isSelf || (currentUser && currentUser.id === rowUser.id)
                );
                const isPending = Boolean(pendingIds[rowUser.id]);
                const avatarSrc =
                  rowUser.avatar ||
                  `https://i.pravatar.cc/150?u=${encodeURIComponent(rowUser.username)}`;

                return (
                  <div
                    key={rowUser.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-2xl hover:bg-gray-50 border border-transparent hover:border-gray-100 transition"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenUserProfile(rowUser.id)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-start group"
                    >
                      <div className="relative flex-shrink-0">
                        <img
                          src={avatarSrc}
                          alt={rowUser.username}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-2xl object-cover bg-gray-100 border border-gray-200 group-hover:opacity-90 transition"
                        />
                        {rowUser.isPremium && (
                          <span className="absolute -bottom-1 -end-1 w-4 h-4 rounded-full bg-amber-400 text-black flex items-center justify-center border border-white">
                            <Crown size={9} />
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-xs sm:text-sm text-gray-900 group-hover:text-[var(--color-brand-primary)] truncate">
                            {rowUser.name || rowUser.username}
                          </span>
                          {rowUser.followsMe && !isSelf && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                              {t('profile.followsYou')}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-gray-500 font-medium truncate">
                          @{rowUser.username}
                          {rowUser.country ? ` • ${rowUser.country}` : ''}
                        </div>
                        {rowUser.bio && (
                          <p className="text-[11px] text-gray-500 line-clamp-1 mt-0.5">
                            {rowUser.bio}
                          </p>
                        )}
                      </div>
                    </button>

                    {!isSelf && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleToggleRowFollow(rowUser)}
                        className={`px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition flex-shrink-0 min-h-[40px] ${
                          rowUser.isFollowedByMe
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                            : 'bg-[var(--color-brand-primary)] text-white hover:bg-[#122a24]'
                        } disabled:opacity-60`}
                      >
                        {isPending ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : rowUser.isFollowedByMe ? (
                          <UserCheck size={13} />
                        ) : (
                          <UserPlus size={13} />
                        )}
                        <span>
                          {rowUser.isFollowedByMe ? t('common.following') : t('common.follow')}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}

              {hasMore && (
                <div ref={loadMoreRef} className="pt-2 pb-1 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => fetchPage(nextOffset, true)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 transition flex items-center gap-1.5 min-h-[40px]"
                  >
                    {loadingMore && <Loader2 size={13} className="animate-spin" />}
                    <span>{t('profile.loadMoreUsers')}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default FollowListModal;
