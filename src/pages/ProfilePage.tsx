import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Edit2,
  LogOut,
  PlusCircle,
  Camera,
  Video,
  MapPin,
  UtensilsCrossed,
  Tag,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Calendar,
  Share2,
  Trash2,
  ChevronDown,
  ChevronUp,
  Crown,
  Gift,
  Coins,
  History,
  Hash,
  LogIn,
  Clock,
  Globe,
  KeyRound,
  X,
  Check,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  authService,
  mediaService,
  postService,
  socialService,
  MediaAttachment,
  SocialPost,
} from '../services/api';
import { useAuth, useSocialEvent } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import CollectionManager from '../components/CollectionManager';
import FoodCard from '../components/FoodCard';
import {
  subscriptionApi,
  SubscriptionStatus,
  PointTransaction,
  PaymentRecord,
} from '../services/subscriptionApi';
import PremiumModal from '../components/PremiumModal';
import {
  LanguageSelectorModal,
  FirstLoginLanguageSuggestionCard,
  getCoverageBadgeInfo,
} from '../components/LanguageSelector';
import FollowListModal, { FollowListTab } from '../components/FollowListModal';

const sampleFoodPhotos = [
  { label: 'Himalayan Momo', url: 'https://images.unsplash.com/photo-1625937659734-026857106093?auto=format&fit=crop&q=80&w=800' },
  { label: 'Edomae Sushi', url: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&q=80&w=800' },
  { label: 'Tonkotsu Ramen', url: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&q=80&w=800' },
  { label: 'Hyderabadi Biryani', url: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&q=80&w=800' },
  { label: 'Oaxacan Tacos', url: 'https://images.unsplash.com/photo-1565299585323-38d6b0865b47?auto=format&fit=crop&q=80&w=800' },
  { label: 'Wood-Fired Pizza', url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&q=80&w=800' },
];

export default function ProfilePage() {
  const { t } = useTranslation();
  const { languageMeta, formatDate, formatDateTime, formatNumber } = useLanguage();
  const [languageSavedBanner, setLanguageSavedBanner] = useState(false);
  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const [searchParams] = useSearchParams();
  const createFormRef = useRef<HTMLDivElement>(null);
  const postsSectionRef = useRef<HTMLDivElement>(null);
  const { user, isAuthenticatedActive, isPendingApproval, refreshMe, logout } = useAuth();

  const [activeTab, setActiveTab] = useState<'posts' | 'create' | 'saved'>('posts');
  const [showCreateSection, setShowCreateSection] = useState(false);
  const [followModalTab, setFollowModalTab] = useState<FollowListTab | null>(null);
  const [followCounts, setFollowCounts] = useState({
    followersCount: user?.followersCount ?? 0,
    followingCount: user?.followingCount ?? 0,
  });

  useEffect(() => {
    setFollowCounts({
      followersCount: user?.followersCount ?? 0,
      followingCount: user?.followingCount ?? 0,
    });
  }, [user?.id, user?.followersCount, user?.followingCount]);

  const scrollToPosts = useCallback(() => {
    const needsTabSwitch = activeTab !== 'posts';
    if (needsTabSwitch) {
      setActiveTab('posts');
    }
    window.setTimeout(() => {
      postsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, needsTabSwitch ? 45 : 0);
  }, [activeTab]);

  // Embedded Create Post state
  const [dish, setDish] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState('Traditional');
  const [hashtagsInput, setHashtagsInput] = useState('');
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [mediaList, setMediaList] = useState<MediaAttachment[]>([]);
  const [presetUrl, setPresetUrl] = useState(sampleFoodPhotos[0].url);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Edit Profile & Password Modal
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editName, setEditName] = useState('');
  const [editCountry, setEditCountry] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [editCoverPhoto, setEditCoverPhoto] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // User posts
  const [userPosts, setUserPosts] = useState<SocialPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);

  // Subscription & Reward Points status
  const [subStatus, setSubStatus] = useState<SubscriptionStatus | null>(null);
  const [pointTransactions, setPointTransactions] = useState<PointTransaction[]>([]);
  const [paymentHistory, setPaymentHistory] = useState<PaymentRecord[]>([]);
  const [showLedger, setShowLedger] = useState(false);
  const [checkoutBanner, setCheckoutBanner] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [showPremiumModal, setShowPremiumModal] = useState(false);

  const loadSubscription = useCallback(async () => {
    try {
      const data = await subscriptionApi.getStatus();
      setSubStatus(data);

      const hasToken = Boolean(
        localStorage.getItem('savoru_user_token') ||
          localStorage.getItem('accessToken')
      );
      if (hasToken) {
        const [ptsRes, payRes] = await Promise.all([
          subscriptionApi.getPointHistory().catch(() => null),
          subscriptionApi.getPaymentHistory().catch(() => null),
        ]);
        if (ptsRes) setPointTransactions(ptsRes.transactions || []);
        if (payRes) setPaymentHistory(payRes || []);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchPosts = useCallback(async () => {
    try {
      setLoadingPosts(true);
      const res = await postService.getPosts(user?.id ? { authorId: user.id } : undefined);
      setUserPosts(Array.isArray(res.data) ? res.data : []);
    } catch {
      setUserPosts([]);
    } finally {
      setLoadingPosts(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadSubscription();
    socialService
      .getPublicCms()
      .then((res) => {
        if (res.data?.categories?.length) setCategories(res.data.categories);
      })
      .catch(() => {});
  }, [loadSubscription]);

  useEffect(() => {
    fetchPosts();
    const handleExternalPost = () => {
      fetchPosts();
      loadSubscription();
    };
    window.addEventListener('savoru-post-created', handleExternalPost);
    return () => window.removeEventListener('savoru-post-created', handleExternalPost);
  }, [fetchPosts, loadSubscription]);

  useSocialEvent('points:updated', () => {
    loadSubscription();
  });

  useSocialEvent('user:follow_updated', (payload) => {
    if (!user || !payload) return;
    const isTarget = payload.targetUserId === user.id;
    const isFollower = payload.followerId === user.id;
    if (!isTarget && !isFollower) return;

    setFollowCounts((prev) => ({
      followersCount:
        isTarget && typeof payload.followersCount === 'number'
          ? payload.followersCount
          : prev.followersCount,
      followingCount:
        isFollower && typeof payload.followerFollowingCount === 'number'
          ? payload.followerFollowingCount
          : isTarget && typeof payload.followingCount === 'number'
            ? payload.followingCount
            : prev.followingCount,
    }));
    refreshMe();
  });

  useSocialEvent('post:liked', (payload) => {
    if (!payload?.postId) return;
    setUserPosts((prev) =>
      prev.map((p) =>
        p.id === payload.postId
          ? {
              ...p,
              likes: payload.likesCount,
              likesCount: payload.likesCount,
              likedUsersPreview: payload.likedUsersPreview ?? p.likedUsersPreview,
              likedByMe: user && payload.actorId === user.id ? payload.liked : p.likedByMe,
            }
          : p
      )
    );
  });

  // Reconcile Stripe Checkout redirect (?subscription=success|canceled&session_id=...)
  useEffect(() => {
    const subParam = searchParams.get('subscription');
    const sessionId = searchParams.get('session_id');
    if (!subParam) return;

    const reconcile = async () => {
      if (subParam === 'success' && sessionId) {
        try {
          const res = await subscriptionApi.verifyCheckoutSession(sessionId);
          if (res.state === 'paid') {
            setCheckoutBanner({
              type: 'success',
              text: 'Payment confirmed! Your SAVORU Premium membership is now active.',
            });
          } else if (res.state === 'pending') {
            setCheckoutBanner({
              type: 'info',
              text: 'Your Konbini / pending payment voucher is awaiting confirmation. Reserved points will be deducted once payment completes.',
            });
          } else {
            setCheckoutBanner({
              type: 'error',
              text: 'Checkout session expired. Any reserved points have been restored.',
            });
          }
          await loadSubscription();
        } catch {
          await loadSubscription();
        }
      } else if (subParam === 'canceled') {
        if (sessionId) {
          try {
            const cancelRes = await subscriptionApi.cancelCheckoutSession({ sessionId });
            setCheckoutBanner({
              type: 'info',
              text:
                cancelRes.restoredPoints && cancelRes.restoredPoints > 0
                  ? `Checkout canceled. ${cancelRes.restoredPoints.toLocaleString()} reserved points were restored to your balance.`
                  : 'Checkout canceled. No points were deducted.',
            });
            await loadSubscription();
          } catch {
            setCheckoutBanner({
              type: 'info',
              text: 'Checkout canceled. Any reserved points will be restored automatically.',
            });
          }
        } else {
          setCheckoutBanner({
            type: 'info',
            text: 'Checkout canceled. No points were deducted.',
          });
        }
      }
    };

    reconcile();
  }, [searchParams, loadSubscription]);

  useEffect(() => {
    if (searchParams.get('action') === 'create') {
      setShowCreateSection(true);
      setActiveTab('create');
      setTimeout(() => {
        createFormRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [searchParams]);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setFormMsg(null);
    setUploadingMedia(true);
    setUploadProgress(0);
    try {
      const res = await mediaService.uploadFiles(Array.from(fileList), (pct) => setUploadProgress(pct));
      setMediaList((prev) => [...prev, ...(res.data?.files || [])]);
    } catch (err: any) {
      setFormMsg({
        type: 'error',
        text: err.response?.data?.error || 'Upload failed. Max 10MB image or 50MB video.',
      });
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticatedActive) {
      setFormMsg({
        type: 'error',
        text: !user ? 'Please sign in to publish posts.' : `Your account is currently ${user.status}.`,
      });
      return;
    }
    if (!dish.trim() || !description.trim()) {
      setFormMsg({ type: 'error', text: 'Dish name and description are required.' });
      return;
    }

    try {
      setSubmitting(true);
      setFormMsg(null);

      const effectiveMedia: MediaAttachment[] =
        mediaList.length > 0
          ? mediaList
          : [{ id: `preset-${Date.now()}`, url: presetUrl, mediaType: 'image' }];

      const res = await postService.createPost({
        dish: dish.trim(),
        description: description.trim(),
        location: location.trim() || 'Global Culinary Hub',
        category,
        media: effectiveMedia,
        image: effectiveMedia.find((m) => m.mediaType === 'image')?.url || presetUrl,
        videoUrl: effectiveMedia.find((m) => m.mediaType === 'video')?.url,
        hashtags: hashtagsInput,
        status: 'published',
      });

      const awarded = Number(res.data?.rewardPointsAwarded || 0);
      setFormMsg({
        type: 'success',
        text:
          awarded > 0
            ? `Food experience published! +${awarded} Reward Point (¥${awarded}) added to your balance.`
            : 'Food experience successfully published!',
      });
      setUserPosts((prev) => [res.data, ...prev]);
      await loadSubscription();

      setDish('');
      setDescription('');
      setHashtagsInput('');
      setMediaList([]);
      setTimeout(() => {
        setFormMsg(null);
        setActiveTab('posts');
      }, 1400);
    } catch (err: any) {
      if (err.response?.data?.error === 'QUOTA_EXCEEDED') {
        setShowPremiumModal(true);
        setFormMsg({
          type: 'error',
          text: err.response?.data?.message || 'Monthly free post quota reached.',
        });
      } else {
        setFormMsg({
          type: 'error',
          text: err.response?.data?.error || 'Failed to publish post. Please try again.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openEditProfile = () => {
    if (!user) return;
    setEditName(user.name || user.username);
    setEditCountry(user.country || '');
    setEditCity(user.city || '');
    setEditBio(user.bio || '');
    setEditAvatar(user.avatar);
    setEditCoverPhoto(user.coverPhoto || '');
    setProfileMsg(null);
    setShowEditProfile(true);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await mediaService.uploadAvatar(file);
      if (res.data?.file?.url) setEditAvatar(res.data.file.url);
    } catch (err: any) {
      setProfileMsg(err.response?.data?.error || 'Avatar upload failed.');
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await mediaService.uploadAvatar(file);
      if (res.data?.file?.url) setEditCoverPhoto(res.data.file.url);
    } catch (err: any) {
      setProfileMsg(err.response?.data?.error || 'Cover photo upload failed.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const cleanCountry = editCountry.trim();
      const cleanCity = editCity.trim();
      await authService.updateProfile({
        name: editName.trim(),
        country: cleanCountry,
        city: cleanCity,
        ...(cleanCountry || cleanCity
          ? {
              locationSource: 'manual',
              locationLat: null,
              locationLng: null,
              locationCountryCode: '',
              locationFlag: '',
            }
          : {
              locationRegion: '',
              locationCountryCode: '',
              locationFlag: '',
              locationLat: null,
              locationLng: null,
              locationSource: '',
            }),
        bio: editBio.trim(),
        avatar: editAvatar,
        coverPhoto: editCoverPhoto,
      });
      await refreshMe();
      setProfileMsg('Profile updated!');
      setTimeout(() => setShowEditProfile(false), 800);
    } catch (err: any) {
      setProfileMsg(err.response?.data?.error || 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    setProfileMsg(null);
    try {
      await authService.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setProfileMsg('Password changed successfully!');
    } catch (err: any) {
      setProfileMsg(err.response?.data?.error || 'Password change failed.');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      {checkoutBanner && (
        <div
          className={`p-4 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
            checkoutBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : checkoutBanner.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span className="font-semibold">{checkoutBanner.text}</span>
          <button
            type="button"
            onClick={() => setCheckoutBanner(null)}
            className="text-xs font-bold underline flex-shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. User Profile Header Card (Real Authenticated Profile or Guest Prompt) */}
      {!user ? (
        <div className="bg-white rounded-3xl shadow-xs border border-gray-100 p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-center sm:text-start">
            <h2 className="text-xl font-black text-gray-900">{t('profile.myProfile')} — SAVORU</h2>
            <p className="text-xs text-gray-500 max-w-xl">
              {t('createPost.signInDesc')}
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-shrink-0">
            <Link
              to="/auth"
              className="px-5 py-2.5 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold flex items-center gap-1.5 hover:bg-[#122a24] transition"
            >
              <LogIn size={14} />
              <span>{t('nav.signInCreate')}</span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-3xl shadow-xs border border-gray-100 overflow-hidden">
          {/* Owner Cover Photo Banner */}
          <div className="relative h-28 sm:h-40 w-full bg-gradient-to-r from-[var(--color-brand-primary)] via-[#1b4338] to-amber-700 overflow-hidden">
            {user.coverPhoto ? (
              <img
                src={user.coverPhoto}
                alt={`${user.username} cover`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-[radial-gradient(circle_at_top_right,rgba(251,191,36,0.22),transparent_55%)]" />
            )}
          </div>

          <div className="p-5 sm:p-6 flex flex-col md:flex-row items-center md:items-start gap-6 -mt-12 md:-mt-10 relative z-10">
            <div className="relative group flex-shrink-0">
              <img
                src={user.avatar}
                alt={user.username}
                referrerPolicy="no-referrer"
                className="w-24 h-24 rounded-2xl object-cover ring-4 ring-white shadow-md bg-white"
              />
              {subStatus?.isPremium && (
                <span className="absolute -bottom-1 -right-1 bg-amber-500 text-black text-[10px] font-black px-2 py-0.5 rounded-full shadow-xs">
                  PRO
                </span>
              )}
            </div>

            <div className="flex-1 text-center md:text-left min-w-0 w-full md:pt-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div>
                <div className="flex items-center justify-center md:justify-start gap-2 flex-wrap">
                  <h2 className="text-xl font-black text-gray-900 tracking-tight">
                    {user.name || user.username}
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      user.status === 'approved' || user.status === 'active'
                        ? 'bg-emerald-100 text-emerald-800'
                        : user.status === 'pending'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {user.status}
                  </span>
                </div>
                <p className="text-xs text-gray-500 font-medium flex items-center justify-center md:justify-start gap-2 mt-0.5">
                  <span>@{user.username}</span>
                  {(user.city || user.country) && (
                    <span className="inline-flex items-center gap-1">
                      <Globe size={11} /> {[user.city, user.country].filter(Boolean).join(', ')}
                    </span>
                  )}
                </p>
              </div>

              <div className="flex items-center justify-center md:justify-end gap-2 pt-2 md:pt-0 flex-wrap">
                {isAuthenticatedActive && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateSection(!showCreateSection);
                        setActiveTab(showCreateSection ? 'posts' : 'create');
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[var(--color-brand-primary)] text-white shadow-xs hover:bg-[#122a24] transition"
                    >
                      <PlusCircle size={15} />
                      <span>{t('profile.shareExperience')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={openEditProfile}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-gray-200 text-gray-700 hover:bg-gray-50 transition"
                    >
                      <Edit2 size={14} />
                      <span>{t('profile.editProfile')}</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={logout}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-red-100 text-red-600 hover:bg-red-50 transition"
                >
                  <LogOut size={14} />
                  <span>{t('common.signOut')}</span>
                </button>
              </div>
            </div>

            <p className="text-xs text-gray-600 mt-2.5 max-w-2xl">
              {user.bio || 'No bio added yet. Click Edit Profile to tell food lovers about your favorite cuisines.'}
            </p>

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 sm:gap-3 mt-4 pt-4 border-t border-gray-100 text-xs">
              <button
                type="button"
                onClick={scrollToPosts}
                className="px-3 py-2 rounded-xl hover:bg-amber-50/70 active:scale-[0.98] transition text-start min-h-[44px] flex items-center"
              >
                <span className="font-extrabold text-gray-900 text-sm me-1">
                  {formatNumber(userPosts.length)}
                </span>
                <span className="text-gray-500 font-semibold">{t('common.posts')}</span>
              </button>
              <button
                type="button"
                onClick={() => setFollowModalTab('followers')}
                className="px-3 py-2 rounded-xl hover:bg-amber-50/70 active:scale-[0.98] transition text-start min-h-[44px] flex items-center"
              >
                <span className="font-extrabold text-gray-900 text-sm me-1">
                  {formatNumber(followCounts.followersCount)}
                </span>
                <span className="text-gray-500 font-semibold">{t('common.followers')}</span>
              </button>
              <button
                type="button"
                onClick={() => setFollowModalTab('following')}
                className="px-3 py-2 rounded-xl hover:bg-amber-50/70 active:scale-[0.98] transition text-start min-h-[44px] flex items-center"
              >
                <span className="font-extrabold text-gray-900 text-sm me-1">
                  {formatNumber(followCounts.followingCount)}
                </span>
                <span className="text-gray-500 font-semibold">{t('common.following')}</span>
              </button>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* Language & Account Preferences Card */}
      <div className="bg-white rounded-3xl shadow-xs border border-gray-100 p-5 sm:p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 text-[var(--color-brand-primary)] border border-amber-200/70 flex items-center justify-center flex-shrink-0">
              <Globe size={19} />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base text-gray-900">
                {t('profile.accountSettings')}
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                {t('profile.preferredLanguageHint')}
              </p>
            </div>
          </div>

          <div className="sm:w-72 flex-shrink-0">
            <span className="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">
              {t('profile.preferredLanguage')}
            </span>
            <button
              id="profile-language-select"
              type="button"
              onClick={() => setShowLanguageModal(true)}
              className="w-full px-3.5 py-2.5 rounded-xl text-start bg-gray-50 hover:bg-gray-100 border border-gray-200 transition flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-gray-900 truncate">
                  {languageMeta.nativeName} — {languageMeta.englishName}
                </div>
                <div className="text-[10px] text-gray-500 flex items-center gap-1.5 mt-0.5">
                  <span className="font-mono ltr-keep">{languageMeta.code}</span>
                  <span>•</span>
                  <span>{getCoverageBadgeInfo(languageMeta, t).label}</span>
                </div>
              </div>
              <Globe size={15} className="text-[var(--color-brand-primary)] flex-shrink-0" />
            </button>
          </div>
        </div>

        <FirstLoginLanguageSuggestionCard
          onAccepted={() => {
            setLanguageSavedBanner(true);
            setTimeout(() => setLanguageSavedBanner(false), 3200);
          }}
        />

        {languageSavedBanner && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <Check size={14} className="text-emerald-700 flex-shrink-0" />
            <span>{t('profile.languageSaved')}</span>
          </div>
        )}

        <LanguageSelectorModal
          isOpen={showLanguageModal}
          onClose={() => setShowLanguageModal(false)}
          onLanguageSelected={() => {
            setLanguageSavedBanner(true);
            setTimeout(() => setLanguageSavedBanner(false), 3200);
          }}
        />
      </div>

      {/* Subscription & Feature Usage Quotas Dashboard Card */}
      <div className="bg-white rounded-3xl shadow-xs border border-gray-100 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${
                subStatus?.isPremium
                  ? 'bg-gradient-to-tr from-amber-400 to-amber-200 text-black shadow-md shadow-amber-500/20'
                  : 'bg-emerald-50 text-[var(--color-brand-primary)]'
              }`}
            >
              <Crown size={20} className={subStatus?.isPremium ? 'fill-black/20' : ''} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-extrabold text-base text-gray-900">
                  {subStatus?.isPremium ? t('profile.activePremium') : 'SAVORU Free Plan'}
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                    subStatus?.isPremium ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {subStatus?.isPremium ? t('common.unlimited') : 'FREE TIER'}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {subStatus?.isPremium
                  ? `Active ${subStatus.subscription.plan || 'monthly'} membership — Unlimited access across all features`
                  : 'Independent usage tracking across Food Kuji, Savoru AI, Meal Planner, and Posts'}
              </p>
            </div>
          </div>

          {!subStatus?.isPremium && (
            <button
              type="button"
              onClick={() => setShowPremiumModal(true)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-1.5 self-start sm:self-center flex-shrink-0"
            >
              <Crown size={14} />
              <span>{t('profile.upgradePremium')}</span>
            </button>
          )}
        </div>

        {/* 4 Feature Usage Meters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="min-w-0 p-3.5 bg-gray-50 rounded-2xl border border-gray-100 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-gray-700">
              <span className="flex items-center gap-1.5 min-w-0">
                <Gift size={14} className="text-amber-500 flex-shrink-0" />
                <span className="truncate">Food Kuji</span>
              </span>
              {subStatus?.isPremium ? (
                <span className="text-amber-600 font-extrabold flex items-center gap-1 flex-shrink-0 whitespace-nowrap">
                  <Crown size={12} /> Unlimited
                </span>
              ) : (
                <span className={`flex-shrink-0 tabular-nums whitespace-nowrap ${(subStatus?.remainingUses?.kuji ?? 5) > 0 ? 'text-gray-900' : 'text-red-600 font-black'}`}>
                  {subStatus?.remainingUses?.kuji ?? 5}/5 left
                </span>
              )}
            </div>
            <div className="w-full bg-gray-200 h-1.5 rounded-full overflow-hidden">
              <div
                className={`h-full ${subStatus?.isPremium ? 'bg-amber-400 w-full' : (subStatus?.remainingUses?.kuji ?? 5) > 0 ? 'bg-emerald-500' : 'bg-red-500'}`}
                style={{ width: subStatus?.isPremium ? '100%' : `${((subStatus?.remainingUses?.kuji ?? 5) / 5) * 100}%` }}
              />
            </div>
            <div className="text-[11px] text-gray-500 leading-snug">
              {subStatus?.isPremium ? 'Lifetime unlimited draws' : '5 lifetime free uses (never resets)'}
            </div>
          </div>

          <div className="min-w-0 p-3.5 bg-gray-50 rounded-2xl border border-gray-100 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-gray-700">
              <span className="flex items-center gap-1.5 min-w-0">
                <Sparkles size={14} className="text-emerald-500 flex-shrink-0" />
                <span className="truncate">Savoru AI</span>
              </span>
              {subStatus?.isPremium ? (
                <span className="text-amber-600 font-extrabold flex items-center gap-1 flex-shrink-0 whitespace-nowrap">
                  <Crown size={12} /> Unlimited
                </span>
              ) : (
                <span className={`flex-shrink-0 tabular-nums whitespace-nowrap ${(subStatus?.remainingUses?.ai ?? 5) > 0 ? 'text-gray-900' : 'text-red-600 font-black'}`}>
                  {subStatus?.remainingUses?.ai ?? 5}/5 left
                </span>
              )}
            </div>
            <div className="w-full bg-gray-200 h-1.5 rounded-full overflow-hidden">
              <div
                className={`h-full ${subStatus?.isPremium ? 'bg-amber-400 w-full' : (subStatus?.remainingUses?.ai ?? 5) > 0 ? 'bg-emerald-500' : 'bg-red-500'}`}
                style={{ width: subStatus?.isPremium ? '100%' : `${((subStatus?.remainingUses?.ai ?? 5) / 5) * 100}%` }}
              />
            </div>
            <div className="text-[11px] text-gray-500 leading-snug">
              {subStatus?.isPremium ? 'Lifetime unlimited chats' : '5 lifetime free uses (never resets)'}
            </div>
          </div>

          <div className="min-w-0 p-3.5 bg-gray-50 rounded-2xl border border-gray-100 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-gray-700">
              <span className="flex items-center gap-1.5 min-w-0">
                <Calendar size={14} className="text-indigo-500 flex-shrink-0" />
                <span className="truncate">Meal Planner</span>
              </span>
              {subStatus?.isPremium ? (
                <span className="text-amber-600 font-extrabold flex items-center gap-1 flex-shrink-0 whitespace-nowrap">
                  <Crown size={12} /> Unlimited
                </span>
              ) : (
                <span className={`flex-shrink-0 tabular-nums whitespace-nowrap ${(subStatus?.remainingUses?.planner ?? 5) > 0 ? 'text-gray-900' : 'text-red-600 font-black'}`}>
                  {subStatus?.remainingUses?.planner ?? 5}/5 left
                </span>
              )}
            </div>
            <div className="w-full bg-gray-200 h-1.5 rounded-full overflow-hidden">
              <div
                className={`h-full ${subStatus?.isPremium ? 'bg-amber-400 w-full' : (subStatus?.remainingUses?.planner ?? 5) > 0 ? 'bg-emerald-500' : 'bg-red-500'}`}
                style={{ width: subStatus?.isPremium ? '100%' : `${((subStatus?.remainingUses?.planner ?? 5) / 5) * 100}%` }}
              />
            </div>
            <div className="text-[11px] text-gray-500 leading-snug">
              {subStatus?.isPremium ? 'Lifetime unlimited schedules' : '5 lifetime free uses (never resets)'}
            </div>
          </div>

          <div className="min-w-0 p-3.5 bg-gray-50 rounded-2xl border border-gray-100 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-gray-700">
              <span className="flex items-center gap-1.5 min-w-0">
                <Share2 size={14} className="text-purple-500 flex-shrink-0" />
                <span className="truncate">Posts</span>
              </span>
              {subStatus?.isPremium ? (
                <span className="text-amber-600 font-extrabold flex items-center gap-1 flex-shrink-0 whitespace-nowrap">
                  <Crown size={12} /> Unlimited
                </span>
              ) : (
                <span className={`flex-shrink-0 tabular-nums whitespace-nowrap ${(subStatus?.remainingUses?.post ?? 5) > 0 ? 'text-gray-900' : 'text-red-600 font-black'}`}>
                  {subStatus?.remainingUses?.post ?? 5}/5 left
                </span>
              )}
            </div>
            <div className="w-full bg-gray-200 h-1.5 rounded-full overflow-hidden">
              <div
                className={`h-full ${subStatus?.isPremium ? 'bg-amber-400 w-full' : (subStatus?.remainingUses?.post ?? 5) > 0 ? 'bg-emerald-500' : 'bg-red-500'}`}
                style={{ width: subStatus?.isPremium ? '100%' : `${((subStatus?.remainingUses?.post ?? 5) / 5) * 100}%` }}
              />
            </div>
            <div className="text-[11px] text-gray-500 leading-snug">
              {subStatus?.isPremium ? 'Unlimited posts forever' : `Resets 1st of every month (${new Date().toLocaleString('default', { month: 'short' })})`}
            </div>
          </div>
        </div>

        {/* Reward Points Wallet & Pricing Summary */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50/80 via-orange-50/40 to-emerald-50/40 border border-amber-200/80 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
                <Coins size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-black text-gray-900 tabular-nums">
                    {t('profile.rewardPoints')}: {formatNumber(subStatus?.availablePoints ?? 0)} pts
                  </span>
                  <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                    = ¥{formatNumber(subStatus?.availablePoints ?? 0)}
                  </span>
                  {(subStatus?.reservedPoints ?? 0) > 0 && (
                    <span className="text-[11px] font-semibold text-orange-700 bg-orange-100 px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                      {formatNumber(subStatus?.reservedPoints ?? 0)} pts reserved
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                  Fixed rate: <strong className="tabular-nums whitespace-nowrap">1 Point = ¥1</strong> (
                  <span className="tabular-nums whitespace-nowrap">100 Points = ¥100</span>) • Earn{' '}
                  <strong className="whitespace-nowrap">+1 Point</strong> for every newly published post. Redeem for Monthly (
                  <span className="tabular-nums whitespace-nowrap">¥499</span>) or Yearly (
                  <span className="tabular-nums whitespace-nowrap">¥4,491</span>, 25% OFF from{' '}
                  <span className="tabular-nums whitespace-nowrap">¥5,988</span>).
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start lg:self-center flex-shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => setShowLedger(!showLedger)}
                className="px-3 py-2 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-xs font-bold text-gray-700 flex items-center gap-1.5 transition"
              >
                <History size={13} />
                <span>{showLedger ? 'Hide Ledger' : 'Points & Payments'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPremiumModal(true)}
                className="px-3.5 py-2 rounded-xl bg-[var(--color-brand-primary)] hover:bg-[#122a24] text-white text-xs font-bold flex items-center gap-1.5 transition"
              >
                <Crown size={13} />
                <span>Redeem / Plans</span>
              </button>
            </div>
          </div>

          {showLedger && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-amber-200/70">
              <div className="bg-white/90 rounded-xl p-3 border border-amber-100 space-y-2 min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-normal sm:tracking-wider text-gray-500">
                  Recent Point Activity
                </div>
                {pointTransactions.length === 0 ? (
                  <p className="text-xs text-gray-400">No point transactions yet. Publish a post to earn +1 pt!</p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {pointTransactions.slice(0, 10).map((tx) => (
                      <div key={tx.id} className="flex items-center justify-between gap-2 text-xs py-1 border-b border-gray-100 last:border-0">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-gray-800 truncate">{tx.description}</div>
                          <div className="text-[11px] text-gray-400">
                            {formatDateTime(tx.createdAt)}
                          </div>
                        </div>
                        <span
                          className={`font-black flex-shrink-0 tabular-nums whitespace-nowrap ${
                            tx.amount >= 0 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} pts
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white/90 rounded-xl p-3 border border-amber-100 space-y-2 min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-normal sm:tracking-wider text-gray-500">
                  Recent Payment Records
                </div>
                {paymentHistory.length === 0 ? (
                  <p className="text-xs text-gray-400">No Premium checkout records yet.</p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {paymentHistory.slice(0, 10).map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-2 text-xs py-1 border-b border-gray-100 last:border-0">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-gray-800 capitalize truncate">
                            {p.plan} Premium ({p.paymentMethod || p.provider})
                          </div>
                          <div className="text-[11px] text-gray-400">
                            {p.pointsRedeemed ? `Redeemed ${formatNumber(p.pointsRedeemed)} pts • ` : ''}
                            {formatDate(p.createdAt)}
                          </div>
                        </div>
                        <div className="text-end flex-shrink-0">
                          <div className="font-black text-gray-900">¥{formatNumber(p.amount)}</div>
                          <div
                            className={`text-[10px] font-bold uppercase ${
                              p.status === 'succeeded'
                                ? 'text-emerald-600'
                                : p.status === 'pending'
                                ? 'text-amber-600'
                                : 'text-red-600'
                            }`}
                          >
                            {p.status}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. Embedded Create Post Feature */}
      <div
        ref={createFormRef}
        className="bg-white rounded-3xl shadow-xs border border-gray-100 overflow-hidden transition-all"
      >
        <button
          type="button"
          onClick={() => setShowCreateSection(!showCreateSection)}
          className="w-full p-4 flex items-center justify-between bg-gradient-to-r from-amber-50/70 to-orange-50/40 hover:from-amber-100/60 transition text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--color-brand-primary)] text-white flex items-center justify-center shadow-md shadow-[var(--color-brand-primary)]/20 flex-shrink-0">
              <PlusCircle size={20} />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-gray-900 flex items-center gap-2">
                <span>Create Food Post (Photos & Videos)</span>
              </h3>
              <p className="text-xs text-gray-500">
                Upload real photos/videos, add #hashtags, and earn +1 reward point per published post
              </p>
            </div>
          </div>
          <div className="p-2 rounded-full bg-white/80 text-gray-600 flex-shrink-0">
            {showCreateSection ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </div>
        </button>

        {showCreateSection && (
          !isAuthenticatedActive ? (
            <div className="p-6 border-t border-gray-100 text-center space-y-2">
              {isPendingApproval ? (
                <p className="text-xs text-amber-700 font-semibold flex items-center justify-center gap-1.5">
                  <Clock size={14} /> Your registration is pending admin approval before you can publish posts.
                </p>
              ) : (
                <p className="text-xs text-gray-500">
                  Please <Link to="/auth" className="font-bold text-[var(--color-brand-primary)] underline">sign in</Link> to publish dishes.
                </p>
              )}
            </div>
          ) : (
            <form onSubmit={handleCreatePost} className="p-4 space-y-4 border-t border-gray-100 animate-in fade-in duration-200">
              {formMsg && (
                <div
                  className={`p-3.5 rounded-xl text-xs flex items-center gap-2.5 ${
                    formMsg.type === 'success'
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border border-red-200 text-red-700'
                  }`}
                >
                  {formMsg.type === 'success' ? (
                    <CheckCircle2 size={16} className="flex-shrink-0" />
                  ) : (
                    <AlertCircle size={16} className="flex-shrink-0" />
                  )}
                  <span>{formMsg.text}</span>
                </div>
              )}

              {/* Multipart Photo & Video Upload */}
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600">
                  Photos & Videos
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="cursor-pointer py-2.5 px-3 rounded-xl border-2 border-dashed border-gray-200 hover:border-[var(--color-brand-primary)] text-xs font-bold text-gray-700 flex items-center justify-center gap-2">
                    <Camera size={15} className="text-[var(--color-brand-primary)]" />
                    <span>Upload Photos</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={handleFilesSelected}
                      className="hidden"
                    />
                  </label>
                  <label className="cursor-pointer py-2.5 px-3 rounded-xl border-2 border-dashed border-gray-200 hover:border-amber-500 text-xs font-bold text-gray-700 flex items-center justify-center gap-2">
                    <Video size={15} className="text-amber-600" />
                    <span>Upload Videos</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      multiple
                      onChange={handleFilesSelected}
                      className="hidden"
                    />
                  </label>
                </div>

                {uploadingMedia && (
                  <div className="text-[11px] font-semibold text-gray-600">
                    Uploading media... {uploadProgress}%
                  </div>
                )}

                {mediaList.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {mediaList.map((m) => (
                      <div key={m.id} className="relative rounded-xl overflow-hidden aspect-video bg-black border">
                        {m.mediaType === 'video' ? (
                          <video src={m.url} controls playsInline className="w-full h-full object-cover" />
                        ) : (
                          <img src={m.url} alt="" className="w-full h-full object-cover" />
                        )}
                        <button
                          type="button"
                          onClick={() => setMediaList((prev) => prev.filter((x) => x.id !== m.id))}
                          className="absolute top-1 right-1 p-1 rounded-full bg-black/70 text-white"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
                    {sampleFoodPhotos.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => setPresetUrl(item.url)}
                        className={`relative rounded-xl overflow-hidden aspect-square border-2 transition ${
                          presetUrl === item.url
                            ? 'border-[var(--color-brand-primary)] ring-2 ring-[var(--color-brand-primary)]/30 scale-95'
                            : 'border-transparent opacity-80 hover:opacity-100'
                        }`}
                      >
                        <img src={item.url} alt={item.label} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1">
                  Dish Name *
                </label>
                <input
                  type="text"
                  required
                  value={dish}
                  onChange={(e) => setDish(e.target.value)}
                  placeholder="e.g. Handmade Spicy Pork Dan Dan Noodles, Wagyu Sukiyaki"
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/30 focus:border-[var(--color-brand-primary)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1 flex items-center gap-1">
                    <Tag size={13} />
                    <span>Cuisine Category</span>
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl text-sm border border-gray-200 bg-white focus:outline-none focus:border-[var(--color-brand-primary)]"
                  >
                    {categories.length > 0 ? (
                      categories.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="Traditional">Traditional</option>
                        <option value="Street Food">Street Food</option>
                        <option value="Fine Dining">Fine Dining</option>
                        <option value="Noodles & Ramen">Noodles & Ramen</option>
                        <option value="Dessert & Sweets">Dessert & Sweets</option>
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1 flex items-center gap-1">
                    <MapPin size={13} />
                    <span>Location</span>
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Asakusa, Tokyo"
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-gray-200 focus:outline-none focus:border-[var(--color-brand-primary)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1 flex items-center gap-1">
                  <Hash size={13} />
                  <span>Hashtags</span>
                </label>
                <input
                  type="text"
                  value={hashtagsInput}
                  onChange={(e) => setHashtagsInput(e.target.value)}
                  placeholder="#tokyo #ramen #homemade"
                  className="w-full px-3.5 py-2 rounded-xl text-sm border border-gray-200 focus:outline-none focus:border-[var(--color-brand-primary)]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1">
                  Tasting Notes & Culinary Story *
                </label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tell food lovers about the flavor profile, ingredients, or experience..."
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/30 focus:border-[var(--color-brand-primary)]"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={submitting || uploadingMedia}
                  className="w-full sm:w-auto px-8 py-3 rounded-xl bg-gradient-to-r from-[var(--color-brand-primary)] to-amber-600 hover:from-[#122a24] hover:to-amber-700 text-white font-bold text-sm shadow-md transition disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <span>Publishing Dish...</span>
                  ) : (
                    <>
                      <Sparkles size={16} />
                      <span>Publish Food Post</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )
        )}
      </div>

      {/* 3. Subtabs: My Posts, Followers, Following, Saved Collections */}
      <div ref={postsSectionRef} className="space-y-4 scroll-mt-20">
        <div className="flex items-center gap-2 border-b border-gray-200 pb-2 overflow-x-auto">
          <button
            type="button"
            onClick={scrollToPosts}
            className={`pb-2 px-3 text-sm font-bold border-b-2 whitespace-nowrap transition min-h-[40px] ${
              activeTab === 'posts'
                ? 'border-[var(--color-brand-primary)] text-[var(--color-brand-primary)]'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            {user ? `${t('profile.myPosts')} (${formatNumber(userPosts.length)})` : `${t('common.posts')} (${formatNumber(userPosts.length)})`}
          </button>
          {user && (
            <>
              <button
                type="button"
                onClick={() => setFollowModalTab('followers')}
                className="pb-2 px-3 text-sm font-bold border-b-2 border-transparent text-gray-500 hover:text-gray-800 whitespace-nowrap transition min-h-[40px]"
              >
                {t('common.followers')} ({formatNumber(followCounts.followersCount)})
              </button>
              <button
                type="button"
                onClick={() => setFollowModalTab('following')}
                className="pb-2 px-3 text-sm font-bold border-b-2 border-transparent text-gray-500 hover:text-gray-800 whitespace-nowrap transition min-h-[40px]"
              >
                {t('common.following')} ({formatNumber(followCounts.followingCount)})
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('saved')}
            className={`pb-2 px-3 text-sm font-bold border-b-2 whitespace-nowrap transition min-h-[40px] ${
              activeTab === 'saved'
                ? 'border-[var(--color-brand-primary)] text-[var(--color-brand-primary)]'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            {t('profile.savedCollections')}
          </button>
        </div>

        {activeTab === 'posts' && (
          <div>
            {loadingPosts ? (
              <div className="p-8 text-center text-gray-400 text-xs">
                {t('common.loading')}
              </div>
            ) : userPosts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
                <UtensilsCrossed size={32} className="text-gray-300 mx-auto mb-2" />
                <h4 className="text-sm font-bold text-gray-700">{t('profile.noPostsYet')}</h4>
                <p className="text-xs text-gray-400 mt-1">
                  {t('createPost.subtitle')}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {userPosts.map((post) => (
                  <FoodCard
                    key={post.id}
                    post={post}
                    onPostUpdated={(updated) =>
                      setUserPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
                    }
                    onPostDeleted={(id) => setUserPosts((prev) => prev.filter((p) => p.id !== id))}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'saved' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div>
              <CollectionManager />
            </div>
            <div className="lg:col-span-2">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {sampleFoodPhotos.map((item, i) => (
                  <div
                    key={i}
                    className="relative aspect-square rounded-2xl overflow-hidden border border-gray-100 group shadow-xs"
                  >
                    <img
                      src={item.url}
                      alt={item.label}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent flex items-end p-2.5">
                      <span className="text-white text-xs font-bold leading-tight">{item.label}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Edit Profile & Password Modal */}
      {showEditProfile && user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50">
          <div className="bg-white rounded-3xl w-full max-w-md p-4 sm:p-6 space-y-5 max-h-[90dvh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-black text-base text-gray-900">{t('profile.editProfile')}</h3>
              <button type="button" onClick={() => setShowEditProfile(false)} className="text-gray-400" aria-label={t('common.close')}>
                <X size={18} />
              </button>
            </div>

            {profileMsg && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">
                {profileMsg}
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-3">
              {/* Cover Photo Preview & Upload */}
              <div className="space-y-1.5">
                <div className="h-20 rounded-xl overflow-hidden bg-gradient-to-r from-[var(--color-brand-primary)] to-amber-700 border border-gray-200 relative">
                  {editCoverPhoto && (
                    <img
                      src={editCoverPhoto}
                      alt="Cover preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="cursor-pointer px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-bold hover:bg-gray-50 flex items-center gap-1.5">
                    <Camera size={13} />
                    <span>{editCoverPhoto ? 'Change Cover Photo' : 'Upload Cover Photo'}</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleCoverUpload} className="hidden" />
                  </label>
                  {editCoverPhoto && (
                    <button
                      type="button"
                      onClick={() => setEditCoverPhoto('')}
                      className="text-[11px] font-bold text-red-600 hover:underline"
                    >
                      Remove Cover
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <img src={editAvatar} alt="" referrerPolicy="no-referrer" className="w-14 h-14 rounded-2xl object-cover border" />
                <label className="cursor-pointer px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-bold hover:bg-gray-50 flex items-center gap-1.5">
                  <Camera size={13} />
                  <span>Change Photo</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleAvatarUpload} className="hidden" />
                </label>
              </div>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder={t('profile.fullName')}
                className="w-full px-3 py-2 text-sm border rounded-xl"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={editCountry}
                  onChange={(e) => setEditCountry(e.target.value)}
                  placeholder={t('profile.country')}
                  className="w-full px-3 py-2 text-sm border rounded-xl"
                />
                <input
                  type="text"
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  placeholder={t('location.cityLabel', 'City (Optional)')}
                  className="w-full px-3 py-2 text-sm border rounded-xl"
                />
              </div>
              <textarea
                rows={2}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                placeholder={t('profile.bio')}
                className="w-full px-3 py-2 text-sm border rounded-xl"
              />
              <button
                type="submit"
                disabled={savingProfile}
                className="w-full py-2.5 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold"
              >
                {savingProfile ? t('common.saving') : t('profile.saveChanges')}
              </button>
            </form>

            <form onSubmit={handleChangePassword} className="space-y-2.5 pt-3 border-t">
              <div className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                <KeyRound size={13} /> {t('profile.changePassword')}
              </div>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                className="w-full px-3 py-2 text-xs border rounded-xl"
              />
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (6+ chars)"
                className="w-full px-3 py-2 text-xs border rounded-xl"
              />
              <button
                type="submit"
                disabled={savingPassword}
                className="w-full py-2 rounded-xl border border-gray-300 text-xs font-bold text-gray-800 hover:bg-gray-50"
              >
                {savingPassword ? t('common.saving') : t('profile.changePassword')}
              </button>
            </form>
          </div>
        </div>
      )}

      <PremiumModal
        isOpen={showPremiumModal}
        onClose={() => setShowPremiumModal(false)}
        featureName="All Features Unlimited"
        onUpgraded={() => {
          loadSubscription();
        }}
      />

      {user && (
        <FollowListModal
          isOpen={followModalTab !== null}
          initialTab={followModalTab ?? 'followers'}
          targetUserId={user.id}
          targetUsername={user.username}
          targetDisplayName={user.name || user.username}
          followersCount={followCounts.followersCount}
          followingCount={followCounts.followingCount}
          onClose={() => setFollowModalTab(null)}
          onCountsUpdated={(counts) => {
            setFollowCounts((prev) => ({
              followersCount:
                typeof counts.followersCount === 'number'
                  ? counts.followersCount
                  : prev.followersCount,
              followingCount:
                typeof counts.followingCount === 'number'
                  ? counts.followingCount
                  : prev.followingCount,
            }));
            refreshMe();
          }}
        />
      )}
    </div>
  );
}
