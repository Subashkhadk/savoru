import React, { useState, useEffect, useCallback, useRef } from 'react';
import FoodCard from '../components/FoodCard';
import DailyQuizFeedCard from '../components/DailyQuizFeedCard';
import LocationSelectorBar from '../components/LocationSelectorBar';
import { TranslateActionBar, TranslatableTextBlock } from '../components/TranslateControl';
import { useContentTranslation } from '../hooks/useContentTranslation';
import { FoodCardSkeleton } from '../components/Skeletons';
import {
  Compass,
  Gift,
  Sparkles,
  RefreshCw,
  Flame,
  Calendar,
  MapPin,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Hash,
  UtensilsCrossed,
  Building2,
  Star,
  Navigation,
  Globe,
  TrendingUp,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  discoveryService,
  socialService,
  SocialPost,
  FamousLocalFood,
  DiscoveredPlace,
} from '../services/api';
import { useTranslation } from 'react-i18next';
import { useAuth, useSocialEvent } from '../context/AuthContext';
import { useLocationContext } from '../context/LocationContext';
import { useLanguage } from '../context/LanguageContext';
import { consumeSavedFeedScrollPosition } from '../utils/profileLinks';

type FeedTabKey =
  | 'near_me'
  | 'local_food'
  | 'popular_restaurants'
  | 'famous_dishes'
  | 'trending_food'
  | 'hotels'
  | 'around_world';

const FEED_TABS: Array<{ key: FeedTabKey; labelKey: string; fallbackLabel: string; icon: any }> = [
  { key: 'near_me', labelKey: 'feed.nearMe', fallbackLabel: 'Near Me', icon: MapPin },
  { key: 'local_food', labelKey: 'feed.famousLocalFoods', fallbackLabel: 'Local Food', icon: Flame },
  { key: 'popular_restaurants', labelKey: 'feed.nearbyRestaurants', fallbackLabel: 'Popular Restaurants', icon: UtensilsCrossed },
  { key: 'famous_dishes', labelKey: 'explore.famousFoods', fallbackLabel: 'Famous Dishes', icon: Sparkles },
  { key: 'trending_food', labelKey: 'feed.trendingHashtags', fallbackLabel: 'Trending Food', icon: TrendingUp },
  { key: 'hotels', labelKey: 'explore.hotelsStays', fallbackLabel: 'Hotels & Destinations', icon: Building2 },
  { key: 'around_world', labelKey: 'feed.community', fallbackLabel: 'Around the World', icon: Globe },
];

export default function HomePage() {
  const { t } = useTranslation();
  const { formatDate, formatNumber } = useLanguage();
  const { user, isAuthenticatedActive } = useAuth();
  const { discoveryLocation, hasUserLocation } = useLocationContext();

  const [activeTab, setActiveTab] = useState<FeedTabKey>('near_me');
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [famousFoods, setFamousFoods] = useState<FamousLocalFood[]>([]);
  const [restaurants, setRestaurants] = useState<DiscoveredPlace[]>([]);
  const [hotels, setHotels] = useState<DiscoveredPlace[]>([]);
  const [foodDestinations, setFoodDestinations] = useState<DiscoveredPlace[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedHashtag, setSelectedHashtag] = useState('');

  // Dynamic CMS state
  const [categories, setCategories] = useState<Array<{ id: string; name: string; icon?: string }>>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [qaItems, setQaItems] = useState<any[]>([]);
  const [trendingHashtags, setTrendingHashtags] = useState<Array<{ tag: string; count: number }>>([]);
  const [openQaId, setOpenQaId] = useState<string | null>(null);
  const [eventMessage, setEventMessage] = useState<string | null>(null);

  const feedAbortRef = useRef<AbortController | null>(null);

  const fetchFeed = useCallback(async () => {
    if (feedAbortRef.current) {
      feedAbortRef.current.abort();
    }
    const controller = new AbortController();
    feedAbortRef.current = controller;

    try {
      setLoading(true);
      const res = await discoveryService.getAdaptiveFeed(
        {
          ...(hasUserLocation
            ? {
                lat: discoveryLocation.lat,
                lng: discoveryLocation.lng,
                city: discoveryLocation.city,
                country: discoveryLocation.country,
                countryCode: discoveryLocation.countryCode,
              }
            : {}),
          tab: activeTab,
          category: selectedCategory !== 'All' ? selectedCategory : undefined,
          hashtag: selectedHashtag || undefined,
        },
        controller.signal
      );

      setPosts(Array.isArray(res.data?.posts) ? res.data.posts : []);
      setFamousFoods(Array.isArray(res.data?.famousFoods) ? res.data.famousFoods : []);
      setRestaurants(Array.isArray(res.data?.restaurants) ? res.data.restaurants : []);
      setHotels(Array.isArray(res.data?.hotels) ? res.data.hotels : []);
      setFoodDestinations(Array.isArray(res.data?.foodDestinations) ? res.data.foodDestinations : []);
    } catch (err: any) {
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
      setPosts([]);
    } finally {
      if (feedAbortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [
    hasUserLocation,
    discoveryLocation.lat,
    discoveryLocation.lng,
    discoveryLocation.city,
    discoveryLocation.country,
    discoveryLocation.countryCode,
    activeTab,
    selectedCategory,
    selectedHashtag,
    user?.id,
    isAuthenticatedActive,
  ]);

  const fetchCms = useCallback(async () => {
    try {
      const res = await socialService.getPublicCms();
      setCategories(res.data?.categories || []);
      setEvents(res.data?.events || []);
      setQaItems(res.data?.qaItems || []);
      setTrendingHashtags(res.data?.trendingHashtags || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchFeed();
    return () => {
      feedAbortRef.current?.abort();
    };
  }, [fetchFeed]);

  useEffect(() => {
    if (!loading && posts.length > 0) {
      const savedY = consumeSavedFeedScrollPosition();
      if (savedY !== null) {
        requestAnimationFrame(() => {
          window.scrollTo({ top: savedY, behavior: 'auto' });
        });
      }
    }
  }, [loading, posts.length]);

  useEffect(() => {
    fetchCms();
    const handleNewPost = () => {
      fetchFeed();
      fetchCms();
    };
    window.addEventListener('savoru-post-created', handleNewPost);
    return () => window.removeEventListener('savoru-post-created', handleNewPost);
  }, [fetchFeed, fetchCms]);

  // Real-time WebSocket updates
  useSocialEvent('post:created', (payload) => {
    if (!payload?.post) return;
    setPosts((prev) => [payload.post, ...prev.filter((p) => p.id !== payload.post.id)]);
  });

  useSocialEvent('post:updated', (payload) => {
    if (!payload?.post) return;
    setPosts((prev) => {
      if (payload.post.status !== 'published') {
        return prev.filter((p) => p.id !== payload.post.id);
      }
      const exists = prev.some((p) => p.id === payload.post.id);
      return exists ? prev.map((p) => (p.id === payload.post.id ? payload.post : p)) : [payload.post, ...prev];
    });
  });

  useSocialEvent('post:deleted', (payload) => {
    if (!payload?.postId) return;
    setPosts((prev) => prev.filter((p) => p.id !== payload.postId));
  });

  useSocialEvent('post:liked', (payload) => {
    if (!payload?.postId) return;
    setPosts((prev) =>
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

  useSocialEvent('cms:updated', () => {
    fetchCms();
  });

  const handleRegisterEvent = async (eventId: string) => {
    if (!isAuthenticatedActive) {
      setEventMessage('Please sign in to register for culinary events.');
      return;
    }
    try {
      const res = await socialService.registerForEvent(eventId);
      setEvents((prev) =>
        prev.map((e) =>
          e.id === eventId
            ? { ...e, isRegistered: true, registrationsCount: res.data?.count ?? (e.registrationsCount || 0) + 1 }
            : e
        )
      );
      setEventMessage('Registered for culinary event!');
      setTimeout(() => setEventMessage(null), 3000);
    } catch (err: any) {
      setEventMessage(err.response?.data?.error || 'Could not register for event.');
    }
  };

  const renderPlaceGridCard = (place: DiscoveredPlace) => {
    const isHotel = place.section === 'hotel';
    const detailUrl = `/places/${encodeURIComponent(place.placeId)}?originLat=${discoveryLocation.lat}&originLng=${discoveryLocation.lng}&backCity=${encodeURIComponent(
      discoveryLocation.city
    )}&backCountry=${encodeURIComponent(discoveryLocation.country)}`;

    return (
      <div
        key={place.placeId}
        className="bg-white rounded-3xl border border-gray-100 shadow-xs overflow-hidden flex flex-col justify-between hover:shadow-md transition"
      >
        <div className="relative aspect-video bg-gray-100 flex items-center justify-center overflow-hidden">
          {place.photoUrl ? (
            <img src={place.photoUrl} alt={place.name} className="w-full h-full object-cover" />
          ) : isHotel ? (
            <Building2 size={32} className="text-sky-400" />
          ) : (
            <UtensilsCrossed size={32} className="text-amber-400" />
          )}
          <span className="absolute top-3 left-3 text-[11px] font-bold px-2.5 py-1 rounded-xl bg-black/65 text-white backdrop-blur-xs">
            {isHotel ? 'Hotel & Stay' : place.cuisineOrCategory}
          </span>
          {place.priceRange && (
            <span className="absolute bottom-3 right-3 text-xs font-bold px-2 py-0.5 rounded-lg bg-amber-500 text-black shadow">
              {place.priceRange}
            </span>
          )}
        </div>

        <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-extrabold text-sm sm:text-base text-gray-900 line-clamp-1">
                {place.name}
              </h3>
              {place.rating !== null ? (
                <span className="flex items-center gap-1 text-xs font-bold text-amber-600 flex-shrink-0">
                  <Star size={13} className="fill-amber-400" />
                  <span>{place.rating}</span>
                </span>
              ) : (
                <span className="text-[11px] text-gray-400">No rating</span>
              )}
            </div>
            <p className="text-xs text-gray-500 line-clamp-2 mt-1">{place.address}</p>
            {place.distanceKm !== null && (
              <p className="text-[11px] font-semibold text-emerald-700 mt-1">
                {place.distanceKm} km from {discoveryLocation.city || discoveryLocation.name}
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
            <Link
              to={detailUrl}
              className="flex-1 py-2 px-3 rounded-xl bg-[var(--color-brand-primary)] hover:bg-[#122a24] text-white text-xs font-bold text-center transition"
            >
              {t('explore.viewPlaceDetails')}
            </Link>
            <a
              href={place.directionsUri}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold inline-flex items-center gap-1 transition"
            >
              <Navigation size={12} />
              <span>{t('common.directions')}</span>
            </a>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Hero Welcome & Quick Feature Banners */}
      <div className="bg-gradient-to-r from-[var(--color-brand-primary)] to-[#1b3d34] text-white rounded-3xl p-5 sm:p-7 lg:p-8 shadow-md relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-radial from-amber-500/20 to-transparent pointer-events-none" />
        <div className="relative z-10 space-y-3">
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-lg bg-amber-400/20 text-amber-300 flex-shrink-0">
              <Flame size={18} />
            </span>
            <span className="text-xs font-bold uppercase tracking-normal sm:tracking-wider text-amber-300 leading-snug">
              Worldwide Location-Aware Food Discovery
            </span>
          </div>
          <h1 className="text-xl sm:text-3xl lg:text-4xl font-black tracking-normal sm:tracking-tight leading-tight">
            {hasUserLocation
              ? t('feed.heroNear', { location: discoveryLocation.city || discoveryLocation.country || discoveryLocation.name })
              : t('feed.heroGlobal')}
          </h1>
          <p className="text-xs sm:text-sm text-gray-200 max-w-2xl">
            {t('feed.worldwideHighlights')}
            {hasUserLocation && (
              <> — <strong className="text-amber-300">{discoveryLocation.name}</strong></>
            )}
          </p>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link
              to={
                hasUserLocation
                  ? `/explore?lat=${discoveryLocation.lat}&lng=${discoveryLocation.lng}&name=${encodeURIComponent(
                      discoveryLocation.name
                    )}`
                  : '/explore'
              }
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs flex items-center gap-1.5 shadow-sm transition"
            >
              <Compass size={15} />
              <span>{t('feed.openWorldMap')}</span>
            </Link>
            <Link
              to="/kuji"
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center gap-1.5 border border-white/20 transition"
            >
              <Gift size={15} />
              <span>{t('nav.kuji')}</span>
            </Link>
            <Link
              to="/ai"
              className="px-4 py-2 rounded-xl bg-indigo-500/80 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 transition"
            >
              <Sparkles size={15} />
              <span>{t('nav.aiChef')}</span>
            </Link>
            <Link
              to="/quiz"
              className="px-4 py-2 rounded-xl bg-[#a33e24] hover:bg-[#8d331d] text-white font-bold text-xs flex items-center gap-1.5 border border-orange-300/30 transition"
            >
              <Flame size={15} className="text-amber-300" />
              <span>Daily Food Quiz</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Location Switcher (GPS + Manual Global Selector) */}
      <LocationSelectorBar />

      {/* SAVORU Daily Food Quiz Feed Card */}
      <DailyQuizFeedCard />

      {/* Feed Tabs + Refresh */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-black text-gray-900 tracking-tight flex items-center gap-2 flex-wrap">
              <span>
                {!hasUserLocation || activeTab === 'around_world'
                  ? t('feed.heroGlobal')
                  : t('feed.heroNear', { location: discoveryLocation.city || discoveryLocation.country || discoveryLocation.name })}
              </span>
              <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                {hasUserLocation
                  ? `${discoveryLocation.flag} ${discoveryLocation.country || discoveryLocation.name}`
                  : `🌍 ${t('location.worldwide', 'Worldwide')}`}
              </span>
            </h2>
            <p className="text-xs text-gray-500">
              {hasUserLocation
                ? t('feed.localPostsCount', {
                    count: posts.length,
                    country: discoveryLocation.country || discoveryLocation.name,
                  })
                : t('feed.globalPostsCount', {
                    count: posts.length,
                    defaultValue: `${posts.length} global culinary posts • Select a city or country above for local places`,
                  })}
            </p>
          </div>

          <button
            type="button"
            onClick={fetchFeed}
            disabled={loading}
            className="p-2 rounded-xl text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition"
            title={t('common.refresh')}
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* 7 Required Discovery Feed Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {FEED_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition ${
                  active
                    ? 'bg-[var(--color-brand-primary)] text-white shadow-xs'
                    : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
                }`}
              >
                <Icon size={13} />
                <span>{t(tab.labelKey, tab.fallbackLabel)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Famous Local Dishes Spotlight (when on Near Me, Local Food, or Famous Dishes) */}
      {(activeTab === 'near_me' || activeTab === 'local_food' || activeTab === 'famous_dishes') &&
        famousFoods.length > 0 && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-black text-gray-900 flex items-center gap-2 min-w-0">
                <Flame size={17} className="text-amber-600 flex-shrink-0" />
                <span className="min-w-0 break-words">{t('feed.famousDishesIn', { location: discoveryLocation.city || discoveryLocation.country })}</span>
              </h3>
              <Link
                to={`/explore?lat=${discoveryLocation.lat}&lng=${discoveryLocation.lng}`}
                className="text-xs font-bold text-[var(--color-brand-primary)] hover:underline whitespace-nowrap flex-shrink-0"
              >
                {t('location.exploreMap')} →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {famousFoods.slice(0, activeTab === 'near_me' ? 3 : 6).map((food) => (
                <Link
                  key={food.slug}
                  to={`/discover/food?${new URLSearchParams({
                    name: food.englishName,
                    country: discoveryLocation.country,
                    city: discoveryLocation.city,
                    lat: String(discoveryLocation.lat),
                    lng: String(discoveryLocation.lng),
                  }).toString()}`}
                  className="bg-white rounded-3xl border border-gray-100 shadow-xs overflow-hidden flex flex-col group hover:shadow-md transition"
                >
                  <div className="aspect-video bg-gray-100 relative overflow-hidden flex items-center justify-center">
                    {food.imageUrl ? (
                      <img
                        src={food.imageUrl}
                        alt={food.englishName}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <UtensilsCrossed size={28} className="text-gray-300" />
                    )}
                    <span className="absolute top-3 left-3 text-[10px] font-bold px-2.5 py-1 rounded-xl bg-black/65 text-white backdrop-blur-xs">
                      {food.flag} {food.dishType}
                    </span>
                  </div>
                  <div className="p-4 space-y-1.5 flex-1 flex flex-col justify-between">
                    <FamousDishCardBody
                      englishName={food.englishName}
                      localName={food.localName}
                      shortDescription={food.shortDescription}
                    />
                    <div className="pt-2 text-[11px] font-bold text-[var(--color-brand-primary)]">
                      {t('explore.viewFoodDetails')} →
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

      {/* Popular Restaurants Section (when on Near Me or Popular Restaurants) */}
      {(activeTab === 'near_me' || activeTab === 'popular_restaurants') && restaurants.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-black text-gray-900 flex items-center gap-2 min-w-0">
              <UtensilsCrossed size={17} className="text-[var(--color-brand-primary)] flex-shrink-0" />
              <span className="min-w-0 break-words">{t('feed.placesToEatIn', { location: discoveryLocation.city || discoveryLocation.country })}</span>
            </h3>
            <Link
              to={`/explore?lat=${discoveryLocation.lat}&lng=${discoveryLocation.lng}`}
              className="text-xs font-bold text-[var(--color-brand-primary)] hover:underline whitespace-nowrap flex-shrink-0"
            >
              {t('common.viewAll')} →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {restaurants.slice(0, activeTab === 'near_me' ? 3 : 9).map(renderPlaceGridCard)}
          </div>
        </section>
      )}

      {/* Location-specific prompt for places tabs when no location has been set yet */}
      {!hasUserLocation &&
        (activeTab === 'popular_restaurants' || activeTab === 'famous_dishes' || activeTab === 'hotels') && (
          <div className="bg-white rounded-3xl border border-gray-100 p-8 text-center space-y-2">
            <p className="text-sm font-bold text-gray-800">
              {t('location.selectLocationPromptTitle', 'Choose a city or country to see local places')}
            </p>
            <p className="text-xs text-gray-500 max-w-md mx-auto">
              {t(
                'location.selectLocationPromptDesc',
                'Location is optional. Use the Location Selector above to pick any city or country, or explore the interactive world map.'
              )}
            </p>
          </div>
        )}

      {/* Strictly Separate Hotels & Food Destinations Tab */}
      {activeTab === 'hotels' && hasUserLocation && (
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
                <Building2 size={17} className="text-sky-600" />
                <span>Hotels & Accommodations in {discoveryLocation.city || discoveryLocation.country}</span>
              </h3>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-sky-50 text-sky-800 border border-sky-200">
                Stays & Lodging
              </span>
            </div>
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <FoodCardSkeleton />
                <FoodCardSkeleton />
                <FoodCardSkeleton />
              </div>
            ) : hotels.length === 0 ? (
              <div className="bg-white rounded-3xl border border-gray-100 p-8 text-center text-xs text-gray-500">
                No verified hotels found near this point. Use the Location Selector or World Map to explore another city.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {hotels.map(renderPlaceGridCard)}
              </div>
            )}
          </section>

          {foodDestinations.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
                <Compass size={17} className="text-teal-600" />
                <span>Famous Food Destinations & Attractions</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {foodDestinations.map(renderPlaceGridCard)}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Community Food Posts Section (shown on Near Me, Local Food, Trending, Around World) */}
      {activeTab !== 'hotels' && activeTab !== 'popular_restaurants' && (
        <section className="space-y-4 pt-2">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
                <span>{t('feed.community')}</span>
                <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                  Live
                </span>
              </h3>
            </div>

            {/* Category Filter Strip */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                  selectedCategory === 'All'
                    ? 'bg-[var(--color-brand-primary)] text-white shadow-xs'
                    : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {t('feed.categories.all')}
              </button>
              {categories.map((cat) => {
                const catKeyMap: Record<string, string> = {
                  Traditional: 'feed.categories.traditional',
                  'Street Food': 'feed.categories.streetFood',
                  'Fine Dining': 'feed.categories.fineDining',
                  'Noodles & Ramen': 'feed.categories.noodlesRamen',
                  'Dessert & Sweets': 'feed.categories.dessertSweets',
                };
                const label = catKeyMap[cat.name] ? t(catKeyMap[cat.name]) : cat.name;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.name)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center gap-1.5 ${
                      selectedCategory === cat.name
                        ? 'bg-[var(--color-brand-primary)] text-white shadow-xs'
                        : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {cat.icon && <span>{cat.icon}</span>}
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Trending Hashtags */}
            {(trendingHashtags.length > 0 || selectedHashtag) && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-bold text-gray-400 flex items-center gap-1 me-1">
                  <Hash size={12} /> {t('feed.trendingHashtags')}:
                </span>
                {selectedHashtag && (
                  <button
                    type="button"
                    onClick={() => setSelectedHashtag('')}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 text-black text-[11px] font-bold"
                  >
                    #{selectedHashtag} ×
                  </button>
                )}
                {trendingHashtags
                  .filter((tagItem) => tagItem.tag !== selectedHashtag)
                  .slice(0, 8)
                  .map((tagItem) => (
                    <button
                      key={tagItem.tag}
                      type="button"
                      onClick={() => setSelectedHashtag(tagItem.tag)}
                      className="px-2 py-0.5 rounded-lg bg-white border border-gray-200 text-[11px] font-semibold text-gray-600 hover:border-[var(--color-brand-primary)] hover:text-[var(--color-brand-primary)] transition"
                    >
                      #{tagItem.tag} ({formatNumber(tagItem.count)})
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {loading ? (
              <>
                <FoodCardSkeleton />
                <FoodCardSkeleton />
                <FoodCardSkeleton />
              </>
            ) : posts.length === 0 ? (
              <div className="col-span-full bg-white rounded-3xl border border-gray-100 p-10 text-center space-y-2">
                <p className="text-sm font-bold text-gray-800">{t('feed.noPostsYet')}</p>
                <p className="text-xs text-gray-500">
                  {t('feed.shareFirstDish', {
                    location: hasUserLocation
                      ? discoveryLocation.city || discoveryLocation.country || discoveryLocation.name
                      : t('location.worldwide', 'Worldwide'),
                  })}
                </p>
              </div>
            ) : (
              posts.map((post) => (
                <FoodCard
                  key={post.id}
                  post={post}
                  onHashtagClick={(tag) => setSelectedHashtag(tag)}
                  onPostUpdated={(updated) =>
                    setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
                  }
                  onPostDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
                />
              ))
            )}
          </div>
        </section>
      )}

      {/* Upcoming Culinary Events (Managed via Admin CMS) */}
      {events.length > 0 && (
        <div className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
                <Calendar size={18} className="text-[var(--color-brand-primary)]" />
                <span>Upcoming Culinary Events</span>
              </h3>
              <p className="text-xs text-gray-500">Curated tastings, food walks, and cultural showcases</p>
            </div>
            {eventMessage && (
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-xl">
                {eventMessage}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {events.map((evt) => (
              <div key={evt.id} className="rounded-2xl border border-gray-100 bg-gray-50/60 p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-amber-700">
                    <span>{evt.category}</span>
                    <span>{formatDate(evt.date)}</span>
                  </div>
                  <TranslatableTextBlock
                    text={evt.title}
                    secondaryText={evt.description}
                    textClassName="font-extrabold text-sm text-gray-900 leading-snug break-words"
                    secondaryClassName="text-xs text-gray-600 leading-relaxed break-words whitespace-pre-line"
                  />
                  <div className="flex items-center gap-1 text-[11px] text-gray-500">
                    <MapPin size={12} />
                    <span>{evt.location}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-gray-200/70">
                  <span className="text-[11px] font-semibold text-gray-500">
                    {evt.registrationsCount || 0} / {evt.capacity} joined
                  </span>
                  {evt.isRegistered ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                      <CheckCircle2 size={14} /> Registered
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRegisterEvent(evt.id)}
                      className="px-3 py-1.5 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold hover:bg-[#122a24] transition"
                    >
                      Join Event
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Community Q&A Accordion (Managed via Admin CMS) */}
      {qaItems.length > 0 && (
        <div className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 space-y-3 shadow-xs">
          <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
            <HelpCircle size={18} className="text-amber-600" />
            <span>Community Q&A & Guide</span>
          </h3>
          <div className="divide-y divide-gray-100">
            {qaItems.map((qa) => {
              const open = openQaId === qa.id;
              return (
                <QaAccordionItem
                  key={qa.id}
                  question={qa.question}
                  answer={qa.answer}
                  isOpen={open}
                  onToggle={() => setOpenQaId(open ? null : qa.id)}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function FamousDishCardBody({
  englishName,
  localName,
  shortDescription,
}: {
  englishName: string;
  localName?: string;
  shortDescription: string;
}) {
  const inputs = React.useMemo(
    () => [englishName, shortDescription],
    [englishName, shortDescription]
  );
  const {
    status,
    isShowingTranslated,
    translatedTexts,
    displayTargetLangName,
    errorMsg,
    triggerTranslate,
  } = useContentTranslation(inputs);

  return (
    <div className="space-y-1.5">
      <h4 dir="auto" className="font-extrabold text-sm sm:text-base text-gray-900 group-hover:text-[var(--color-brand-primary)] transition break-words">
        {isShowingTranslated ? translatedTexts[0] : englishName}
      </h4>
      {localName && localName !== englishName && (
        <p className="text-xs font-semibold text-amber-700">{localName}</p>
      )}
      <p
        dir="auto"
        className={`text-xs text-gray-500 mt-1 break-words ${isShowingTranslated ? 'whitespace-pre-line leading-relaxed' : 'line-clamp-2'}`}
      >
        {isShowingTranslated ? translatedTexts[1] : shortDescription}
      </p>
      <TranslateActionBar
        status={status}
        isShowingTranslated={isShowingTranslated}
        displayTargetLangName={displayTargetLangName}
        errorMsg={errorMsg}
        onTrigger={triggerTranslate}
        compact
      />
    </div>
  );
}

function QaAccordionItem({
  question,
  answer,
  isOpen,
  onToggle,
}: {
  question: string;
  answer: string;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const inputs = React.useMemo(() => [question, answer], [question, answer]);
  const {
    status,
    isShowingTranslated,
    translatedTexts,
    displayTargetLangName,
    errorMsg,
    triggerTranslate,
  } = useContentTranslation(inputs);

  return (
    <div className="py-2.5">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between text-left gap-2 py-1"
      >
        <span dir="auto" className="text-sm font-bold text-gray-900 break-words">
          {isShowingTranslated ? translatedTexts[0] : question}
        </span>
        {isOpen ? (
          <ChevronUp size={16} className="text-gray-400 flex-shrink-0" />
        ) : (
          <ChevronDown size={16} className="text-gray-400 flex-shrink-0" />
        )}
      </button>
      {isOpen && (
        <div className="mt-1.5 space-y-2">
          <p dir="auto" className="text-xs text-gray-600 leading-relaxed whitespace-pre-line break-words">
            {isShowingTranslated ? translatedTexts[1] : answer}
          </p>
          <TranslateActionBar
            status={status}
            isShowingTranslated={isShowingTranslated}
            displayTargetLangName={displayTargetLangName}
            errorMsg={errorMsg}
            onTrigger={triggerTranslate}
            compact
          />
        </div>
      )}
    </div>
  );
}
