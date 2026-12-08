import { useState, useEffect } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
} from '@vis.gl/react-google-maps';
import {
  ArrowLeft,
  Star,
  MapPin,
  Clock,
  Phone,
  Globe,
  Navigation,
  ExternalLink,
  UtensilsCrossed,
  Building2,
  CheckCircle2,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { discoveryService, PlaceDetailFull } from '../services/api';
import { useLocationContext } from '../context/LocationContext';
import { TranslatableTextBlock } from '../components/TranslateControl';

export default function PlaceDetailPage() {
  const { t } = useTranslation();
  const { placeId } = useParams<{ placeId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { discoveryLocation } = useLocationContext();

  const originLat = searchParams.get('originLat')
    ? Number(searchParams.get('originLat'))
    : discoveryLocation.lat;
  const originLng = searchParams.get('originLng')
    ? Number(searchParams.get('originLng'))
    : discoveryLocation.lng;

  const backCity = searchParams.get('backCity') || discoveryLocation.city;
  const backCountry = searchParams.get('backCountry') || discoveryLocation.country;

  const [mapsApiKey, setMapsApiKey] = useState<string>('');
  const [place, setPlace] = useState<PlaceDetailFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

  useEffect(() => {
    axios
      .get('/api/config/maps')
      .then((res) => setMapsApiKey(res.data?.apiKey || ''))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!placeId) {
      setError('Invalid place identifier.');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    discoveryService
      .getPlaceDetail(
        placeId,
        {
          originLat: Number.isFinite(originLat) ? originLat : undefined,
          originLng: Number.isFinite(originLng) ? originLng : undefined,
        },
        controller.signal
      )
      .then((res) => {
        setPlace(res.data?.place || null);
        setActivePhotoIdx(0);
      })
      .catch((err) => {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        setError(err?.response?.data?.error || 'Could not load verified details for this place.');
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [placeId, originLat, originLng]);

  const backUrl = `/explore?lat=${encodeURIComponent(String(originLat))}&lng=${encodeURIComponent(
    String(originLng)
  )}&name=${encodeURIComponent([backCity, backCountry].filter(Boolean).join(', '))}`;

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto bg-white rounded-3xl border border-gray-100 p-10 flex items-center justify-center gap-3 text-sm font-semibold text-gray-600">
        <Loader2 size={20} className="animate-spin text-[var(--color-brand-primary)]" />
        <span>Loading verified place details...</span>
      </div>
    );
  }

  if (error || !place) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-3xl border border-gray-100 p-8 text-center space-y-4">
        <MapPin size={36} className="mx-auto text-gray-300" />
        <h2 className="text-lg font-black text-gray-900">{error || 'Place not found'}</h2>
        <button
          type="button"
          onClick={() => navigate(backUrl)}
          className="px-4 py-2 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold"
        >
          Return to Map Explorer
        </button>
      </div>
    );
  }

  const gallery =
    place.photos && place.photos.length > 0
      ? place.photos
      : place.photoUrl
      ? [{ url: place.photoUrl, attributions: place.photoAttributions }]
      : [];
  const activePhoto = gallery[activePhotoIdx] || gallery[0] || null;
  const isHotel = place.section === 'hotel' || place.categoryTag === 'hotel';

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header Navigation */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <button
          type="button"
          onClick={() => navigate(backUrl)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-xs font-bold text-gray-800 transition"
        >
          <ArrowLeft size={14} />
          <span>{t('foodDetail.backToExplore')}</span>
        </button>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
          <ShieldCheck size={13} />
          <span>
            {place.source === 'google_places'
              ? 'Verified Google Places Data'
              : 'Verified OpenStreetMap Data'}
          </span>
        </span>
      </div>

      {/* Main Details Card */}
      <div className="bg-white rounded-3xl border border-gray-100 shadow-xs overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Real Photos Gallery */}
          <div className="lg:col-span-6 bg-gray-100 flex flex-col">
            <div className="relative h-64 sm:h-80 lg:h-96 bg-gray-200 flex items-center justify-center overflow-hidden">
              {activePhoto ? (
                <>
                  <img
                    src={activePhoto.url}
                    alt={place.name}
                    className="w-full h-full object-cover"
                  />
                  {activePhoto.attributions?.length > 0 && (
                    <div className="absolute bottom-2 left-2 bg-black/65 text-white text-[10px] px-2 py-1 rounded-lg backdrop-blur-xs">
                      Photo:{' '}
                      {activePhoto.attributions.map((a, i) => (
                        <span key={i}>
                          {i > 0 && ', '}
                          {a.uri ? (
                            <a
                              href={a.uri.startsWith('//') ? `https:${a.uri}` : a.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline"
                            >
                              {a.displayName || 'Contributor'}
                            </a>
                          ) : (
                            a.displayName || 'Contributor'
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-center text-gray-400 p-6 space-y-2">
                  {isHotel ? <Building2 size={40} className="mx-auto" /> : <UtensilsCrossed size={40} className="mx-auto" />}
                  <p className="text-xs font-medium">Photos unavailable from map provider</p>
                </div>
              )}

              <span className="absolute top-4 left-4 px-3 py-1 rounded-xl bg-black/70 text-white text-xs font-bold backdrop-blur-xs inline-flex items-center gap-1.5">
                {isHotel ? <Building2 size={13} /> : <UtensilsCrossed size={13} />}
                <span>{isHotel ? 'Hotel & Accommodation' : place.cuisineOrCategory}</span>
              </span>
            </div>

            {gallery.length > 1 && (
              <div className="flex gap-2 p-3 overflow-x-auto bg-gray-50 border-t border-gray-100">
                {gallery.map((ph, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActivePhotoIdx(idx)}
                    className={`w-16 h-12 rounded-lg overflow-hidden border-2 flex-shrink-0 transition ${
                      idx === activePhotoIdx ? 'border-[var(--color-brand-primary)]' : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={ph.url} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Core Metadata & Links */}
          <div className="lg:col-span-6 p-4 sm:p-8 flex flex-col justify-between space-y-5 min-w-0">
            <div className="space-y-4 min-w-0">
              <div>
                <h1 className="text-xl sm:text-3xl font-black text-gray-900 tracking-normal sm:tracking-tight break-words">
                  {place.name}
                </h1>
                <p className="text-xs font-semibold text-gray-500 mt-1">
                  {place.cuisineOrCategory}
                </p>
              </div>

              {/* Rating, Price & Open Status */}
              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                {place.rating !== null ? (
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200/70 tabular-nums whitespace-nowrap">
                    <Star size={14} className="fill-amber-400 text-amber-500" />
                    <span className="text-sm font-black text-gray-900">{place.rating}</span>
                    {place.reviewsCount !== null && (
                      <span className="text-xs text-gray-500">({place.reviewsCount} reviews)</span>
                    )}
                  </div>
                ) : (
                  <span className="px-3 py-1.5 rounded-xl bg-gray-100 text-xs font-semibold text-gray-500">
                    Rating unavailable
                  </span>
                )}

                <span className="px-3 py-1.5 rounded-xl bg-gray-100 text-xs font-bold text-gray-800 tabular-nums">
                  Price: {place.priceRange || 'Unavailable'}
                </span>

                {place.openNow !== null && (
                  <span
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                      place.openNow
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                    }`}
                  >
                    {place.openNow ? t('common.openNow') : t('common.closedNow')}
                  </span>
                )}
              </div>

              {/* Address & Distance */}
              <div className="space-y-2 text-xs sm:text-sm text-gray-700">
                <div className="flex items-start gap-2.5">
                  <MapPin size={16} className="text-[var(--color-brand-primary)] flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-gray-900">{place.address}</p>
                    {place.distanceKm !== null && (
                      <p className="text-xs text-gray-500 mt-0.5">
                        {place.distanceKm} km from selected destination center
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <Phone size={15} className="text-gray-400 flex-shrink-0" />
                  {place.phone ? (
                    <a href={`tel:${place.phone}`} className="font-semibold text-[var(--color-brand-primary)] hover:underline">
                      {place.phone}
                    </a>
                  ) : (
                    <span className="text-gray-400 text-xs">Phone number unavailable</span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <Globe size={15} className="text-gray-400 flex-shrink-0" />
                  {place.website ? (
                    <a
                      href={place.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--color-brand-primary)] hover:underline inline-flex items-center gap-1 truncate max-w-full sm:max-w-sm min-w-0"
                    >
                      <span className="truncate">Official Website / Booking</span>
                      <ExternalLink size={12} />
                    </a>
                  ) : (
                    <span className="text-gray-400 text-xs">Official website unavailable</span>
                  )}
                </div>
              </div>

              {place.editorialSummary && (
                <div className="bg-stone-50 border border-stone-200/70 rounded-2xl p-3.5">
                  <TranslatableTextBlock
                    text={place.editorialSummary}
                    textClassName="text-xs sm:text-sm text-gray-600 leading-relaxed whitespace-pre-line break-words"
                  />
                </div>
              )}

              {/* Highlights / Amenities */}
              {(place.signatureHighlights?.length > 0 || place.amenities?.length > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {[...new Set([...(place.signatureHighlights || []), ...(place.amenities || [])])].map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200/60 text-xs font-semibold"
                    >
                      <CheckCircle2 size={11} />
                      <span>{item}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="pt-3 border-t border-gray-100 flex flex-wrap gap-2.5">
              <a
                href={place.directionsUri}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-w-[140px] sm:min-w-[160px] py-2.5 px-4 rounded-xl bg-[var(--color-brand-primary)] hover:bg-[#122a24] text-white text-xs font-bold flex items-center justify-center gap-2 transition"
              >
                <Navigation size={14} />
                <span>{t('placeDetail.getDirections')}</span>
              </a>

              {place.googleMapsUri && (
                <a
                  href={place.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <ExternalLink size={14} />
                  <span>{t('placeDetail.openInMaps')}</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Opening Hours + Focused Location Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Opening Hours */}
        <div className="lg:col-span-5 bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 shadow-xs space-y-3">
          <h2 className="text-base font-black text-gray-900 flex items-center gap-2">
            <Clock size={17} className="text-[var(--color-brand-primary)]" />
            <span>{t('placeDetail.openingHours')}</span>
          </h2>
          {place.openingHours && place.openingHours.length > 0 ? (
            <ul className="space-y-1.5 text-xs text-gray-700">
              {place.openingHours.map((line, i) => (
                <li key={i} className="py-1 border-b border-gray-100 last:border-none">
                  {line}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-gray-500">Opening hours unavailable for this venue.</p>
          )}
        </div>

        {/* Focused Google Map */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-gray-100 overflow-hidden shadow-xs">
          <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-black text-gray-900 flex items-center gap-2">
              <MapPin size={17} className="text-[var(--color-brand-primary)] flex-shrink-0" />
              <span>Exact Map Location</span>
            </h2>
            <span className="text-[11px] font-mono text-gray-400 tabular-nums">
              {place.lat.toFixed(5)}, {place.lng.toFixed(5)}
            </span>
          </div>
          <div className="w-full h-72 relative">
            {mapsApiKey ? (
              <APIProvider apiKey={mapsApiKey}>
                <GoogleMap
                  defaultCenter={{ lat: place.lat, lng: place.lng }}
                  defaultZoom={15}
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  gestureHandling="cooperative"
                  style={{ width: '100%', height: '100%' }}
                >
                  <AdvancedMarker position={{ lat: place.lat, lng: place.lng }} title={place.name}>
                    <Pin
                      background={isHotel ? '#0284c7' : '#d97706'}
                      borderColor="#1f2937"
                      glyphColor="#ffffff"
                    />
                  </AdvancedMarker>
                </GoogleMap>
              </APIProvider>
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gray-50 text-xs text-gray-500">
                Loading map view...
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Verified Customer Reviews */}
      <div className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 shadow-xs space-y-4">
        <h2 className="text-base font-black text-gray-900 flex items-center gap-2">
          <Star size={17} className="text-amber-500 fill-amber-400" />
          <span>{t('placeDetail.reviews')}</span>
        </h2>

        {place.reviews && place.reviews.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {place.reviews.map((rev, idx) => (
              <div key={idx} className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-gray-900">{rev.authorName}</span>
                  <div className="flex items-center gap-2 text-xs">
                    {rev.rating !== null && (
                      <span className="inline-flex items-center gap-0.5 font-bold text-amber-600">
                        <Star size={11} className="fill-amber-400" />
                        {rev.rating}
                      </span>
                    )}
                    {rev.relativeTime && (
                      <span className="text-[11px] text-gray-400">{rev.relativeTime}</span>
                    )}
                  </div>
                </div>
                <TranslatableTextBlock
                  text={rev.text}
                  textClassName="text-xs text-gray-600 leading-relaxed whitespace-pre-line break-words"
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-gray-500">
            {t('placeDetail.noReviews')}
          </p>
        )}
      </div>
    </div>
  );
}
