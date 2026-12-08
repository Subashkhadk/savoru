import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  UtensilsCrossed,
  MapPin,
  Sparkles,
  BookOpen,
  Star,
  Navigation,
  Loader2,
  Compass,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { discoveryService, DiscoveredPlace, SocialPost } from '../services/api';
import { FoodCardSkeleton } from '../components/Skeletons';
import FoodCard from '../components/FoodCard';
import { useContentTranslation } from '../hooks/useContentTranslation';
import { TranslateActionBar } from '../components/TranslateControl';

export default function FoodDetailPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const name = searchParams.get('name') || '';
  const country = searchParams.get('country') || '';
  const city = searchParams.get('city') || '';
  const latParam = searchParams.get('lat');
  const lngParam = searchParams.get('lng');
  const lat = latParam ? Number(latParam) : undefined;
  const lng = lngParam ? Number(lngParam) : undefined;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [food, setFood] = useState<any>(null);
  const [whereToTry, setWhereToTry] = useState<DiscoveredPlace[]>([]);
  const [relatedPosts, setRelatedPosts] = useState<SocialPost[]>([]);

  const foodTranslateInputs = React.useMemo(
    () => [
      food?.shortDescription || '',
      food?.culturalBackground || '',
      food?.howItsEaten || '',
    ],
    [food?.shortDescription, food?.culturalBackground, food?.howItsEaten]
  );
  const {
    status: foodTransStatus,
    isShowingTranslated: isFoodTranslated,
    translatedTexts: translatedFoodTexts,
    displayTargetLangName: foodTargetLangName,
    errorMsg: foodTransError,
    triggerTranslate: handleTranslateFood,
  } = useContentTranslation(foodTranslateInputs);

  useEffect(() => {
    if (!name.trim()) {
      setError('No dish specified.');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    discoveryService
      .getFoodDetail(
        {
          name,
          country: country || undefined,
          city: city || undefined,
          lat: Number.isFinite(lat as number) ? lat : undefined,
          lng: Number.isFinite(lng as number) ? lng : undefined,
        },
        controller.signal
      )
      .then((res) => {
        setFood(res.data?.food || null);
        setWhereToTry(Array.isArray(res.data?.whereToTry) ? res.data.whereToTry : []);
        setRelatedPosts(Array.isArray(res.data?.relatedPosts) ? res.data.relatedPosts : []);
      })
      .catch((err) => {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        setError(err?.response?.data?.error || 'Could not load food details right now.');
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [name, country, city, lat, lng]);

  const backToMapUrl =
    typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)
      ? `/explore?lat=${lat}&lng=${lng}&name=${encodeURIComponent([city, country].filter(Boolean).join(', '))}`
      : '/explore';

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="bg-white rounded-3xl border border-gray-100 p-8 flex items-center justify-center gap-3 text-sm font-semibold text-gray-600">
          <Loader2 size={18} className="animate-spin text-[var(--color-brand-primary)]" />
          <span>Loading cultural food profile for {name}...</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <FoodCardSkeleton />
          <FoodCardSkeleton />
        </div>
      </div>
    );
  }

  if (error || !food) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-3xl border border-gray-100 p-8 text-center space-y-4">
        <UtensilsCrossed size={36} className="mx-auto text-gray-300" />
        <h2 className="text-lg font-black text-gray-900">{error || 'Food item unavailable'}</h2>
        <button
          type="button"
          onClick={() => navigate(backToMapUrl)}
          className="px-4 py-2 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold"
        >
          Back to Map Explorer
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Top Navigation */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <button
          type="button"
          onClick={() => navigate(backToMapUrl)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-xs font-bold text-gray-800 transition"
        >
          <ArrowLeft size={14} />
          <span>{t('foodDetail.backToExplore')}</span>
        </button>

        <div className="flex items-center gap-2 text-[11px] font-semibold">
          {food.descriptionSource === 'ai_cultural_guide' ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200">
              <Sparkles size={12} />
              <span>AI Culinary Guide</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 border border-sky-200">
              <BookOpen size={12} />
              <span>Wikipedia Reference</span>
            </span>
          )}
          {food.imageSource !== 'unavailable' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-100 text-gray-700">
              <Info size={12} />
              <span>Photo: {food.imageSource === 'wikimedia_commons' ? 'Wikimedia Commons' : 'Wikipedia'}</span>
            </span>
          )}
        </div>
      </div>

      {/* Hero Card */}
      <div className="bg-white rounded-3xl border border-gray-100 shadow-xs overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-5 bg-gray-100 min-h-[260px] lg:min-h-[380px] relative flex items-center justify-center">
          {food.imageUrl ? (
            <img
              src={food.imageUrl}
              alt={food.englishName}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="p-8 text-center text-gray-400 space-y-2">
              <UtensilsCrossed size={40} className="mx-auto opacity-50" />
              <p className="text-xs font-medium">Reference photo unavailable</p>
            </div>
          )}
          <span className="absolute top-4 left-4 px-3 py-1 rounded-xl bg-black/70 text-white text-xs font-bold backdrop-blur-xs">
            {food.dishType || 'Regional Dish'}
          </span>
        </div>

        <div className="lg:col-span-7 p-4 sm:p-8 flex flex-col justify-between space-y-5 min-w-0">
          <div className="space-y-3 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200/70 max-w-full px-3 py-1 rounded-xl">
              <MapPin size={13} className="flex-shrink-0" />
              <span className="break-words">
                {food.originRegion} • {food.originCountry}
              </span>
            </div>

            <div>
              <h1 className="text-xl sm:text-3xl font-black text-gray-900 tracking-normal sm:tracking-tight break-words">
                {food.englishName}
              </h1>
              {(food.localName && food.localName !== food.englishName) || food.nativeScript ? (
                <p className="text-sm font-bold text-amber-700 mt-1 break-words">
                  {food.localName} {food.nativeScript ? `(${food.nativeScript})` : ''}
                </p>
              ) : null}
            </div>

            <p dir="auto" className="text-sm text-gray-700 leading-relaxed whitespace-pre-line break-words">
              {isFoodTranslated ? translatedFoodTexts[0] : food.shortDescription}
            </p>

            {food.culturalBackground && (
              <div className="bg-stone-50 border border-stone-200/70 rounded-2xl p-4 space-y-1.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-500">
                  {t('foodDetail.culturalBackground')}
                </h3>
                <p dir="auto" className="text-xs sm:text-sm text-gray-700 leading-relaxed whitespace-pre-line break-words">
                  {isFoodTranslated ? translatedFoodTexts[1] : food.culturalBackground}
                </p>
              </div>
            )}

            {food.howItsEaten && (
              <div className="flex items-start gap-2 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200/70 rounded-2xl p-3.5">
                <CheckCircle2 size={15} className="text-emerald-700 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">{t('foodDetail.howItsEaten')}: </span>
                  <span dir="auto" className="whitespace-pre-line break-words">
                    {isFoodTranslated ? translatedFoodTexts[2] : food.howItsEaten}
                  </span>
                </div>
              </div>
            )}

            <TranslateActionBar
              status={foodTransStatus}
              isShowingTranslated={isFoodTranslated}
              displayTargetLangName={foodTargetLangName}
              errorMsg={foodTransError}
              onTrigger={handleTranslateFood}
              compact={false}
            />
          </div>

          {Array.isArray(food.keyIngredients) && food.keyIngredients.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-gray-100">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-500">
                {t('foodDetail.keyIngredients')}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {food.keyIngredients.map((ing: string) => (
                  <span
                    key={ing}
                    className="px-2.5 py-1 rounded-lg bg-gray-100 text-gray-800 text-xs font-semibold"
                  >
                    {ing}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Where to Try This Dish (Verified Local Places) */}
      <div className="bg-white rounded-3xl border border-gray-100 p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black text-gray-900 flex items-center gap-2">
              <Compass size={18} className="text-[var(--color-brand-primary)] flex-shrink-0" />
              <span className="break-words">{t('foodDetail.whereToTry')} — {food.englishName}</span>
            </h2>
            <p className="text-xs text-gray-500">
              Verified local restaurants & eateries near {city || country || 'your selected destination'}
            </p>
          </div>
          <Link
            to={backToMapUrl}
            className="text-xs font-bold text-[var(--color-brand-primary)] hover:underline"
          >
            Explore Full Map →
          </Link>
        </div>

        {whereToTry.length === 0 ? (
          <div className="rounded-2xl bg-gray-50 border border-gray-200/70 p-6 text-center text-xs text-gray-500">
            No verified restaurants matched this specific query yet. Open the Map Explorer to search nearby restaurants in {city || country || 'another area'}.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {whereToTry.map((place) => (
              <div
                key={place.placeId}
                className="rounded-2xl border border-gray-200/80 bg-gray-50/60 overflow-hidden flex flex-col justify-between hover:shadow-md transition"
              >
                <div className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-extrabold text-sm text-gray-900 line-clamp-1">{place.name}</h3>
                    {place.rating !== null ? (
                      <span className="flex items-center gap-1 text-xs font-bold text-amber-600 flex-shrink-0 tabular-nums whitespace-nowrap">
                        <Star size={12} className="fill-amber-400" />
                        <span>{place.rating}</span>
                        {place.reviewsCount !== null && (
                          <span className="text-gray-400 font-normal">({place.reviewsCount})</span>
                        )}
                      </span>
                    ) : (
                      <span className="text-[11px] text-gray-400 flex-shrink-0">No rating</span>
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-emerald-800">{place.cuisineOrCategory}</p>
                  <p className="text-xs text-gray-500 line-clamp-2">{place.address}</p>
                </div>

                <div className="px-4 py-3 bg-white border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                  <Link
                    to={`/places/${encodeURIComponent(place.placeId)}?${new URLSearchParams({
                      ...(typeof lat === 'number' && Number.isFinite(lat) ? { originLat: String(lat) } : {}),
                      ...(typeof lng === 'number' && Number.isFinite(lng) ? { originLng: String(lng) } : {}),
                      ...(city ? { backCity: city } : {}),
                      ...(country ? { backCountry: country } : {}),
                    }).toString()}`}
                    className="px-3 py-1.5 rounded-xl bg-[var(--color-brand-primary)] hover:bg-[#122a24] text-white text-xs font-bold transition"
                  >
                    View Place
                  </Link>
                  <a
                    href={place.directionsUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold inline-flex items-center gap-1 transition"
                  >
                    <Navigation size={12} />
                    <span>{t('common.directions')}</span>
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Related Community Posts */}
      {relatedPosts.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-black text-gray-900">{t('foodDetail.relatedCommunityPosts')}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {relatedPosts.map((post) => (
              <FoodCard key={post.id} post={post} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
