import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, Navigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Globe,
  Calendar,
  UserPlus,
  UserCheck,
  UtensilsCrossed,
  Crown,
  Users,
  Heart,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { socialService, PublicUserProfile, SocialPost } from '../services/api';
import { useAuth, useSocialEvent } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import FoodCard from '../components/FoodCard';
import { FoodCardSkeleton } from '../components/Skeletons';
import FollowListModal, { FollowListTab } from '../components/FollowListModal';
import { TranslatableTextBlock } from '../components/TranslateControl';

export default function PublicProfilePage() {
  const { t } = useTranslation();
  const { formatDate, formatNumber } = useLanguage();
  const { userId } = useParams<{ userId: string }>();
  const navigate = useNavigate();
  const { user: currentUser, isAuthenticatedActive } = useAuth();

  const [profile, setProfile] = useState<PublicUserProfile | null>(null);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [followPending, setFollowPending] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [followModalTab, setFollowModalTab] = useState<FollowListTab | null>(null);
  const postsSectionRef = useRef<HTMLDivElement>(null);

  const decodedUserId = userId ? decodeURIComponent(userId) : '';

  const isViewingSelfByParam = Boolean(
    currentUser &&
      decodedUserId &&
      (decodedUserId === currentUser.id ||
        decodedUserId.toLowerCase() === currentUser.username.toLowerCase())
  );

  const loadPublicProfile = useCallback(async () => {
    if (!decodedUserId || isViewingSelfByParam) return;
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await socialService.getUserProfile(decodedUserId);
      setProfile(res.data.user);
      const sortedPosts = [...(res.data.posts || [])].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      setPosts(sortedPosts);
    } catch (err: any) {
      setProfile(null);
      setPosts([]);
      setErrorMsg(err?.response?.data?.error || 'This user profile could not be found.');
    } finally {
      setLoading(false);
    }
  }, [decodedUserId, isViewingSelfByParam]);

  useEffect(() => {
    loadPublicProfile();
  }, [loadPublicProfile]);

  useSocialEvent('user:follow_updated', (payload) => {
    if (!profile || !payload) return;
    if (payload.targetUserId === profile.id) {
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              followersCount: payload.followersCount ?? prev.followersCount,
              followingCount: payload.followingCount ?? prev.followingCount,
              isFollowedByMe:
                currentUser && payload.followerId === currentUser.id
                  ? Boolean(payload.following)
                  : prev.isFollowedByMe,
            }
          : prev
      );
    } else if (
      payload.followerId === profile.id &&
      typeof payload.followerFollowingCount === 'number'
    ) {
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              followingCount: payload.followerFollowingCount,
            }
          : prev
      );
    }
  });

  useSocialEvent('post:liked', (payload) => {
    if (!payload?.postId) return;
    setPosts((prev) => {
      const updated = prev.map((p) =>
        p.id === payload.postId
          ? {
              ...p,
              likes: payload.likesCount,
              likesCount: payload.likesCount,
              likedUsersPreview: payload.likedUsersPreview ?? p.likedUsersPreview,
              likedByMe:
                currentUser && payload.actorId === currentUser.id ? payload.liked : p.likedByMe,
            }
          : p
      );
      const totalLikes = updated.reduce((sum, p) => sum + (p.likesCount ?? p.likes ?? 0), 0);
      setProfile((cur) => (cur ? { ...cur, totalLikesReceived: totalLikes } : cur));
      return updated;
    });
  });

  useSocialEvent('post:deleted', (payload) => {
    if (!payload?.postId) return;
    setPosts((prev) => prev.filter((p) => p.id !== payload.postId));
  });

  useSocialEvent('post:updated', (payload) => {
    if (!payload?.post) return;
    setPosts((prev) => prev.map((p) => (p.id === payload.post.id ? payload.post : p)));
  });

  // Redirect to own editable profile page if user navigates to their own public profile URL
  if (isViewingSelfByParam || (currentUser && profile && currentUser.id === profile.id)) {
    return <Navigate to="/profile" replace />;
  }

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  const handleToggleFollow = async () => {
    if (!profile) return;
    if (!isAuthenticatedActive) {
      showToast('Please sign in to follow creators.');
      return;
    }
    if (followPending) return;
    setFollowPending(true);
    try {
      const res = await socialService.toggleFollow(profile.id);
      const isNowFollowing = Boolean(res.data?.following);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              isFollowedByMe: isNowFollowing,
              isFollowing: isNowFollowing,
              followersCount: res.data?.followersCount ?? prev.followersCount,
            }
          : prev
      );
      setPosts((prev) => prev.map((p) => ({ ...p, isFollowedByMe: isNowFollowing })));
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Could not update follow status.');
    } finally {
      setFollowPending(false);
    }
  };

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="bg-white rounded-3xl border border-gray-100 overflow-hidden animate-pulse">
          <div className="h-40 sm:h-52 bg-gray-200" />
          <div className="p-6 space-y-4">
            <div className="w-24 h-24 rounded-2xl bg-gray-200 -mt-16 border-4 border-white" />
            <div className="h-6 w-48 bg-gray-200 rounded-lg" />
            <div className="h-4 w-72 bg-gray-100 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          <FoodCardSkeleton />
          <FoodCardSkeleton />
          <FoodCardSkeleton />
        </div>
      </div>
    );
  }

  if (errorMsg || !profile) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition min-h-[44px]"
        >
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>

        <div className="bg-white rounded-3xl border border-gray-100 p-10 text-center space-y-3 shadow-xs">
          <Users size={40} className="text-gray-300 mx-auto" />
          <h2 className="text-lg font-black text-gray-900">Creator Profile Unavailable</h2>
          <p className="text-xs text-gray-500 max-w-md mx-auto">
            {errorMsg || 'We could not find a registered SAVORU creator with that profile link.'}
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold hover:bg-[#122a24] transition"
          >
            Return to Food Feed
          </Link>
        </div>
      </div>
    );
  }

  const isFollowing = Boolean(profile.isFollowedByMe ?? profile.isFollowing);
  const totalLikesCount =
    posts.length > 0
      ? posts.reduce((sum, p) => sum + (p.likesCount ?? p.likes ?? 0), 0)
      : profile.totalLikesReceived ?? 0;

  return (
    <div className="space-y-6">
      {/* Top Back Navigation */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition shadow-2xs min-h-[44px]"
        >
          <ArrowLeft size={16} />
          <span>{t('common.back')}</span>
        </button>

        {toastMsg && (
          <div className="px-3.5 py-2 rounded-xl bg-gray-900 text-white text-xs font-semibold shadow-md">
            {toastMsg}
          </div>
        )}
      </div>

      {/* Read-Only Public Profile Header Card (Facebook-style cover + avatar + stats) */}
      <div className="bg-white rounded-3xl shadow-xs border border-gray-100 overflow-hidden">
        {/* Cover Photo Banner */}
        <div className="relative h-36 sm:h-52 lg:h-60 w-full bg-gradient-to-r from-[var(--color-brand-primary)] via-[#1b4338] to-amber-700 overflow-hidden">
          {profile.coverPhoto ? (
            <img
              src={profile.coverPhoto}
              alt={`${profile.name}'s cover`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full relative flex items-center justify-end px-6 sm:px-10">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(251,191,36,0.22),transparent_55%)]" />
              <div className="text-right text-white/25 select-none hidden sm:block">
                <Sparkles size={42} className="ml-auto mb-1" />
                <span className="text-xs font-black tracking-widest uppercase">SAVORU Creator</span>
              </div>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-7 pb-6">
          {/* Overlapping Avatar + Follow Action */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 sm:-mt-14 relative z-10">
            <div className="flex items-end gap-3.5 sm:gap-4 min-w-0">
              <div className="relative flex-shrink-0">
                <img
                  src={profile.avatar || `https://i.pravatar.cc/150?u=${encodeURIComponent(profile.username)}`}
                  alt={profile.username}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 sm:w-28 sm:h-28 rounded-2xl object-cover ring-4 ring-white shadow-lg bg-white"
                />
                {profile.isPremium && (
                  <span className="absolute -bottom-1.5 -right-1.5 inline-flex items-center gap-0.5 bg-amber-400 text-black text-[10px] font-black px-2 py-0.5 rounded-full shadow-xs border border-white">
                    <Crown size={10} /> PRO
                  </span>
                )}
              </div>

              <div className="pt-10 sm:pt-0 pb-1 min-w-0 flex-1">
                <h1 className="text-lg sm:text-2xl font-black text-gray-900 tracking-normal sm:tracking-tight truncate">
                  {profile.name || profile.username}
                </h1>
                <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500 font-medium mt-0.5">
                  <span className="font-semibold text-gray-700">@{profile.username}</span>
                  {(profile.city || profile.country) && (
                    <span className="inline-flex items-center gap-1">
                      <Globe size={12} className="text-gray-400" />
                      <span>{[profile.city, profile.country].filter(Boolean).join(', ')}</span>
                    </span>
                  )}
                  {profile.createdAt && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={12} className="text-gray-400" />
                      <span>
                        {t('profile.memberSince', { date: formatDate(profile.createdAt, { month: 'short', year: 'numeric' }) })}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {currentUser ? (
                <button
                  type="button"
                  onClick={handleToggleFollow}
                  disabled={followPending}
                  className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition min-h-[44px] ${
                    isFollowing
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                      : 'bg-[var(--color-brand-primary)] text-white hover:bg-[#122a24] shadow-sm'
                  }`}
                >
                  {isFollowing ? <UserCheck size={15} /> : <UserPlus size={15} />}
                  <span>{isFollowing ? t('common.following') : t('common.follow')}</span>
                </button>
              ) : (
                <Link
                  to="/auth"
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[var(--color-brand-primary)] text-white hover:bg-[#122a24] transition flex items-center gap-1.5 min-h-[44px]"
                >
                  <UserPlus size={15} />
                  <span>{t('common.signIn')}</span>
                </Link>
              )}
            </div>
          </div>

          {/* Public Bio */}
          <div className="mt-4 max-w-3xl">
            {profile.bio ? (
              <TranslatableTextBlock
                text={profile.bio}
                textClassName="text-sm text-gray-700 leading-relaxed whitespace-pre-line break-words"
              />
            ) : (
              <p className="text-sm text-gray-700 leading-relaxed">{t('profile.publicProfile')}</p>
            )}
          </div>

          {/* Public Social Statistics Bar (Interactive) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-gray-100">
            <button
              type="button"
              onClick={() =>
                postsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="min-w-0 text-start bg-gray-50/80 hover:bg-amber-50/70 active:scale-[0.99] rounded-2xl px-4 py-3 border border-gray-100 hover:border-amber-200 transition min-h-[44px]"
            >
              <div className="text-lg font-black text-gray-900 tabular-nums">{formatNumber(posts.length)}</div>
              <div className="text-[11px] font-semibold text-gray-500">{t('common.posts')}</div>
            </button>
            <button
              type="button"
              onClick={() => setFollowModalTab('followers')}
              className="min-w-0 text-start bg-gray-50/80 hover:bg-amber-50/70 active:scale-[0.99] rounded-2xl px-4 py-3 border border-gray-100 hover:border-amber-200 transition min-h-[44px]"
            >
              <div className="text-lg font-black text-gray-900 tabular-nums">
                {formatNumber(profile.followersCount ?? 0)}
              </div>
              <div className="text-[11px] font-semibold text-gray-500">{t('common.followers')}</div>
            </button>
            <button
              type="button"
              onClick={() => setFollowModalTab('following')}
              className="min-w-0 text-start bg-gray-50/80 hover:bg-amber-50/70 active:scale-[0.99] rounded-2xl px-4 py-3 border border-gray-100 hover:border-amber-200 transition min-h-[44px]"
            >
              <div className="text-lg font-black text-gray-900 tabular-nums">
                {formatNumber(profile.followingCount ?? 0)}
              </div>
              <div className="text-[11px] font-semibold text-gray-500">{t('common.following')}</div>
            </button>
            <div className="min-w-0 bg-gray-50/80 rounded-2xl px-4 py-3 border border-gray-100">
              <div className="text-lg font-black text-gray-900 flex items-center gap-1.5 tabular-nums">
                <Heart size={15} className="fill-rose-500 text-rose-500 flex-shrink-0" />
                <span>{formatNumber(totalLikesCount)}</span>
              </div>
              <div className="text-[11px] font-semibold text-gray-500">{t('profile.totalLikes')}</div>
            </div>
          </div>

          {/* Profile Navigation Tabs */}
          <div className="flex items-center gap-2 border-t border-gray-100 mt-4 pt-3 overflow-x-auto">
            <button
              type="button"
              onClick={() =>
                postsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="px-4 py-2 rounded-xl text-xs font-extrabold bg-[var(--color-brand-primary)] text-white whitespace-nowrap transition min-h-[40px]"
            >
              {t('common.posts')} ({formatNumber(posts.length)})
            </button>
            <button
              type="button"
              onClick={() => setFollowModalTab('followers')}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 whitespace-nowrap transition min-h-[40px]"
            >
              {t('common.followers')} ({formatNumber(profile.followersCount ?? 0)})
            </button>
            <button
              type="button"
              onClick={() => setFollowModalTab('following')}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 whitespace-nowrap transition min-h-[40px]"
            >
              {t('common.following')} ({formatNumber(profile.followingCount ?? 0)})
            </button>
          </div>
        </div>
      </div>

      {/* Chronological Posts Section (Newest First) */}
      <div ref={postsSectionRef} className="space-y-4 scroll-mt-20">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-black text-gray-900 tracking-tight">
            {t('common.posts')} — @{profile.username} ({formatNumber(posts.length)})
          </h2>
        </div>

        {posts.length === 0 ? (
          <div className="bg-white rounded-3xl border border-gray-100 p-10 text-center space-y-2 shadow-xs">
            <UtensilsCrossed size={34} className="text-gray-300 mx-auto" />
            <h3 className="text-sm font-bold text-gray-800">No dishes shared yet</h3>
            <p className="text-xs text-gray-500">
              @{profile.username} hasn&apos;t published any culinary discoveries yet.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {posts.map((post) => (
              <FoodCard
                key={post.id}
                post={post}
                onPostUpdated={(updated) =>
                  setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
                }
                onPostDeleted={(deletedId) =>
                  setPosts((prev) => prev.filter((p) => p.id !== deletedId))
                }
              />
            ))}
          </div>
        )}
      </div>

      <FollowListModal
        isOpen={followModalTab !== null}
        initialTab={followModalTab || 'followers'}
        targetUserId={profile.id}
        targetUsername={profile.username}
        targetDisplayName={profile.name}
        followersCount={profile.followersCount ?? 0}
        followingCount={profile.followingCount ?? 0}
        onClose={() => setFollowModalTab(null)}
        onCountsUpdated={(counts) => {
          setProfile((prev) =>
            prev
              ? {
                  ...prev,
                  followersCount: counts.followersCount,
                  followingCount: counts.followingCount,
                }
              : prev
          );
        }}
      />
    </div>
  );
}
