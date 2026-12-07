import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  useMap,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import {
  MapPin,
  Search,
  Navigation,
  Star,
  UtensilsCrossed,
  Building2,
  Compass,
  Coffee,
  ShoppingBag,
  Sparkles,
  Loader2,
  X,
  ExternalLink,
  List,
  Map as MapIcon,
  Globe,
  Flame,
  Info,
  BookOpen,
} from 'lucide-react';
import axios from 'axios';
import {
  discoveryService,
  DestinationDiscoveryPayload,
  DiscoveredPlace,
  FamousLocalFood,
} from '../services/api';
import { useTranslation } from 'react-i18next';
import {
  useLocationContext,
  POPULAR_GLOBAL_DESTINATIONS,
} from '../context/LocationContext';
import { useLanguage } from '../context/LanguageContext';
import FoodCard from '../components/FoodCard';
import LocationSelectorBar from '../components/LocationSelectorBar';

type MarkerCategoryFilter =
  | 'all'
  | 'restaurant'
  | 'street_food'
  | 'cafe'
  | 'food_market'
  | 'hotel'
  | 'tourist_destination';

type DiscoveryPanelTab = 'all' | 'foods' | 'restaurants' | 'hotels' | 'community';

const MARKER_FILTERS: Array<{
  key: MarkerCategoryFilter;
  label: string;
  colorClass: string;
  pinBg: string;
  glyph: string;
}> = [
  { key: 'all', label: 'All Pins', colorClass: 'bg-gray-900 text-white', pinBg: '#111827', glyph: '🌍' },
  { key: 'restaurant', label: 'Restaurants', colorClass: 'bg-amber-600 text-white', pinBg: '#d97706', glyph: '🍽️' },
  { key: 'street_food', label: 'Street Food', colorClass: 'bg-rose-600 text-white', pinBg: '#e11d48', glyph: '🥟' },
  { key: 'cafe', label: 'Cafes', colorClass: 'bg-emerald-600 text-white', pinBg: '#059669', glyph: '☕' },
  { key: 'food_market', label: 'Food Markets', colorClass: 'bg-violet-600 text-white', pinBg: '#7c3aed', glyph: '🏪' },
  { key: 'hotel', label: 'Hotels', colorClass: 'bg-sky-600 text-white', pinBg: '#0284c7', glyph: '🏨' },
  { key: 'tourist_destination', label: 'Destinations', colorClass: 'bg-teal-600 text-white', pinBg: '#0d9488', glyph: '📍' },
];

function getPinAppearance(categoryTag: DiscoveredPlace['categoryTag']) {
  return (
    MARKER_FILTERS.find((f) => f.key === categoryTag) || {
      pinBg: '#d97706',
      glyph: '🍽️',
    }
  );
}

// Smooth camera synchronization inside <GoogleMap>
function MapCameraController({
  lat,
  lng,
  zoom,
}: {
  lat: number;
  lng: number;
  zoom: number;
}) {
  const map = useMap();
  const lastCoordsRef = useRef<string>('');

  useEffect(() => {
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const key = `${lat.toFixed(4)},${lng.toFixed(4)},${zoom}`;
    if (lastCoordsRef.current !== key) {
      lastCoordsRef.current = key;
      map.panTo({ lat, lng });
      if (typeof zoom === 'number') {
        map.setZoom(zoom);
      }
    }
  }, [map, lat, lng, zoom]);

  return null;
}

// Individual AdvancedMarker + anchored InfoWindow using useAdvancedMarkerRef
function PlaceAdvancedMarker({
  place,
  isSelected,
  onSelect,
  onClose,
  originLat,
  originLng,
  city,
  country,
}: {
  place: DiscoveredPlace;
  isSelected: boolean;
  onSelect: (p: DiscoveredPlace) => void;
  onClose: () => void;
  originLat: number;
  originLng: number;
  city: string;
  country: string;
}) {
  const { t } = useTranslation();
  const [markerRef, marker] = useAdvancedMarkerRef();
  const appearance = getPinAppearance(place.categoryTag);

  const detailUrl = `/places/${encodeURIComponent(place.placeId)}?${new URLSearchParams({
    originLat: String(originLat),
    originLng: String(originLng),
    backCity: city,
    backCountry: country,
  }).toString()}`;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: place.lat, lng: place.lng }}
        onClick={() => onSelect(place)}
        title={place.name}
        zIndex={isSelected ? 50 : 10}
      >
        <div
          className={`flex items-center gap-1 px-2 py-1 rounded-full shadow-md border-2 transition-transform cursor-pointer ${
            isSelected
              ? 'scale-125 border-white ring-2 ring-black/30'
              : 'border-white hover:scale-110'
          }`}
          style={{ backgroundColor: appearance.pinBg }}
        >
          <span className="text-xs leading-none">{appearance.glyph}</span>
          {place.rating !== null && (
            <span className="text-[10px] font-black text-white leading-none">{place.rating}</span>
          )}
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={270} onCloseClick={onClose}>
          <div className="w-60 space-y-2 p-0.5 text-gray-900">
            {place.photoUrl && (
              <div className="relative h-28 rounded-xl overflow-hidden bg-gray-100">
                <img
                  src={place.photoUrl}
                  alt={place.name}
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-1.5 start-1.5 text-[10px] font-bold px-2 py-0.5 rounded-md bg-black/70 text-white">
                  {place.section === 'hotel' ? 'Hotel' : place.cuisineOrCategory}
                </span>
              </div>
            )}

            <div>
              <h4 className="font-extrabold text-sm leading-tight text-gray-900">
                {place.name}
              </h4>
              <div className="flex items-center gap-2 text-[11px] text-gray-600 mt-1">
                {place.rating !== null ? (
                  <span className="inline-flex items-center gap-0.5 font-bold text-amber-600">
                    ★ {place.rating}
                    {place.reviewsCount !== null && (
                      <span className="text-gray-400 font-normal">({place.reviewsCount})</span>
                    )}
                  </span>
                ) : (
                  <span className="text-gray-400">No rating</span>
                )}
                {place.priceRange && (
                  <>
                    <span>•</span>
                    <span className="font-bold">{place.priceRange}</span>
                  </>
                )}
                {place.distanceKm !== null && (
                  <>
                    <span>•</span>
                    <span>{place.distanceKm} km</span>
                  </>
                )}
              </div>
              <p className="text-[11px] text-gray-500 mt-1 line-clamp-2">{place.address}</p>
            </div>

            <div className="flex items-center gap-1.5 pt-1">
              <Link
                to={detailUrl}
                className="flex-1 py-1.5 px-2.5 rounded-lg bg-[var(--color-brand-primary)] hover:bg-[#122a24] text-white text-[11px] font-bold text-center transition"
              >
                {t('explore.viewPlaceDetails')}
              </Link>
              <a
                href={place.directionsUri}
                target="_blank"
                rel="noopener noreferrer"
                className="py-1.5 px-2.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-[11px] font-bold inline-flex items-center gap-1 transition"
              >
                <Navigation size={11} />
                <span>{t('common.directions')}</span>
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function PlaceCard({
  place,
  originLat,
  originLng,
  city,
  country,
  onFocusOnMap,
}: {
  place: DiscoveredPlace;
  originLat: number;
  originLng: number;
  city: string;
  country: string;
  onFocusOnMap: (place: DiscoveredPlace) => void;
}) {
  const detailUrl = `/places/${encodeURIComponent(place.placeId)}?${new URLSearchParams({
    originLat: String(originLat),
    originLng: String(originLng),
    backCity: city,
    backCountry: country,
  }).toString()}`;

  const isHotel = place.section === 'hotel';

  return (
    <div className="rounded-2xl border border-gray-200/80 bg-white overflow-hidden hover:shadow-md transition flex flex-col">
      <div className="flex gap-3 p-3">
        <div className="w-24 h-24 rounded-xl bg-gray-100 overflow-hidden flex-shrink-0 flex items-center justify-center relative">
          {place.photoUrl ? (
            <img src={place.photoUrl} alt={place.name} className="w-full h-full object-cover" />
          ) : isHotel ? (
            <Building2 size={24} className="text-sky-400" />
          ) : (
            <UtensilsCrossed size={24} className="text-amber-400" />
          )}
          {place.openNow !== null && (
            <span
              className={`absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[9px] font-bold ${
                place.openNow ? 'bg-emerald-600 text-white' : 'bg-gray-800/80 text-white'
              }`}
            >
              {place.openNow ? 'Open' : 'Closed'}
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-1.5">
              <h4 className="font-extrabold text-sm text-gray-900 line-clamp-1">{place.name}</h4>
              {place.rating !== null ? (
                <span className="inline-flex items-center gap-0.5 text-xs font-bold text-amber-600 flex-shrink-0 tabular-nums whitespace-nowrap">
                  <Star size={12} className="fill-amber-400" />
                  <span>{place.rating}</span>
                  {place.reviewsCount !== null && (
                    <span className="text-[10px] text-gray-400 font-normal">({place.reviewsCount})</span>
                  )}
                </span>
              ) : (
                <span className="text-[10px] text-gray-400 flex-shrink-0">Unavailable</span>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                  isHotel
                    ? 'bg-sky-50 text-sky-800 border border-sky-200/70'
                    : 'bg-amber-50 text-amber-800 border border-amber-200/70'
                }`}
              >
                {place.cuisineOrCategory}
              </span>
              {place.priceRange && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 tabular-nums">
                  {place.priceRange}
                </span>
              )}
              {place.distanceKm !== null && (
                <span className="text-[10px] font-semibold text-gray-500 tabular-nums whitespace-nowrap">{place.distanceKm} km</span>
              )}
            </div>

            <p className="text-[11px] text-gray-500 line-clamp-2 mt-1">{place.address}</p>
          </div>

          {place.photoAttributions?.length > 0 && (
            <p className="text-[9px] text-gray-400 truncate mt-1">
              Photo: {place.photoAttributions[0].displayName || 'Contributor'}
            </p>
          )}
        </div>
      </div>

      <div className="px-3 py-2 bg-gray-50/80 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onFocusOnMap(place)}
          className="px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 hover:bg-gray-100 text-[11px] font-bold text-gray-700 flex items-center gap-1 transition"
        >
          <MapPin size={12} />
          <span>Pin</span>
        </button>

        <div className="flex items-center gap-1.5">
          <a
            href={place.directionsUri}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 hover:bg-gray-100 text-[11px] font-bold text-gray-700 inline-flex items-center gap-1 transition"
          >
            <Navigation size={11} />
            <span>Directions</span>
          </a>
          <Link
            to={detailUrl}
            className="px-3 py-1.5 rounded-lg bg-[var(--color-brand-primary)] hover:bg-[#122a24] text-white text-[11px] font-bold transition"
          >
            Details
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function ExplorePage() {
  const { t } = useTranslation();
  const { formatNumber } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    discoveryLocation,
    hasUserLocation,
    setDiscoveryLocation,
    requestGpsLocation,
    gpsLoading,
    gpsError,
    gpsErrorKey,
  } = useLocationContext();

  const [mapsApiKey, setMapsApiKey] = useState('');
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [showManualSelector, setShowManualSelector] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [discovery, setDiscovery] = useState<DestinationDiscoveryPayload | null>(null);
  const [loadingDiscovery, setLoadingDiscovery] = useState(true);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);

  const [markerFilter, setMarkerFilter] = useState<MarkerCategoryFilter>('all');
  const [panelTab, setPanelTab] = useState<DiscoveryPanelTab>('all');
  const [mobileView, setMobileView] = useState<'split' | 'map' | 'list'>('split');
  const [selectedPlace, setSelectedPlace] = useState<DiscoveredPlace | null>(null);
  const [mapZoom, setMapZoom] = useState<number>(13);

  const abortRef = useRef<AbortController | null>(null);
  const autocompleteDebounceRef = useRef<number | null>(null);

  // Load Maps API key config
  useEffect(() => {
    axios
      .get('/api/config/maps')
      .then((res) => setMapsApiKey(res.data?.apiKey || ''))
      .catch(() => {})
      .finally(() => setLoadingConfig(false));
  }, []);

  const fetchDiscovery = useCallback(
    async (
      target: { lat?: number; lng?: number; q?: string },
      syncUrl = true,
      persistAsUserLocation = true
    ) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setLoadingDiscovery(true);
      setDiscoveryError(null);
      setSelectedPlace(null);

      try {
        const res = await discoveryService.exploreLocation(
          {
            lat: target.lat,
            lng: target.lng,
            q: target.q,
            radius: 6500,
          },
          controller.signal
        );

        const data = res.data;
        setDiscovery(data);
        if (data?.location) {
          if (persistAsUserLocation) {
            setDiscoveryLocation(data.location, true, true);
          }
          setMapZoom(data.location.city ? 13 : 6);
          if (syncUrl) {
            setSearchParams(
              {
                lat: String(data.location.lat.toFixed(5)),
                lng: String(data.location.lng.toFixed(5)),
                name: data.location.name,
              },
              { replace: true }
            );
          }
        }
      } catch (err: any) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        setDiscoveryError(
          err?.response?.data?.error ||
            'Could not retrieve discovery data for that location. Try another nearby city.'
        );
      } finally {
        if (abortRef.current === controller) {
          setLoadingDiscovery(false);
        }
      }
    },
    [setDiscoveryLocation, setSearchParams]
  );

  // Initial load from URL params (?lat=&lng= or ?q=) OR active discoveryLocation (without silently saving fallback)
  useEffect(() => {
    const qParam = searchParams.get('q');
    const latParam = searchParams.get('lat');
    const lngParam = searchParams.get('lng');

    if (latParam && lngParam && Number.isFinite(Number(latParam)) && Number.isFinite(Number(lngParam))) {
      fetchDiscovery({ lat: Number(latParam), lng: Number(lngParam) }, false, false);
    } else if (qParam && qParam.trim()) {
      setSearchInput(qParam);
      fetchDiscovery({ q: qParam.trim() }, true, true);
    } else {
      fetchDiscovery({ lat: discoveryLocation.lat, lng: discoveryLocation.lng }, hasUserLocation, false);
    }
    // Run only on mount / initial route entry
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Autocomplete input handler
  useEffect(() => {
    const q = searchInput.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }

    if (autocompleteDebounceRef.current) window.clearTimeout(autocompleteDebounceRef.current);
    const controller = new AbortController();

    autocompleteDebounceRef.current = window.setTimeout(async () => {
      try {
        const res = await discoveryService.autocomplete(
          q,
          discovery?.location.lat ?? discoveryLocation.lat,
          discovery?.location.lng ?? discoveryLocation.lng,
          controller.signal
        );
        setSuggestions(res.data?.suggestions || []);
      } catch {
        // ignore
      }
    }, 260);

    return () => {
      if (autocompleteDebounceRef.current) window.clearTimeout(autocompleteDebounceRef.current);
      controller.abort();
    };
  }, [searchInput, discovery?.location.lat, discovery?.location.lng, discoveryLocation.lat, discoveryLocation.lng]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchInput.trim()) return;
    setShowSuggestions(false);
    fetchDiscovery({ q: searchInput.trim() }, true);
  };

  const handleSuggestionClick = (item: any) => {
    setShowSuggestions(false);
    setSearchInput(item.primaryText || item.label);
    if (typeof item.lat === 'number' && typeof item.lng === 'number') {
      fetchDiscovery({ lat: item.lat, lng: item.lng }, true);
    } else {
      fetchDiscovery({ q: item.label || item.primaryText }, true);
    }
  };

  const handleMapClick = (evt: any) => {
    const latLng = evt?.detail?.latLng;
    if (!latLng || typeof latLng.lat !== 'number' || typeof latLng.lng !== 'number') return;
    fetchDiscovery({ lat: latLng.lat, lng: latLng.lng }, true);
  };

  const handleUseMyLocation = async () => {
    const loc = await requestGpsLocation();
    if (loc) {
      fetchDiscovery({ lat: loc.lat, lng: loc.lng }, true, false);
    } else {
      setShowManualSelector(true);
    }
  };

  const activeLocation = discovery?.location || discoveryLocation;

  // Combine all map markers cleanly while keeping panel sections strictly separated
  const allMapMarkers = useMemo(() => {
    if (!discovery) return [];
    const combined = [
      ...(discovery.restaurants || []),
      ...(discovery.hotels || []),
      ...(discovery.foodDestinations || []),
    ];
    if (markerFilter === 'all') return combined;
    return combined.filter((p) => p.categoryTag === markerFilter);
  }, [discovery, markerFilter]);

  const markerCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: 0,
      restaurant: 0,
      street_food: 0,
      cafe: 0,
      food_market: 0,
      hotel: 0,
      tourist_destination: 0,
    };
    if (!discovery) return counts;
    const combined = [
      ...(discovery.restaurants || []),
      ...(discovery.hotels || []),
      ...(discovery.foodDestinations || []),
    ];
    counts.all = combined.length;
    for (const p of combined) {
      counts[p.categoryTag] = (counts[p.categoryTag] || 0) + 1;
    }
    return counts;
  }, [discovery]);

  const handleFocusPlace = (place: DiscoveredPlace) => {
    setSelectedPlace(place);
    setMapZoom(15);
    if (mobileView === 'list') {
      setMobileView('split');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top World Map Search & Destination Controls */}
      <div className="bg-white rounded-3xl border border-gray-200/80 p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--color-brand-primary)] text-amber-300 flex items-center justify-center shadow-xs flex-shrink-0">
              <Globe size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black text-gray-900 tracking-normal sm:tracking-tight flex items-center gap-2 flex-wrap">
                <span>{t('explore.title')}</span>
                <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900">
                  Global
                </span>
              </h1>
              <p className="text-xs text-gray-500 leading-snug">
                {t('explore.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={gpsLoading}
              className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 transition"
            >
              {gpsLoading ? <Loader2 size={14} className="animate-spin" /> : <Navigation size={14} />}
              <span>{gpsLoading ? t('location.detectingGps') : t('location.useMyCurrentLocation', 'Use My Current Location')}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowManualSelector((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <Globe size={14} />
              <span>{t('location.changeLocation', 'Change Location')}</span>
            </button>

            {/* Mobile Layout Switcher */}
            <div className="flex lg:hidden bg-gray-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setMobileView('split')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                  mobileView === 'split' ? 'bg-white shadow-xs text-gray-900' : 'text-gray-500'
                }`}
              >
                Split
              </button>
              <button
                type="button"
                onClick={() => setMobileView('map')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                  mobileView === 'map' ? 'bg-white shadow-xs text-gray-900' : 'text-gray-500'
                }`}
              >
                <MapIcon size={12} /> Map
              </button>
              <button
                type="button"
                onClick={() => setMobileView('list')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                  mobileView === 'list' ? 'bg-white shadow-xs text-gray-900' : 'text-gray-500'
                }`}
              >
                <List size={12} /> Guide
              </button>
            </div>
          </div>
        </div>

        {/* Search Input + Autocomplete */}
        <div className="relative">
          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <Search size={16} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
                placeholder={t('location.searchCityPlaceholder')}
                className="w-full ps-10 pe-9 py-2.5 rounded-2xl text-xs sm:text-sm bg-gray-50 border border-gray-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSuggestions([]);
                  }}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={!searchInput.trim() || loadingDiscovery}
              className="px-4 sm:px-5 py-2.5 rounded-2xl bg-[var(--color-brand-primary)] hover:bg-[#122a24] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition"
            >
              {loadingDiscovery ? <Loader2 size={14} className="animate-spin" /> : <Compass size={14} />}
              <span>{t('common.explore')}</span>
            </button>
          </form>

          {showSuggestions && suggestions.length > 0 && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setShowSuggestions(false)} />
              <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-2xl shadow-xl border border-gray-200 divide-y divide-gray-100 z-30 overflow-hidden">
                {suggestions.map((item, i) => (
                  <button
                    key={`${item.label}-${i}`}
                    type="button"
                    onClick={() => handleSuggestionClick(item)}
                    className="w-full text-left px-4 py-2.5 hover:bg-amber-50/50 transition flex items-center gap-2.5 text-xs"
                  >
                    <MapPin size={14} className="text-[var(--color-brand-primary)] flex-shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-gray-900 truncate">{item.primaryText}</div>
                      {item.secondaryText && (
                        <div className="text-[11px] text-gray-500 truncate">{item.secondaryText}</div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Quick Global City Shortcuts */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {POPULAR_GLOBAL_DESTINATIONS.map((dest) => {
            const active =
              dest.city.toLowerCase() === activeLocation.city.toLowerCase() &&
              dest.country.toLowerCase() === activeLocation.country.toLowerCase();
            return (
              <button
                key={dest.name}
                type="button"
                onClick={() => fetchDiscovery({ lat: dest.lat, lng: dest.lng }, true)}
                className={`px-2.5 py-1 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 border transition ${
                  active
                    ? 'bg-[var(--color-brand-primary)] text-white border-[var(--color-brand-primary)] shadow-xs'
                    : 'bg-gray-50 hover:bg-amber-50 text-gray-700 border-gray-200/80'
                }`}
              >
                <span>{dest.flag}</span>
                <span>{dest.city}</span>
              </button>
            );
          })}
        </div>

        {/* Category Pin Filters */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-gray-100">
          {MARKER_FILTERS.map((f) => {
            const active = markerFilter === f.key;
            const count = markerCounts[f.key] || 0;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setMarkerFilter(f.key)}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold whitespace-nowrap flex items-center gap-1.5 transition border ${
                  active
                    ? `${f.colorClass} border-transparent shadow-xs`
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <span>{f.glyph}</span>
                <span>{f.label}</span>
                <span className={`text-[10px] ${active ? 'opacity-80' : 'text-gray-400'}`}>
                  ({count})
                </span>
              </button>
            );
          })}
        </div>

        {(showManualSelector || gpsError || gpsErrorKey) && (
          <div className="pt-2">
            <LocationSelectorBar
              compact
              forceOpen
              showExploreLink={false}
              onLocationChanged={(loc) => {
                fetchDiscovery({ lat: loc.lat, lng: loc.lng }, true, false);
              }}
            />
          </div>
        )}
      </div>

      {/* Main Split Workspace: Interactive World Map + Discovery Side Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Interactive Map Viewport */}
        {mobileView !== 'list' && (
          <div
            className={`lg:col-span-7 bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden relative ${
              mobileView === 'map'
                ? 'h-[60dvh] min-h-[380px]'
                : 'h-[45dvh] min-h-[320px] lg:h-[calc(100dvh-13rem)] lg:min-h-[580px]'
            }`}
          >
            {loadingConfig ? (
              <div className="w-full h-full flex items-center justify-center bg-gray-50 text-xs text-gray-500 gap-2">
                <Loader2 size={16} className="animate-spin" />
                <span>Initializing interactive world map...</span>
              </div>
            ) : mapsApiKey ? (
              <APIProvider apiKey={mapsApiKey} libraries={['marker']}>
                <GoogleMap
                  defaultCenter={{ lat: activeLocation.lat, lng: activeLocation.lng }}
                  defaultZoom={13}
                  minZoom={2}
                  maxZoom={19}
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  gestureHandling="greedy"
                  onClick={handleMapClick}
                  style={{ width: '100%', height: '100%' }}
                >
                  <MapCameraController
                    lat={selectedPlace ? selectedPlace.lat : activeLocation.lat}
                    lng={selectedPlace ? selectedPlace.lng : activeLocation.lng}
                    zoom={mapZoom}
                  />

                  {/* Center Pin of Active Selected Destination */}
                  <AdvancedMarker
                    position={{ lat: activeLocation.lat, lng: activeLocation.lng }}
                    title={`Selected: ${activeLocation.name}`}
                    zIndex={5}
                  >
                    <div className="px-2.5 py-1 rounded-full bg-gray-900 text-white text-[11px] font-black shadow-lg border-2 border-amber-400 flex items-center gap-1">
                      <span>{activeLocation.flag}</span>
                      <span className="max-w-[120px] truncate">{activeLocation.city || activeLocation.name}</span>
                    </div>
                  </AdvancedMarker>

                  {/* Real Restaurants, Hotels, Cafes, Markets, Attractions */}
                  {allMapMarkers.map((place) => (
                    <PlaceAdvancedMarker
                      key={place.placeId}
                      place={place}
                      isSelected={selectedPlace?.placeId === place.placeId}
                      onSelect={(p) => setSelectedPlace(p)}
                      onClose={() => setSelectedPlace(null)}
                      originLat={activeLocation.lat}
                      originLng={activeLocation.lng}
                      city={activeLocation.city}
                      country={activeLocation.country}
                    />
                  ))}
                </GoogleMap>
              </APIProvider>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gray-50 space-y-2">
                <MapPin size={32} className="text-gray-400" />
                <p className="text-sm font-bold text-gray-800">Google Maps API key is unavailable</p>
                <p className="text-xs text-gray-500 max-w-md">
                  You can still search any global destination above to browse authentic local foods, verified restaurants, and hotels in the discovery panel.
                </p>
              </div>
            )}

            {/* Top Floating Map Status Pill */}
            <div className="absolute top-3 left-3 z-10 bg-white/95 backdrop-blur-md px-3 py-1.5 rounded-xl shadow-md border border-gray-200 flex items-center gap-2 text-xs font-bold text-gray-800 max-w-[calc(100%-1.5rem)] min-w-0">
              {loadingDiscovery ? (
                <>
                  <Loader2 size={13} className="animate-spin text-[var(--color-brand-primary)]" />
                  <span>Loading {activeLocation.name}...</span>
                </>
              ) : (
                <>
                  <span>{activeLocation.flag}</span>
                  <span className="truncate">{activeLocation.name}</span>
                  <span className="text-gray-400 font-normal">• Tap anywhere on map</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Right / Bottom Destination Discovery Panel */}
        {mobileView !== 'map' && (
          <div className="lg:col-span-5 bg-white rounded-3xl border border-gray-200 shadow-xs overflow-hidden flex flex-col lg:h-[calc(100dvh-13rem)] lg:min-h-[580px]">
            {/* Panel Destination Banner */}
            <div className="border-b border-gray-100 bg-gradient-to-br from-stone-50 to-amber-50/40 p-4 space-y-3 flex-shrink-0">
              <div className="flex items-start gap-3">
                {discovery?.overview?.imageUrl ? (
                  <img
                    src={discovery.overview.imageUrl}
                    alt={activeLocation.name}
                    className="w-16 h-16 rounded-2xl object-cover flex-shrink-0 border border-white shadow-xs"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-amber-100 flex items-center justify-center text-3xl flex-shrink-0">
                    {activeLocation.flag}
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[var(--color-brand-primary)] text-white">
                      {activeLocation.country}
                    </span>
                    {activeLocation.region && (
                      <span className="text-[11px] font-semibold text-gray-500 truncate">
                        {activeLocation.region}
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg font-black text-gray-900 truncate mt-0.5">
                    {activeLocation.flag} {activeLocation.name}
                  </h2>
                  <p className="text-xs text-gray-600 line-clamp-2 mt-0.5">
                    {discovery?.overview?.summary || activeLocation.formattedAddress}
                  </p>
                </div>
              </div>

              {/* Section Filter Tabs inside Discovery Panel */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {[
                  { key: 'all', label: t('common.viewAll') },
                  { key: 'foods', label: `${t('explore.famousFoods')} (${formatNumber(discovery?.famousFoods?.length || 0)})` },
                  { key: 'restaurants', label: `${t('explore.restaurantsCafes')} (${formatNumber(discovery?.restaurants?.length || 0)})` },
                  { key: 'hotels', label: `${t('explore.hotelsStays')} (${formatNumber(discovery?.hotels?.length || 0)})` },
                  { key: 'community', label: `${t('common.posts')} (${formatNumber(discovery?.communityPosts?.length || 0)})` },
                ].map((tabItem) => (
                  <button
                    key={tabItem.key}
                    type="button"
                    onClick={() => setPanelTab(tabItem.key as DiscoveryPanelTab)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition ${
                      panelTab === tabItem.key
                        ? 'bg-[var(--color-brand-primary)] text-white shadow-xs'
                        : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {tabItem.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Panel Content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-6">
              {loadingDiscovery ? (
                <div className="py-12 text-center space-y-3">
                  <Loader2 size={28} className="animate-spin text-[var(--color-brand-primary)] mx-auto" />
                  <p className="text-xs font-bold text-gray-700">
                    {t('common.loading')} ({activeLocation.name})
                  </p>
                </div>
              ) : discoveryError ? (
                <div className="rounded-2xl bg-rose-50 border border-rose-200 p-5 text-center space-y-2">
                  <p className="text-xs font-bold text-rose-800">{discoveryError}</p>
                  <button
                    type="button"
                    onClick={() => fetchDiscovery({ lat: activeLocation.lat, lng: activeLocation.lng }, true)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold"
                  >
                    {t('common.retry')}
                  </button>
                </div>
              ) : discovery ? (
                <>
                  {/* SECTION A: FAMOUS LOCAL FOODS */}
                  {(panelTab === 'all' || panelTab === 'foods') && (
                    <section className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-black text-gray-900 flex items-center gap-1.5 min-w-0">
                          <Flame size={16} className="text-amber-600 flex-shrink-0" />
                          <span className="break-words">{t('explore.famousFoods')} — {activeLocation.city || activeLocation.country}</span>
                        </h3>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 flex items-center gap-1 flex-shrink-0">
                          <Sparkles size={10} /> {t('explore.readWikipedia')}
                        </span>
                      </div>

                      {discovery.famousFoods.length === 0 ? (
                        <p className="text-xs text-gray-500 bg-gray-50 p-4 rounded-2xl">
                          {t('explore.noFoodsFound')}
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {discovery.famousFoods.map((food: FamousLocalFood) => {
                            const foodUrl = `/discover/food?${new URLSearchParams({
                              name: food.englishName,
                              country: activeLocation.country,
                              city: activeLocation.city,
                              lat: String(activeLocation.lat),
                              lng: String(activeLocation.lng),
                            }).toString()}`;

                            return (
                              <div
                                key={food.slug}
                                className="rounded-2xl border border-gray-200/80 bg-stone-50/50 overflow-hidden flex flex-col sm:flex-row hover:shadow-sm transition"
                              >
                                <div className="sm:w-28 h-32 sm:h-auto bg-gray-100 flex-shrink-0 relative flex items-center justify-center">
                                  {food.imageUrl ? (
                                    <img
                                      src={food.imageUrl}
                                      alt={food.englishName}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <UtensilsCrossed size={24} className="text-gray-300" />
                                  )}
                                </div>

                                <div className="p-3.5 flex-1 min-w-0 space-y-2">
                                  <div className="flex items-start justify-between gap-2">
                                    <div>
                                      <h4 className="font-extrabold text-sm text-gray-900">
                                        {food.englishName}
                                      </h4>
                                      {food.localName && food.localName !== food.englishName && (
                                        <p className="text-[11px] font-semibold text-amber-800">
                                          {food.localName} {food.nativeScript ? `• ${food.nativeScript}` : ''}
                                        </p>
                                      )}
                                    </div>
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 flex-shrink-0">
                                      {food.dishType}
                                    </span>
                                  </div>

                                  <p className="text-xs text-gray-600 line-clamp-2">
                                    {food.shortDescription}
                                  </p>

                                  {food.suggestedPlaces?.length > 0 && (
                                    <div className="text-[11px] text-gray-500">
                                      <span className="font-bold text-gray-700">Try near here: </span>
                                      {food.suggestedPlaces.slice(0, 2).map((sp, i) => (
                                        <span key={sp.placeId}>
                                          {i > 0 && ', '}
                                          <Link
                                            to={`/places/${encodeURIComponent(sp.placeId)}?originLat=${activeLocation.lat}&originLng=${activeLocation.lng}&backCity=${encodeURIComponent(activeLocation.city)}&backCountry=${encodeURIComponent(activeLocation.country)}`}
                                            className="text-[var(--color-brand-primary)] font-semibold hover:underline"
                                          >
                                            {sp.name}
                                          </Link>
                                        </span>
                                      ))}
                                    </div>
                                  )}

                                  <div className="flex items-center justify-between pt-1">
                                    <span className="text-[10px] text-gray-400">
                                      {food.originRegion}
                                    </span>
                                    <Link
                                      to={foodUrl}
                                      className="px-3 py-1 rounded-lg bg-[var(--color-brand-primary)] hover:bg-[#122a24] text-white text-[11px] font-bold transition"
                                    >
                                      Dish Details →
                                    </Link>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  )}

                  {/* SECTION B: TOP RESTAURANTS IN THIS LOCATION */}
                  {(panelTab === 'all' || panelTab === 'restaurants') && (
                    <section className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-black text-gray-900 flex items-center gap-1.5">
                          <UtensilsCrossed size={16} className="text-amber-600 flex-shrink-0" />
                          <span>Top Restaurants & Dining</span>
                        </h3>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 flex-shrink-0">
                          {discovery.placesProvider === 'google_places'
                            ? 'Verified Google Places'
                            : 'OpenStreetMap Verified'}
                        </span>
                      </div>

                      {discovery.restaurants.length === 0 ? (
                        <p className="text-xs text-gray-500 bg-gray-50 p-4 rounded-2xl">
                          No restaurants returned within 6.5 km of this exact point. Try clicking a town or city center on the map.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {discovery.restaurants.map((place) => (
                            <PlaceCard
                              key={place.placeId}
                              place={place}
                              originLat={activeLocation.lat}
                              originLng={activeLocation.lng}
                              city={activeLocation.city}
                              country={activeLocation.country}
                              onFocusOnMap={handleFocusPlace}
                            />
                          ))}
                        </div>
                      )}
                    </section>
                  )}

                  {/* SECTION C: HOTELS & ACCOMMODATION (STRICTLY SEPARATE FROM RESTAURANTS) */}
                  {(panelTab === 'all' || panelTab === 'hotels') && (
                    <section className="space-y-3 pt-2 border-t border-gray-200">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-black text-gray-900 flex items-center gap-1.5">
                          <Building2 size={16} className="text-sky-600 flex-shrink-0" />
                          <span>Hotels & Accommodation</span>
                        </h3>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 border border-sky-200/60 flex-shrink-0">
                          Stays Nearby
                        </span>
                      </div>

                      {discovery.hotels.length === 0 ? (
                        <p className="text-xs text-gray-500 bg-gray-50 p-4 rounded-2xl">
                          No hotels found immediately around this point. Try zooming out or searching a city name.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {discovery.hotels.map((hotel) => (
                            <PlaceCard
                              key={hotel.placeId}
                              place={hotel}
                              originLat={activeLocation.lat}
                              originLng={activeLocation.lng}
                              city={activeLocation.city}
                              country={activeLocation.country}
                              onFocusOnMap={handleFocusPlace}
                            />
                          ))}
                        </div>
                      )}
                    </section>
                  )}

                  {/* SECTION D: COMMUNITY POSTS NEARBY */}
                  {(panelTab === 'all' || panelTab === 'community') &&
                    discovery.communityPosts.length > 0 && (
                      <section className="space-y-3 pt-2 border-t border-gray-200">
                        <h3 className="text-sm font-black text-gray-900 flex items-center gap-1.5">
                          <BookOpen size={16} className="text-[var(--color-brand-primary)]" />
                          <span>{t('explore.communityDishes', { location: activeLocation.city || activeLocation.country })}</span>
                        </h3>
                        <div className="space-y-4">
                          {discovery.communityPosts.slice(0, 4).map((post) => (
                            <FoodCard key={post.id} post={post} />
                          ))}
                        </div>
                      </section>
                    )}
                </>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
