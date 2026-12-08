import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Search,
  MapPin,
  Star,
  UtensilsCrossed,
  X,
  Compass,
  Building2,
  Flame,
  Navigation,
  Loader2,
  Globe,
  Languages,
  RotateCcw,
  CheckCircle2,
} from 'lucide-react';
import {
  discoveryService,
  DiscoveredPlace,
  FamousLocalFood,
  GeoLocationInfo,
  SocialPost,
} from '../services/api';
import { useTranslation } from 'react-i18next';
import { useLocationContext } from '../context/LocationContext';
import { useLanguage } from '../context/LanguageContext';
import { useContentTranslation } from '../hooks/useContentTranslation';
import { TranslateActionBar } from '../components/TranslateControl';
import FoodCard from '../components/FoodCard';

const EXAMPLE_GLOBAL_QUERIES = [
  'Best ramen in Tokyo',
  'Famous food in Kathmandu',
  'Traditional food in Osaka',
  'Best restaurants in Paris',
  'Hotels near Kyoto Station',
  'Street food in Bangkok',
];

export default function SearchPage() {
  const { t } = useTranslation();
  const { formatNumber } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const { discoveryLocation } = useLocationContext();
  const queryParam = searchParams.get('q') || '';

  const [query, setQuery] = useState(queryParam);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [destination, setDestination] = useState<GeoLocationInfo | null>(null);
  const [overview, setOverview] = useState<any>(null);
  const [famousFoods, setFamousFoods] = useState<FamousLocalFood[]>([]);
  const [restaurants, setRestaurants] = useState<DiscoveredPlace[]>([]);
  const [hotels, setHotels] = useState<DiscoveredPlace[]>([]);
  const [communityPosts, setCommunityPosts] = useState<SocialPost[]>([]);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setQuery(queryParam);
    if (!queryParam.trim()) {
      setDestination(null);
      setOverview(null);
      setFamousFoods([]);
      setRestaurants([]);
      setHotels([]);
      setCommunityPosts([]);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    discoveryService
      .searchGlobal(
        {
          q: queryParam.trim(),
          lat: discoveryLocation.lat,
          lng: discoveryLocation.lng,
        },
        controller.signal
      )
      .then((res) => {
        setDestination(res.data?.destination || null);
        setOverview(res.data?.overview || null);
        setFamousFoods(Array.isArray(res.data?.famousFoods) ? res.data.famousFoods : []);
        setRestaurants(Array.isArray(res.data?.restaurants) ? res.data.restaurants : []);
        setHotels(Array.isArray(res.data?.hotels) ? res.data.hotels : []);
        setCommunityPosts(Array.isArray(res.data?.communityPosts) ? res.data.communityPosts : []);
      })
      .catch((err) => {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        setError(err?.response?.data?.error || 'Could not complete global search.');
      })
      .finally(() => {
        if (abortRef.current === controller) setLoading(false);
      });

    return () => controller.abort();
  }, [queryParam, discoveryLocation.lat, discoveryLocation.lng]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearchParams({ q: query.trim() });
  };

  const clearSearch = () => {
    setQuery('');
    setSearchParams({});
  };

  return (
    <div className="space-y-6">
      {/* Global Search Header */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-xs border border-gray-100 space-y-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
            <Globe size={22} className="text-[var(--color-brand-primary)]" />
            <span>{t('search.title')}</span>
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            {t('explore.subtitle')}
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="relative">
          <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('search.placeholder')}
            className="w-full ps-11 pe-24 py-3 rounded-2xl text-sm border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)] bg-gray-50 focus:bg-white transition"
          />
          {query && (
            <button
              type="button"
              onClick={clearSearch}
              className="absolute end-20 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1"
            >
              <X size={16} />
            </button>
          )}
          <button
            type="submit"
            disabled={!query.trim() || loading}
            className="absolute end-2 top-1/2 -translate-y-1/2 px-4 py-1.5 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold shadow-xs hover:bg-[#122a24] disabled:opacity-50 transition"
          >
            {loading ? t('location.searching') : t('common.search')}
          </button>
        </form>

        {/* Example Natural-Language Global Queries */}
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLE_GLOBAL_QUERIES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setSearchParams({ q: ex })}
              className="px-3 py-1 rounded-xl bg-gray-50 hover:bg-amber-50 text-gray-700 hover:text-amber-900 border border-gray-200/70 text-xs font-semibold transition"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="bg-white rounded-3xl border border-gray-100 p-10 flex items-center justify-center gap-3 text-sm font-semibold text-gray-600">
          <Loader2 size={20} className="animate-spin text-[var(--color-brand-primary)]" />
          <span>Searching worldwide food traditions, real places, and hotels for &ldquo;{queryParam}&rdquo;...</span>
        </div>
      )}

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-xs font-bold">
          {error}
        </div>
      )}

      {/* Destination Banner + Map Explorer Jump */}
      {!loading && destination && (
        <div className="bg-gradient-to-r from-[var(--color-brand-primary)] to-[#1b3d34] text-white rounded-3xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 sm:gap-4 min-w-0">
            {overview?.imageUrl ? (
              <img
                src={overview.imageUrl}
                alt={destination.name}
                className="w-16 h-16 rounded-2xl object-cover flex-shrink-0 border border-white/20"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center text-3xl flex-shrink-0">
                {destination.flag}
              </div>
            )}
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-normal sm:tracking-wider px-2 py-0.5 rounded-md bg-amber-400 text-black whitespace-nowrap">
                  Destination Resolved
                </span>
                <span className="text-xs text-gray-200">{destination.country}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-black leading-snug">
                {destination.flag} {destination.name}
              </h2>
              {overview?.summary && (
                <DestinationSummaryWithTranslation summary={overview.summary} />
              )}
            </div>
          </div>

          <Link
            to={`/explore?lat=${destination.lat}&lng=${destination.lng}&name=${encodeURIComponent(
              destination.name
            )}`}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold flex items-center gap-1.5 flex-shrink-0 transition"
          >
            <Compass size={15} />
            <span>Open in Map Explorer</span>
          </Link>
        </div>
      )}

      {/* Famous Local Foods Results */}
      {!loading && famousFoods.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
            <Flame size={17} className="text-amber-600" />
            <span>{t('search.dishesSection')} ({formatNumber(famousFoods.length)})</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {famousFoods.map((food) => (
              <Link
                key={food.slug}
                to={`/discover/food?${new URLSearchParams({
                  name: food.englishName,
                  country: destination?.country || '',
                  city: destination?.city || '',
                  ...(destination ? { lat: String(destination.lat), lng: String(destination.lng) } : {}),
                }).toString()}`}
                className="bg-white rounded-2xl border border-gray-100 shadow-xs overflow-hidden flex flex-col group hover:shadow-md transition"
              >
                <div className="aspect-video bg-gray-100 relative overflow-hidden flex items-center justify-center">
                  {food.imageUrl ? (
                    <img
                      src={food.imageUrl}
                      alt={food.englishName}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <UtensilsCrossed size={24} className="text-gray-300" />
                  )}
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-lg bg-black/65 text-white text-[10px] font-bold">
                    {food.dishType}
                  </span>
                </div>
                <SearchFamousDishBody
                  englishName={food.englishName}
                  localName={food.localName}
                  shortDescription={food.shortDescription}
                />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Restaurants Results */}
      {!loading && restaurants.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
            <UtensilsCrossed size={17} className="text-[var(--color-brand-primary)]" />
            <span>{t('search.placesSection')} ({formatNumber(restaurants.length)})</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {restaurants.map((place) => (
              <div
                key={place.placeId}
                className="bg-white rounded-2xl border border-gray-100 shadow-xs overflow-hidden flex flex-col justify-between hover:shadow-md transition"
              >
                <div className="relative aspect-video bg-gray-100 flex items-center justify-center overflow-hidden">
                  {place.photoUrl ? (
                    <img src={place.photoUrl} alt={place.name} className="w-full h-full object-cover" />
                  ) : (
                    <UtensilsCrossed size={28} className="text-amber-300" />
                  )}
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-lg bg-black/65 text-white text-[10px] font-bold">
                    {place.cuisineOrCategory}
                  </span>
                  {place.priceRange && (
                    <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-amber-500 text-black text-[10px] font-bold">
                      {place.priceRange}
                    </span>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-2.5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-extrabold text-sm text-gray-900 line-clamp-1">{place.name}</h4>
                      {place.rating !== null ? (
                        <span className="flex items-center gap-0.5 text-xs font-bold text-amber-600 flex-shrink-0">
                          <Star size={12} className="fill-amber-400" />
                          <span>{place.rating}</span>
                        </span>
                      ) : (
                        <span className="text-[10px] text-gray-400">No rating</span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 line-clamp-2 mt-1">{place.address}</p>
                  </div>

                  <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
                    <Link
                      to={`/places/${encodeURIComponent(place.placeId)}${
                        destination ? `?originLat=${destination.lat}&originLng=${destination.lng}` : ''
                      }`}
                      className="flex-1 py-1.5 px-3 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold text-center"
                    >
                      Details
                    </Link>
                    <a
                      href={place.directionsUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-1.5 px-3 rounded-xl bg-gray-100 text-gray-800 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Navigation size={11} />
                      <span>Go</span>
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Hotels Results (Strictly Separate Section) */}
      {!loading && hotels.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
            <Building2 size={17} className="text-sky-600" />
            <span>Hotels & Accommodations ({hotels.length})</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {hotels.map((hotel) => (
              <div
                key={hotel.placeId}
                className="bg-white rounded-2xl border border-gray-100 shadow-xs overflow-hidden flex flex-col justify-between hover:shadow-md transition"
              >
                <div className="relative aspect-video bg-gray-100 flex items-center justify-center overflow-hidden">
                  {hotel.photoUrl ? (
                    <img src={hotel.photoUrl} alt={hotel.name} className="w-full h-full object-cover" />
                  ) : (
                    <Building2 size={28} className="text-sky-300" />
                  )}
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-lg bg-sky-700/85 text-white text-[10px] font-bold">
                    {hotel.cuisineOrCategory}
                  </span>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-2.5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-extrabold text-sm text-gray-900 line-clamp-1">{hotel.name}</h4>
                      {hotel.rating !== null ? (
                        <span className="flex items-center gap-0.5 text-xs font-bold text-amber-600 flex-shrink-0">
                          <Star size={12} className="fill-amber-400" />
                          <span>{hotel.rating}</span>
                        </span>
                      ) : (
                        <span className="text-[10px] text-gray-400">No rating</span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 line-clamp-2 mt-1">{hotel.address}</p>
                  </div>

                  <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
                    <Link
                      to={`/places/${encodeURIComponent(hotel.placeId)}${
                        destination ? `?originLat=${destination.lat}&originLng=${destination.lng}` : ''
                      }`}
                      className="flex-1 py-1.5 px-3 rounded-xl bg-sky-700 text-white text-xs font-bold text-center"
                    >
                      Hotel Details
                    </Link>
                    <a
                      href={hotel.directionsUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-1.5 px-3 rounded-xl bg-gray-100 text-gray-800 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Navigation size={11} />
                      <span>Go</span>
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Community Posts Results */}
      {!loading && communityPosts.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base font-black text-gray-900">
            {t('search.communitySection')} ({formatNumber(communityPosts.length)})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {communityPosts.map((post) => (
              <FoodCard key={post.id} post={post} />
            ))}
          </div>
        </section>
      )}

      {/* Empty initial state */}
      {!loading && !queryParam && (
        <div className="bg-white rounded-3xl border border-gray-100 p-8 text-center space-y-3">
          <MapPin size={32} className="mx-auto text-[var(--color-brand-primary)]" />
          <h3 className="text-base font-black text-gray-900">{t('search.title')}</h3>
          <p className="text-xs text-gray-500 max-w-md mx-auto">
            {t('search.placeholder')}
          </p>
          <Link
            to="/explore"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold"
          >
            <Compass size={14} />
            <span>{t('feed.openWorldMap')}</span>
          </Link>
        </div>
      )}
    </div>
  );
}

function DestinationSummaryWithTranslation({ summary }: { summary: string }) {
  const { t } = useTranslation();
  const inputs = React.useMemo(() => [summary], [summary]);
  const {
    status,
    isShowingTranslated,
    translatedTexts,
    displayTargetLangName,
    errorMsg,
    triggerTranslate,
  } = useContentTranslation(inputs);

  return (
    <div className="space-y-1.5 max-w-2xl">
      <p
        dir="auto"
        className={`text-xs text-gray-200 leading-relaxed break-words ${
          isShowingTranslated ? 'whitespace-pre-line' : 'line-clamp-2'
        }`}
      >
        {isShowingTranslated ? translatedTexts[0] : summary}
      </p>

      {status === 'same_language' ? (
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-200">
          <CheckCircle2 size={11} className="flex-shrink-0" />
          <span>{t('feed.alreadyInLanguage', 'Already in your app language')}</span>
        </div>
      ) : status === 'error' ? (
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-rose-200 font-medium">
            {errorMsg || t('feed.translationError', 'Could not translate right now.')}
          </span>
          <button
            type="button"
            onClick={triggerTranslate}
            className="inline-flex items-center gap-1 font-bold text-amber-300 hover:underline"
          >
            <RotateCcw size={11} />
            <span>{t('feed.retry', 'Retry')}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <button
            type="button"
            onClick={triggerTranslate}
            disabled={status === 'loading'}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:underline disabled:opacity-60 transition"
          >
            {status === 'loading' ? (
              <Loader2 size={11} className="animate-spin flex-shrink-0" />
            ) : (
              <Languages size={11} className="flex-shrink-0" />
            )}
            <span>
              {status === 'loading'
                ? t('feed.translating', 'Translating...')
                : status === 'translated'
                ? isShowingTranslated
                  ? t('feed.seeOriginal', 'See Original')
                  : t('feed.seeTranslation', 'See Translation')
                : t('feed.translate', 'Translate')}
            </span>
          </button>
          {status === 'translated' && isShowingTranslated && (
            <span className="text-[11px] text-emerald-200 font-medium">
              • {t('feed.translatedTo', { lang: displayTargetLangName })}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function SearchFamousDishBody({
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
    <div className="p-4 space-y-1.5">
      <h4 dir="auto" className="font-extrabold text-sm text-gray-900 group-hover:text-[var(--color-brand-primary)] break-words">
        {isShowingTranslated ? translatedTexts[0] : englishName}
      </h4>
      {localName && localName !== englishName && (
        <p className="text-xs font-semibold text-amber-700">{localName}</p>
      )}
      <p
        dir="auto"
        className={`text-xs text-gray-500 break-words ${
          isShowingTranslated ? 'whitespace-pre-line leading-relaxed' : 'line-clamp-2'
        }`}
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

