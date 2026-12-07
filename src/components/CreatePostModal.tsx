import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  X,
  MapPin,
  UtensilsCrossed,
  Tag,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Camera,
  Video,
  Crown,
  Lock,
  Gift,
  Hash,
  Trash2,
  Clock,
  LogIn,
  RefreshCw,
  Plus,
  Play,
  ChevronDown,
  ImageOff,
  Check,
  Loader2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { subscriptionApi, SubscriptionStatus } from '../services/subscriptionApi';
import { mediaService, postService, socialService, MediaAttachment, GeoLocationInfo } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLocationContext, POPULAR_GLOBAL_DESTINATIONS } from '../context/LocationContext';
import PremiumModal from './PremiumModal';

interface CreatePostModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPostCreated?: (newPost: any) => void;
}

const sampleFoodPhotos = [
  { label: 'Himalayan Momo', url: 'https://images.unsplash.com/photo-1625937659734-026857106093?auto=format&fit=crop&q=80&w=800' },
  { label: 'Edomae Sushi', url: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&q=80&w=800' },
  { label: 'Tonkotsu Ramen', url: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&q=80&w=800' },
  { label: 'Hyderabadi Biryani', url: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&q=80&w=800' },
  { label: 'Street Tacos', url: 'https://images.unsplash.com/photo-1565299585323-38d6b0865b47?auto=format&fit=crop&q=80&w=800' },
  { label: 'Wood-Fired Pizza', url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&q=80&w=800' },
];

export const CreatePostModal: React.FC<CreatePostModalProps> = ({
  isOpen,
  onClose,
  onPostCreated,
}) => {
  const { t } = useTranslation();
  const { user, isAuthenticatedActive, isPendingApproval } = useAuth();
  const { discoveryLocation, hasUserLocation } = useLocationContext();

  const [dish, setDish] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [selectedGeo, setSelectedGeo] = useState<GeoLocationInfo | null>(null);
  const [attachGeoCoords, setAttachGeoCoords] = useState(true);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [category, setCategory] = useState('Traditional');
  const [hashtagsInput, setHashtagsInput] = useState('');
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);

  const [mediaList, setMediaList] = useState<MediaAttachment[]>([]);
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [selectedPresetUrl, setSelectedPresetUrl] = useState(sampleFoodPhotos[0].url);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [pointsAwardedMsg, setPointsAwardedMsg] = useState<string | null>(null);
  const [subStatus, setSubStatus] = useState<SubscriptionStatus | null>(null);
  const [showPremiumModal, setShowPremiumModal] = useState(false);

  const changeImageInputRef = useRef<HTMLInputElement>(null);
  const addMorePhotoInputRef = useRef<HTMLInputElement>(null);

  const loadMeta = async () => {
    try {
      const [statusData, cmsRes] = await Promise.all([
        subscriptionApi.getStatus().catch(() => null),
        socialService.getPublicCms().catch(() => null),
      ]);
      if (statusData) setSubStatus(statusData);
      if (cmsRes?.data?.categories?.length) {
        setCategories(cmsRes.data.categories);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadMeta();
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !showPremiumModal) {
          onClose();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = prevOverflow;
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpen, showPremiumModal, onClose]);

  useEffect(() => {
    if (activeMediaIndex >= mediaList.length && mediaList.length > 0) {
      setActiveMediaIndex(mediaList.length - 1);
    }
  }, [mediaList.length, activeMediaIndex]);

  if (!isOpen) return null;

  const markImageFailed = (url: string) => {
    setFailedImages((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>, replaceCurrent = false) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    setError(null);
    setUploadingMedia(true);
    setUploadProgress(0);

    try {
      const res = await mediaService.uploadFiles(files, (pct) => setUploadProgress(pct));
      const uploaded = res.data?.files || [];
      if (uploaded.length > 0) {
        if (replaceCurrent && mediaList.length > 0) {
          setMediaList((prev) => {
            const copy = [...prev];
            copy.splice(activeMediaIndex, 1, ...uploaded);
            return copy;
          });
        } else {
          const nextIndex = mediaList.length;
          setMediaList((prev) => [...prev, ...uploaded]);
          setActiveMediaIndex(nextIndex);
        }
      }
    } catch (err: any) {
      setError(
        err.response?.data?.error ||
          'Media upload failed. Ensure JPG/PNG/WEBP (<=10MB) or MP4/WEBM/MOV (<=50MB).'
      );
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const removeMediaItem = (id: string) => {
    setMediaList((prev) => {
      const idx = prev.findIndex((m) => m.id === id);
      const next = prev.filter((m) => m.id !== id);
      if (idx !== -1 && activeMediaIndex >= next.length) {
        setActiveMediaIndex(Math.max(0, next.length - 1));
      }
      return next;
    });
  };

  const parsedHashtags = hashtagsInput
    .split(/[\s,]+/)
    .map((tag) => tag.trim().replace(/^#+/, ''))
    .filter(Boolean)
    .slice(0, 8);

  const handleSelectQuickLocation = (loc: GeoLocationInfo) => {
    setLocation(loc.name);
    setSelectedGeo(loc);
    setAttachGeoCoords(true);
    setShowLocationPicker(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticatedActive) {
      setError(!user ? 'Please sign in to publish posts.' : `Your account is currently ${user.status}.`);
      return;
    }

    if (!dish.trim() || !description.trim()) {
      setError('Please provide a dish name and caption.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      const effectiveMedia: MediaAttachment[] =
        mediaList.length > 0
          ? mediaList
          : [{ id: `preset-${Date.now()}`, url: selectedPresetUrl, mediaType: 'image' }];

      const resolvedLocationText =
        location.trim() || (hasUserLocation ? discoveryLocation.name : '') || 'Global Cultural Eatery';

      const geoSource =
        selectedGeo && location.trim().toLowerCase() === selectedGeo.name.toLowerCase()
          ? selectedGeo
          : hasUserLocation
          ? discoveryLocation
          : null;

      const activeLocMatchToken = (geoSource?.city || geoSource?.country || '').toLowerCase();
      const shouldUseActiveCoords =
        Boolean(geoSource) &&
        attachGeoCoords &&
        (!location.trim() ||
          (activeLocMatchToken ? location.trim().toLowerCase().includes(activeLocMatchToken) : false));

      const res = await postService.createPost({
        dish: dish.trim(),
        description: description.trim(),
        location: resolvedLocationText,
        locationCity: shouldUseActiveCoords ? geoSource?.city : undefined,
        locationCountry: shouldUseActiveCoords ? geoSource?.country : undefined,
        locationLat: shouldUseActiveCoords ? geoSource?.lat : undefined,
        locationLng: shouldUseActiveCoords ? geoSource?.lng : undefined,
        category,
        media: effectiveMedia,
        image: effectiveMedia.find((m) => m.mediaType === 'image')?.url || selectedPresetUrl,
        videoUrl: effectiveMedia.find((m) => m.mediaType === 'video')?.url,
        hashtags: hashtagsInput,
        status: 'published',
      });

      setSuccess(true);
      const awarded = Number(res.data?.rewardPointsAwarded || 0);
      setPointsAwardedMsg(
        awarded > 0
          ? `Food experience published! +${awarded} Reward Point (¥${awarded}) added to your balance.`
          : 'Food experience published successfully!'
      );
      window.dispatchEvent(new CustomEvent('savoru-post-created'));
      loadMeta();
      if (onPostCreated) {
        onPostCreated(res.data);
      }
      setTimeout(() => {
        setSuccess(false);
        setPointsAwardedMsg(null);
        onClose();
        setDish('');
        setDescription('');
        setLocation('');
        setSelectedGeo(null);
        setHashtagsInput('');
        setMediaList([]);
        setActiveMediaIndex(0);
      }, 1200);
    } catch (err: any) {
      if (err.response?.data?.error === 'QUOTA_EXCEEDED') {
        setShowPremiumModal(true);
        setError(err.response?.data?.message || 'Monthly free post quota reached.');
      } else {
        setError(err.response?.data?.error || 'Failed to publish food experience. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const activeMedia = mediaList.length > 0 ? mediaList[activeMediaIndex] || mediaList[0] : null;
  const activePreset =
    sampleFoodPhotos.find((p) => p.url === selectedPresetUrl) || sampleFoodPhotos[0];
  const quotaReached =
    Boolean(subStatus && !subStatus.isPremium && (subStatus.remainingUses?.post ?? 5) <= 0);
  const remainingPosts = subStatus?.remainingUses?.post ?? 5;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-post-screen-title"
      className="fixed inset-0 z-50 h-dvh w-full flex flex-col bg-[var(--color-brand-background,#fdfaf6)] text-gray-900 overflow-hidden"
    >
      {/* Hidden input for Change / Replace photo action */}
      <input
        ref={changeImageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => handleFilesSelected(e, mediaList.length > 0)}
        className="hidden"
      />
      <input
        ref={addMorePhotoInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
        multiple
        onChange={(e) => handleFilesSelected(e, false)}
        className="hidden"
      />

      {/* Compact Dedicated Top Header */}
      <header className="shrink-0 bg-white/95 backdrop-blur-md border-b border-gray-200/80 z-20">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="w-10 h-10 rounded-xl bg-gray-100 hover:bg-gray-200 active:scale-95 text-gray-700 flex items-center justify-center transition flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-primary)]"
            >
              <ArrowLeft size={19} className="sm:hidden" />
              <X size={19} className="hidden sm:block" />
            </button>
            <div className="min-w-0">
              <h2
                id="create-post-screen-title"
                className="font-extrabold text-base sm:text-lg text-gray-900 leading-tight truncate"
              >
                {t('createPost.headerTitle', 'Create Post')}
              </h2>
              <p className="hidden sm:block text-xs text-gray-500 truncate">
                {t('createPost.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {isAuthenticatedActive && (
              subStatus?.isPremium ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-amber-100 text-amber-900 px-3 py-1.5 rounded-full whitespace-nowrap">
                  <Crown size={13} className="text-amber-600 fill-amber-600" />
                  <span>{t('common.unlimited')}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold bg-amber-50 border border-amber-200 text-amber-900 px-3 py-1.5 rounded-full whitespace-nowrap">
                  <Gift size={13} className="text-amber-600 flex-shrink-0" />
                  <span>{t('common.freeQuota', { remaining: remainingPosts, limit: 5 })}</span>
                </span>
              )
            )}
          </div>
        </div>
      </header>

      {/* Auth / Approval Gate */}
      {!user ? (
        <div className="flex-1 overflow-y-auto flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md bg-white rounded-3xl border border-gray-200/80 shadow-sm p-6 sm:p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--color-brand-primary)]/10 text-[var(--color-brand-primary)] flex items-center justify-center mx-auto">
              <LogIn size={28} />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-extrabold text-lg text-gray-900">{t('createPost.signInTitle')}</h3>
              <p className="text-sm text-gray-500 leading-relaxed">{t('createPost.signInDesc')}</p>
            </div>
            <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
              <Link
                to="/auth"
                onClick={onClose}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[var(--color-brand-primary)] text-white text-sm font-bold hover:bg-[#122a24] transition min-h-[44px]"
              >
                <LogIn size={16} />
                <span>{t('createPost.signInBtn')}</span>
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center px-5 py-3 rounded-xl bg-gray-100 text-gray-700 text-sm font-semibold hover:bg-gray-200 transition min-h-[44px]"
              >
                {t('common.cancel')}
              </button>
            </div>
          </div>
        </div>
      ) : !isAuthenticatedActive ? (
        <div className="flex-1 overflow-y-auto flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md bg-white rounded-3xl border border-gray-200/80 shadow-sm p-6 sm:p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
              <Clock size={28} />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-extrabold text-lg text-gray-900">
                {isPendingApproval ? 'Refreshing Account Status' : `Account ${user.status}`}
              </h3>
              <p className="text-sm text-gray-500 leading-relaxed">
                {isPendingApproval
                  ? 'Please refresh your session to activate posting.'
                  : 'Your account is currently restricted from publishing.'}
              </p>
            </div>
            <Link
              to="/auth"
              onClick={onClose}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-amber-100 text-amber-900 text-sm font-bold hover:bg-amber-200 transition min-h-[44px]"
            >
              Check Account Status
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          {/* Scrollable Form Workspace */}
          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
              {/* Status Banners */}
              {error && (
                <div className="p-3.5 bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm font-medium rounded-2xl flex items-start gap-2.5">
                  <AlertCircle size={18} className="flex-shrink-0 mt-0.5 text-red-600" />
                  <span className="flex-1">{error}</span>
                </div>
              )}

              {success && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-semibold rounded-2xl flex items-center gap-2.5">
                  <CheckCircle2 size={18} className="flex-shrink-0 text-emerald-600" />
                  <span>{pointsAwardedMsg || 'Food experience published successfully!'}</span>
                </div>
              )}

              {/* Responsive Two-Column Studio (Single column mobile, centered 2-col desktop) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
                {/* LEFT COLUMN: Media Studio */}
                <section className="lg:col-span-7 bg-white rounded-2xl sm:rounded-3xl border border-gray-200/80 shadow-xs p-3.5 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Camera size={16} className="text-[var(--color-brand-primary)]" />
                      <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-gray-800">
                        {t('createPost.photosVideos')}
                      </h3>
                    </div>
                    <span className="text-[11px] text-gray-400 font-medium">
                      JPG, PNG, WEBP • MP4, WEBM, MOV
                    </span>
                  </div>

                  {/* Proportionate Media Preview Stage */}
                  <div className="relative w-full aspect-[16/10] max-h-[250px] sm:max-h-[320px] lg:max-h-[360px] rounded-2xl overflow-hidden border border-gray-200 bg-stone-100">
                    {activeMedia ? (
                      activeMedia.mediaType === 'video' ? (
                        <video
                          key={activeMedia.id}
                          src={activeMedia.url}
                          controls
                          playsInline
                          className="w-full h-full object-cover bg-black"
                        />
                      ) : failedImages[activeMedia.url] ? (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-gradient-to-br from-amber-50 via-stone-100 to-emerald-50">
                          <div className="w-12 h-12 rounded-2xl bg-white/90 border border-gray-200 flex items-center justify-center text-gray-500 shadow-xs">
                            <ImageOff size={22} />
                          </div>
                          <p className="text-xs font-semibold text-gray-600">
                            Preview could not be loaded
                          </p>
                          <button
                            type="button"
                            onClick={() => changeImageInputRef.current?.click()}
                            className="text-xs font-bold text-[var(--color-brand-primary)] underline"
                          >
                            Choose another photo
                          </button>
                        </div>
                      ) : (
                        <img
                          src={activeMedia.url}
                          alt="Uploaded dish preview"
                          onError={() => markImageFailed(activeMedia.url)}
                          className="w-full h-full object-cover"
                        />
                      )
                    ) : failedImages[activePreset.url] ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-gradient-to-br from-amber-50 via-stone-100 to-emerald-50">
                        <div className="w-12 h-12 rounded-2xl bg-white/90 border border-gray-200 flex items-center justify-center text-[var(--color-brand-primary)] shadow-xs">
                          <UtensilsCrossed size={22} />
                        </div>
                        <p className="text-sm font-bold text-gray-800">{activePreset.label}</p>
                        <p className="text-xs text-gray-500">
                          Upload your own dish photo or pick another cover below
                        </p>
                      </div>
                    ) : (
                      <img
                        src={activePreset.url}
                        alt={activePreset.label}
                        onError={() => markImageFailed(activePreset.url)}
                        className="w-full h-full object-cover"
                      />
                    )}

                    {/* Top-Left Media Status Label */}
                    <div className="absolute top-2.5 start-2.5 pointer-events-none">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-xs text-white text-[11px] font-semibold">
                        {activeMedia ? (
                          <>
                            <span>
                              {activeMediaIndex + 1} / {mediaList.length}
                            </span>
                          </>
                        ) : (
                          <span>Preset: {activePreset.label}</span>
                        )}
                      </span>
                    </div>

                    {/* Top-Right Clear Change & Remove Controls */}
                    <div className="absolute top-2.5 end-2.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => changeImageInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-xs text-white text-[11px] font-bold transition min-h-[34px]"
                        title="Change photo"
                      >
                        <RefreshCw size={12} />
                        <span>Change</span>
                      </button>

                      {activeMedia && (
                        <button
                          type="button"
                          onClick={() => removeMediaItem(activeMedia.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-red-600/90 hover:bg-red-700 backdrop-blur-xs text-white text-[11px] font-bold transition min-h-[34px]"
                          title="Remove media"
                          aria-label="Remove media"
                        >
                          <Trash2 size={12} />
                          <span className="hidden sm:inline">Remove</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Upload Progress Bar */}
                  {uploadingMedia && (
                    <div className="space-y-1.5 bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-3">
                      <div className="flex items-center justify-between text-xs font-bold text-[var(--color-brand-primary)]">
                        <span className="inline-flex items-center gap-1.5">
                          <Loader2 size={14} className="animate-spin" />
                          <span>{t('createPost.uploading')}</span>
                        </span>
                        <span>{uploadProgress}%</span>
                      </div>
                      <div className="w-full h-2 bg-white rounded-full overflow-hidden border border-emerald-100">
                        <div
                          className="h-full bg-[var(--color-brand-primary)] transition-all duration-150"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Horizontal Thumbnail Selection Gallery */}
                  {mediaList.length > 0 ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-gray-700">
                          Selected Media ({mediaList.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setMediaList([]);
                            setActiveMediaIndex(0);
                          }}
                          className="text-[11px] font-semibold text-gray-500 hover:text-red-600 transition"
                        >
                          Remove all
                        </button>
                      </div>

                      <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                        {mediaList.map((m, idx) => {
                          const isSelected = idx === activeMediaIndex;
                          return (
                            <div
                              key={m.id}
                              className={`relative w-20 h-20 flex-shrink-0 rounded-xl overflow-hidden border-2 transition ${
                                isSelected
                                  ? 'border-[var(--color-brand-primary)] ring-2 ring-[var(--color-brand-primary)]/20'
                                  : 'border-gray-200 hover:border-gray-300'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setActiveMediaIndex(idx)}
                                className="w-full h-full block bg-stone-900 focus:outline-none"
                                aria-label={`Select media ${idx + 1}`}
                              >
                                {m.mediaType === 'video' ? (
                                  <div className="w-full h-full relative bg-stone-900 flex items-center justify-center text-white">
                                    <video
                                      src={m.url}
                                      preload="metadata"
                                      muted
                                      className="w-full h-full object-cover opacity-75"
                                    />
                                    <span className="absolute inset-0 flex items-center justify-center">
                                      <span className="w-7 h-7 rounded-full bg-black/70 flex items-center justify-center">
                                        <Play size={13} className="fill-white text-white ms-0.5" />
                                      </span>
                                    </span>
                                  </div>
                                ) : failedImages[m.url] ? (
                                  <div className="w-full h-full bg-stone-100 flex items-center justify-center text-gray-400">
                                    <ImageOff size={18} />
                                  </div>
                                ) : (
                                  <img
                                    src={m.url}
                                    alt={`Thumbnail ${idx + 1}`}
                                    onError={() => markImageFailed(m.url)}
                                    className="w-full h-full object-cover"
                                  />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeMediaItem(m.id);
                                }}
                                aria-label="Remove item"
                                className="absolute top-1 end-1 w-5 h-5 rounded-full bg-black/75 hover:bg-red-600 text-white flex items-center justify-center transition"
                              >
                                <X size={11} />
                              </button>
                            </div>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => addMorePhotoInputRef.current?.click()}
                          className="w-20 h-20 flex-shrink-0 rounded-xl border-2 border-dashed border-gray-300 hover:border-[var(--color-brand-primary)] bg-gray-50 hover:bg-emerald-50/40 text-gray-500 hover:text-[var(--color-brand-primary)] flex flex-col items-center justify-center gap-1 transition"
                        >
                          <Plus size={18} />
                          <span className="text-[10px] font-bold">Add</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Horizontal Preset Food Photo Selection */
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-gray-700">
                          Preset Food Covers
                        </span>
                        <span className="text-[11px] text-gray-400">
                          Swipe or tap to preview
                        </span>
                      </div>
                      <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1.5 snap-x">
                        {sampleFoodPhotos.map((sample) => {
                          const isSelected = selectedPresetUrl === sample.url;
                          return (
                            <button
                              key={sample.label}
                              type="button"
                              onClick={() => setSelectedPresetUrl(sample.url)}
                              className={`group relative w-28 sm:w-32 flex-shrink-0 snap-start rounded-xl overflow-hidden border-2 bg-white text-start transition ${
                                isSelected
                                  ? 'border-[var(--color-brand-primary)] ring-2 ring-[var(--color-brand-primary)]/15'
                                  : 'border-gray-200/80 hover:border-gray-300'
                              }`}
                            >
                              <div className="relative aspect-[4/3] w-full bg-stone-100 overflow-hidden">
                                {failedImages[sample.url] ? (
                                  <div className="w-full h-full flex items-center justify-center text-gray-400 bg-stone-100">
                                    <UtensilsCrossed size={18} />
                                  </div>
                                ) : (
                                  <img
                                    src={sample.url}
                                    alt={sample.label}
                                    onError={() => markImageFailed(sample.url)}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                  />
                                )}
                                {isSelected && (
                                  <span className="absolute top-1.5 end-1.5 w-5 h-5 rounded-full bg-[var(--color-brand-primary)] text-white flex items-center justify-center shadow-xs">
                                    <Check size={11} className="stroke-[3]" />
                                  </span>
                                )}
                              </div>
                              <div className="px-2 py-1.5 bg-white">
                                <p
                                  className={`text-[11px] truncate ${
                                    isSelected
                                      ? 'font-bold text-[var(--color-brand-primary)]'
                                      : 'font-semibold text-gray-700'
                                  }`}
                                >
                                  {sample.label}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Photo & Video Upload Action Cards */}
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-1">
                    <label className="cursor-pointer group rounded-2xl border border-gray-200 hover:border-[var(--color-brand-primary)] bg-gray-50/70 hover:bg-emerald-50/35 p-3 sm:p-3.5 flex items-center gap-3 transition min-h-[56px]">
                      <div className="w-10 h-10 rounded-xl bg-emerald-100/80 text-[var(--color-brand-primary)] flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
                        <Camera size={19} />
                      </div>
                      <div className="min-w-0">
                        <span className="block text-xs sm:text-sm font-bold text-gray-900 truncate">
                          {t('createPost.uploadPhotos')}
                        </span>
                        <span className="block text-[10px] sm:text-[11px] text-gray-500 truncate">
                          Up to 10MB
                        </span>
                      </div>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        onChange={(e) => handleFilesSelected(e, false)}
                        className="hidden"
                      />
                    </label>

                    <label className="cursor-pointer group rounded-2xl border border-gray-200 hover:border-amber-500 bg-gray-50/70 hover:bg-amber-50/40 p-3 sm:p-3.5 flex items-center gap-3 transition min-h-[56px]">
                      <div className="w-10 h-10 rounded-xl bg-amber-100/80 text-amber-700 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
                        <Video size={19} />
                      </div>
                      <div className="min-w-0">
                        <span className="block text-xs sm:text-sm font-bold text-gray-900 truncate">
                          {t('createPost.uploadVideos')}
                        </span>
                        <span className="block text-[10px] sm:text-[11px] text-gray-500 truncate">
                          Up to 50MB
                        </span>
                      </div>
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime"
                        multiple
                        onChange={(e) => handleFilesSelected(e, false)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </section>

                {/* RIGHT COLUMN: Post Details */}
                <section className="lg:col-span-5 bg-white rounded-2xl sm:rounded-3xl border border-gray-200/80 shadow-xs p-3.5 sm:p-5 space-y-4">
                  {/* Dish Name */}
                  <div>
                    <label
                      htmlFor="create-post-dish"
                      className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1.5"
                    >
                      {t('createPost.dishName')}
                    </label>
                    <div className="relative">
                      <UtensilsCrossed
                        size={16}
                        className="absolute start-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                      />
                      <input
                        id="create-post-dish"
                        type="text"
                        required
                        value={dish}
                        onChange={(e) => setDish(e.target.value)}
                        placeholder={t('createPost.dishPlaceholder')}
                        className="w-full ps-10 pe-3.5 py-2.5 min-h-[44px] rounded-xl text-[16px] sm:text-sm bg-gray-50/60 border border-gray-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)] transition"
                      />
                    </div>
                  </div>

                  {/* Food Experience / Caption */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="create-post-caption"
                        className="text-xs font-bold uppercase tracking-wider text-gray-600"
                      >
                        {t('createPost.notes')}
                      </label>
                      <span className="text-[11px] text-gray-400 tabular-nums">
                        {description.length}
                      </span>
                    </div>
                    <textarea
                      id="create-post-caption"
                      required
                      rows={4}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={t('createPost.notesPlaceholder')}
                      className="w-full px-3.5 py-2.5 rounded-xl text-[16px] sm:text-sm leading-relaxed bg-gray-50/60 border border-gray-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)] transition resize-y min-h-[104px]"
                    />
                  </div>

                  {/* Food Category Selector */}
                  <div>
                    <label
                      htmlFor="create-post-category"
                      className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-600 mb-1.5"
                    >
                      <Tag size={13} />
                      <span>{t('createPost.category')}</span>
                    </label>
                    <div className="relative">
                      <select
                        id="create-post-category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full appearance-none ps-3.5 pe-10 py-2.5 min-h-[44px] rounded-xl text-[16px] sm:text-sm bg-gray-50/60 border border-gray-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)] transition font-medium text-gray-800"
                      >
                        {categories.length > 0 ? (
                          categories.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))
                        ) : (
                          <>
                            <option value="Traditional">{t('feed.categories.traditional')}</option>
                            <option value="Street Food">{t('feed.categories.streetFood')}</option>
                            <option value="Fine Dining">{t('feed.categories.fineDining')}</option>
                            <option value="Noodles & Ramen">{t('feed.categories.noodlesRamen')}</option>
                            <option value="Dessert & Sweets">{t('feed.categories.dessertSweets')}</option>
                          </>
                        )}
                      </select>
                      <ChevronDown
                        size={16}
                        className="absolute end-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                      />
                    </div>
                  </div>

                  {/* Location Selector */}
                  <div className="relative">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="create-post-location"
                        className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-600"
                      >
                        <MapPin size={13} />
                        <span>{t('createPost.locationCity')}</span>
                      </label>
                      <div className="flex items-center gap-2.5">
                        {hasUserLocation && (discoveryLocation.city || discoveryLocation.country) && (
                          <button
                            type="button"
                            onClick={() => {
                              setLocation(discoveryLocation.name);
                              setSelectedGeo(discoveryLocation);
                              setAttachGeoCoords(true);
                              setShowLocationPicker(false);
                            }}
                            className="text-[11px] font-bold text-[var(--color-brand-primary)] hover:underline"
                          >
                            {t('createPost.useCurrentCity', {
                              city: discoveryLocation.city || discoveryLocation.country,
                            })}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowLocationPicker((prev) => !prev)}
                          className="text-[11px] font-semibold text-gray-500 hover:text-gray-800 inline-flex items-center gap-0.5"
                        >
                          <span>Cities</span>
                          <ChevronDown
                            size={12}
                            className={`transition-transform ${showLocationPicker ? 'rotate-180' : ''}`}
                          />
                        </button>
                      </div>
                    </div>

                    <div className="relative">
                      <MapPin
                        size={16}
                        className="absolute start-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                      />
                      <input
                        id="create-post-location"
                        type="text"
                        value={location}
                        onChange={(e) => {
                          setLocation(e.target.value);
                          setSelectedGeo(null);
                        }}
                        placeholder={
                          hasUserLocation ? `e.g. ${discoveryLocation.name}` : 'e.g. Kathmandu, Nepal'
                        }
                        className="w-full ps-10 pe-9 py-2.5 min-h-[44px] rounded-xl text-[16px] sm:text-sm bg-gray-50/60 border border-gray-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)] transition"
                      />
                      {location && (
                        <button
                          type="button"
                          onClick={() => {
                            setLocation('');
                            setSelectedGeo(null);
                          }}
                          aria-label={t('location.clearLocation')}
                          className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-200/60 transition"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>

                    {showLocationPicker && (
                      <div className="mt-2 p-2.5 rounded-2xl bg-gray-50 border border-gray-200/90 space-y-2">
                        <p className="text-[11px] font-bold text-gray-500 px-1">
                          {t('location.popularDestinations')}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {POPULAR_GLOBAL_DESTINATIONS.slice(0, 8).map((dest) => (
                            <button
                              key={dest.name}
                              type="button"
                              onClick={() => handleSelectQuickLocation(dest)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-emerald-50 border border-gray-200 hover:border-[var(--color-brand-primary)] text-xs font-medium text-gray-700 transition"
                            >
                              <span>{dest.flag}</span>
                              <span>{dest.city || dest.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Hashtags */}
                  <div>
                    <label
                      htmlFor="create-post-hashtags"
                      className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-600 mb-1.5"
                    >
                      <Hash size={13} />
                      <span>{t('createPost.hashtags')}</span>
                    </label>
                    <div className="relative">
                      <Hash
                        size={16}
                        className="absolute start-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                      />
                      <input
                        id="create-post-hashtags"
                        type="text"
                        value={hashtagsInput}
                        onChange={(e) => setHashtagsInput(e.target.value)}
                        placeholder={t('createPost.hashtagsPlaceholder')}
                        className="w-full ps-10 pe-3.5 py-2.5 min-h-[44px] rounded-xl text-[16px] sm:text-sm bg-gray-50/60 border border-gray-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)] transition"
                      />
                    </div>
                    {parsedHashtags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {parsedHashtags.map((tag, idx) => (
                          <span
                            key={`${tag}-${idx}`}
                            className="text-[11px] font-semibold text-[var(--color-brand-primary)] bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-lg"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          </div>

          {/* Pinned Safe-Area Publish Footer */}
          <footer className="shrink-0 bg-white/95 backdrop-blur-md border-t border-gray-200/80 px-3 sm:px-6 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
            <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              {quotaReached ? (
                <>
                  <div className="flex items-center gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    <Lock size={15} className="text-amber-600 flex-shrink-0" />
                    <span>Monthly free limit reached (5/5 posts published). Resets automatically next month.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPremiumModal(true)}
                    className="w-full sm:w-auto sm:min-w-[240px] min-h-[48px] px-6 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold text-sm shadow-md transition flex items-center justify-center gap-2"
                  >
                    <Crown size={17} />
                    <span>{t('createPost.unlockUnlimited')}</span>
                  </button>
                </>
              ) : (
                <>
                  <div className="hidden sm:flex items-center gap-2 text-xs text-gray-500">
                    <Sparkles size={15} className="text-amber-500 flex-shrink-0" />
                    <span>
                      {mediaList.length > 0
                        ? `${mediaList.length} media file${mediaList.length > 1 ? 's' : ''} ready`
                        : `Cover: ${activePreset.label}`}
                      {' • '}
                      {category}
                    </span>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || success || uploadingMedia}
                    className="w-full sm:w-auto sm:min-w-[240px] min-h-[48px] px-6 py-3 rounded-xl bg-gradient-to-r from-[var(--color-brand-primary)] to-[#255449] hover:from-[#122a24] hover:to-[#1a3c34] text-white font-bold text-sm shadow-md shadow-[var(--color-brand-primary)]/20 transition disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>{t('createPost.publishing')}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={16} />
                        <span>{t('createPost.publish')}</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </footer>
        </form>
      )}

      <PremiumModal
        isOpen={showPremiumModal}
        onClose={() => setShowPremiumModal(false)}
        featureName="Post Publishing"
        onUpgraded={() => {
          loadMeta();
        }}
      />
    </div>
  );
};

export default CreatePostModal;
