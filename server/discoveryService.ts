import { GoogleGenAI } from '@google/genai';
import { db, PostItem } from './store.ts';
import { pgSync } from './pgPersistence.ts';
import { findAtlasDishesForLocation, findAtlasDishByName } from './culinaryAtlas.ts';

export interface GeoLocationInfo {
  name: string;
  city: string;
  region: string;
  country: string;
  countryCode: string;
  flag: string;
  lat: number;
  lng: number;
  formattedAddress: string;
  source: 'google_geocoding' | 'openstreetmap_nominatim' | 'fallback';
}

export interface PlacePhotoAttribution {
  displayName?: string;
  uri?: string;
}

export interface DiscoveredPlace {
  placeId: string;
  source: 'google_places' | 'openstreetmap';
  section: 'restaurant' | 'hotel' | 'destination';
  categoryTag: 'restaurant' | 'street_food' | 'cafe' | 'food_market' | 'hotel' | 'tourist_destination';
  name: string;
  primaryType: string;
  cuisineOrCategory: string;
  address: string;
  lat: number;
  lng: number;
  distanceKm: number | null;
  rating: number | null;
  reviewsCount: number | null;
  priceRange: string | null;
  priceLevel: string | null;
  openNow: boolean | null;
  openingHours: string[] | null;
  phone: string | null;
  website: string | null;
  googleMapsUri: string | null;
  directionsUri: string;
  photoUrl: string | null;
  photoAttributions: PlacePhotoAttribution[];
  signatureHighlights: string[];
  editorialSummary: string | null;
}

export interface FamousLocalFood {
  slug: string;
  englishName: string;
  localName: string;
  nativeScript?: string;
  dishType: string;
  originCountry: string;
  originRegion: string;
  countryCode: string;
  flag: string;
  shortDescription: string;
  culturalBackground: string;
  keyIngredients: string[];
  howItsEaten?: string;
  imageUrl: string | null;
  imageSource: 'wikimedia_commons' | 'wikipedia' | 'unavailable';
  descriptionSource: 'ai_cultural_guide' | 'wikipedia_summary' | 'culinary_archive';
  diningSearchTerm: string;
  suggestedPlaces: Array<{
    placeId: string;
    name: string;
    rating: number | null;
    address: string;
    distanceKm: number | null;
  }>;
}

export interface DestinationOverview {
  title: string;
  summary: string;
  imageUrl: string | null;
  wikipediaUrl: string | null;
  source: 'wikipedia' | 'ai_overview' | 'basic';
}

export interface PlaceDetailFull extends DiscoveredPlace {
  photos: Array<{ url: string; attributions: PlacePhotoAttribution[] }>;
  reviews: Array<{
    authorName: string;
    authorPhotoUri?: string;
    rating: number | null;
    relativeTime: string;
    text: string;
  }>;
  amenities: string[];
  googleMapsLinks?: {
    placeUri?: string;
    directionsUri?: string;
    reviewsUri?: string;
    photosUri?: string;
  };
}

const GMP_SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
const OSM_USER_AGENT = 'SAVORU-GlobalFoodDiscovery/1.0 (https://savoru.app)';

// Short-lived in-memory cache ONLY for fast UI responsiveness (<= 4 min).
// Note: We do NOT persist Google Places photo resource names in PostgreSQL per Google Maps ToS 3.2.3(b).
const ephemeralMemoryCache = new Map<string, { expiresAt: number; value: any }>();

function getEphemeral<T>(key: string): T | null {
  const hit = ephemeralMemoryCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    ephemeralMemoryCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setEphemeral(key: string, value: any, ttlMs = 4 * 60 * 1000) {
  if (ephemeralMemoryCache.size > 250) {
    const firstKey = ephemeralMemoryCache.keys().next().value;
    if (firstKey) ephemeralMemoryCache.delete(firstKey);
  }
  ephemeralMemoryCache.set(key, { expiresAt: Date.now() + ttlMs, value });
}

function getMapsApiKey(): string {
  return (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
}

let geminiCooldownUntil = 0;

export function isGeminiQuotaError(err: any): boolean {
  const msg = `${err?.message || ''} ${JSON.stringify(err || {})}`.toLowerCase();
  return (
    err?.status === 402 ||
    err?.status === 429 ||
    err?.code === 402 ||
    msg.includes('402') ||
    msg.includes('resource_exhausted') ||
    msg.includes('prepayment credits') ||
    msg.includes('quota')
  );
}

export function markGeminiCooldown(minutes = 15): void {
  geminiCooldownUntil = Date.now() + minutes * 60 * 1000;
}

export function isGeminiAvailable(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key) && Date.now() >= geminiCooldownUntil;
}

function getAiClient(): GoogleGenAI | null {
  if (!isGeminiAvailable()) return null;
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function countryCodeToFlag(code?: string): string {
  if (!code || !/^[a-zA-Z]{2}$/.test(code.trim())) return '🌍';
  const upper = code.trim().toUpperCase();
  const codePoints = [...upper].map((ch) => 127397 + ch.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

function formatGooglePriceLevel(level?: string): string | null {
  switch (level) {
    case 'PRICE_LEVEL_FREE':
      return 'Free';
    case 'PRICE_LEVEL_INEXPENSIVE':
      return '$';
    case 'PRICE_LEVEL_MODERATE':
      return '$$';
    case 'PRICE_LEVEL_EXPENSIVE':
      return '$$$';
    case 'PRICE_LEVEL_VERY_EXPENSIVE':
      return '$$$$';
    default:
      return null;
  }
}

function buildDirectionsUrl(lat: number, lng: number, placeId?: string): string {
  const base = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
  if (placeId && !placeId.startsWith('osm:')) {
    return `${base}&destination_place_id=${encodeURIComponent(placeId)}`;
  }
  return base;
}

function classifyFoodCategory(types: string[] = [], primaryType = '', name = ''): DiscoveredPlace['categoryTag'] {
  const joined = `${primaryType} ${types.join(' ')} ${name}`.toLowerCase();
  if (joined.includes('market') || joined.includes('bazaar') || joined.includes('food_court')) {
    return 'food_market';
  }
  if (joined.includes('cafe') || joined.includes('coffee') || joined.includes('bakery') || joined.includes('tea_house')) {
    return 'cafe';
  }
  if (joined.includes('fast_food') || joined.includes('meal_takeaway') || joined.includes('street') || joined.includes('food_stand')) {
    return 'street_food';
  }
  return 'restaurant';
}

function humanizeType(raw?: string): string {
  if (!raw) return 'Dining';
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function normalizePhotoUrl(photoName?: string, maxWidthPx = 800): string | null {
  if (!photoName) return null;
  return `/api/discover/photo?name=${encodeURIComponent(photoName)}&maxWidthPx=${maxWidthPx}`;
}

// ==========================================
// 1. GEOCODING & REVERSE GEOCODING
// ==========================================
export async function reverseGeocodeCoords(lat: number, lng: number): Promise<GeoLocationInfo> {
  const cacheKey = `revgeo:${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = getEphemeral<GeoLocationInfo>(cacheKey);
  if (cached) return cached;

  const mapsKey = getMapsApiKey();
  if (mapsKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=en&key=${encodeURIComponent(mapsKey)}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (resp.ok) {
        const data = await resp.json();
        const first = data?.results?.[0];
        if (first) {
          const comps = Array.isArray(first.address_components) ? first.address_components : [];
          const findComp = (type: string) =>
            comps.find((c: any) => Array.isArray(c.types) && c.types.includes(type));
          const countryComp = findComp('country');
          const rawCityComp =
            findComp('locality') ||
            findComp('postal_town') ||
            findComp('sublocality_level_1') ||
            findComp('administrative_area_level_2');
          const regionComp = findComp('administrative_area_level_1');

          const isLatinReadable = (val?: string) =>
            Boolean(val && /^[\x20-\x7E\u00C0-\u024F\s\-'.(),]+$/.test(val));

          const country = countryComp?.long_name || '';
          const countryCode = countryComp?.short_name || '';
          const rawCity = rawCityComp?.long_name || '';
          const region = regionComp?.long_name || '';
          const city =
            (rawCity && (isLatinReadable(rawCity) || !isLatinReadable(region)) ? rawCity : region) ||
            region ||
            country ||
            'Selected Area';

          if (country || city) {
            const loc: GeoLocationInfo = {
              name: city !== country && country ? `${city}, ${country}` : city || country || `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
              city,
              region,
              country: country || 'International Waters',
              countryCode,
              flag: countryCodeToFlag(countryCode),
              lat,
              lng,
              formattedAddress: first.formatted_address || `${city}, ${country}`,
              source: 'google_geocoding',
            };
            setEphemeral(cacheKey, loc, 10 * 60 * 1000);
            return loc;
          }
        }
      }
    } catch {
      // fall through to Nominatim
    }
  }

  // OpenStreetMap Nominatim global reverse geocoding fallback
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=en&zoom=12`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': OSM_USER_AGENT },
      signal: AbortSignal.timeout(5000),
    });
    if (resp.ok) {
      const data = await resp.json();
      const addr = data?.address || {};
      const country = addr.country || '';
      const countryCode = (addr.country_code || '').toUpperCase();
      const city =
        addr.city ||
        addr.town ||
        addr.village ||
        addr.municipality ||
        addr.county ||
        addr.state_district ||
        addr.state ||
        country ||
        `Location (${lat.toFixed(2)}, ${lng.toFixed(2)})`;
      const region = addr.state || addr.region || '';

      const loc: GeoLocationInfo = {
        name: city !== country && country ? `${city}, ${country}` : city || country,
        city,
        region,
        country: country || 'Global Location',
        countryCode,
        flag: countryCodeToFlag(countryCode),
        lat,
        lng,
        formattedAddress: data?.display_name || `${city}${country ? `, ${country}` : ''}`,
        source: 'openstreetmap_nominatim',
      };
      setEphemeral(cacheKey, loc, 10 * 60 * 1000);
      return loc;
    }
  } catch {
    // ignore
  }

  return {
    name: `Selected Point (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
    city: '',
    region: '',
    country: 'Global Map',
    countryCode: '',
    flag: '🌍',
    lat,
    lng,
    formattedAddress: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    source: 'fallback',
  };
}

export async function geocodeLocationText(query: string): Promise<GeoLocationInfo | null> {
  const clean = query.trim();
  if (!clean) return null;

  const cacheKey = `fwdgeo:${clean.toLowerCase()}`;
  const cached = getEphemeral<GeoLocationInfo>(cacheKey);
  if (cached) return cached;

  const mapsKey = getMapsApiKey();
  if (mapsKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(clean)}&language=en&key=${encodeURIComponent(mapsKey)}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (resp.ok) {
        const data = await resp.json();
        const first = data?.results?.[0];
        if (first?.geometry?.location) {
          const lat = Number(first.geometry.location.lat);
          const lng = Number(first.geometry.location.lng);
          const comps = Array.isArray(first.address_components) ? first.address_components : [];
          const findComp = (type: string) =>
            comps.find((c: any) => Array.isArray(c.types) && c.types.includes(type));
          const countryComp = findComp('country');
          const cityComp =
            findComp('locality') ||
            findComp('postal_town') ||
            findComp('sublocality_level_1') ||
            findComp('administrative_area_level_2');
          const regionComp = findComp('administrative_area_level_1');

          const country = countryComp?.long_name || '';
          const countryCode = countryComp?.short_name || '';
          const city = cityComp?.long_name || regionComp?.long_name || country || clean;
          const region = regionComp?.long_name || '';

          const loc: GeoLocationInfo = {
            name: city !== country && country ? `${city}, ${country}` : city || country,
            city,
            region,
            country: country || clean,
            countryCode,
            flag: countryCodeToFlag(countryCode),
            lat,
            lng,
            formattedAddress: first.formatted_address || clean,
            source: 'google_geocoding',
          };
          setEphemeral(cacheKey, loc, 10 * 60 * 1000);
          return loc;
        }
      }
    } catch {
      // fall through
    }
  }

  // OpenStreetMap Nominatim global search fallback
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&accept-language=en&q=${encodeURIComponent(clean)}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': OSM_USER_AGENT },
      signal: AbortSignal.timeout(5000),
    });
    if (resp.ok) {
      const list = await resp.json();
      const first = Array.isArray(list) ? list[0] : null;
      if (first) {
        const lat = Number(first.lat);
        const lng = Number(first.lon);
        const addr = first.address || {};
        const country = addr.country || '';
        const countryCode = (addr.country_code || '').toUpperCase();
        const city =
          addr.city ||
          addr.town ||
          addr.village ||
          addr.municipality ||
          addr.state ||
          first.name ||
          country ||
          clean;
        const region = addr.state || addr.region || '';

        const loc: GeoLocationInfo = {
          name: city !== country && country ? `${city}, ${country}` : city || country,
          city,
          region,
          country: country || city,
          countryCode,
          flag: countryCodeToFlag(countryCode),
          lat,
          lng,
          formattedAddress: first.display_name || clean,
          source: 'openstreetmap_nominatim',
        };
        setEphemeral(cacheKey, loc, 10 * 60 * 1000);
        return loc;
      }
    }
  } catch {
    // ignore
  }

  return null;
}

export async function autocompleteLocations(input: string, lat?: number, lng?: number) {
  const q = input.trim();
  if (q.length < 2) return [];

  const mapsKey = getMapsApiKey();
  if (mapsKey) {
    try {
      const body: Record<string, any> = {
        input: q,
        languageCode: 'en',
      };
      if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
        body.locationBias = {
          circle: { center: { latitude: lat, longitude: lng }, radius: 50000 },
        };
      }
      const resp = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': mapsKey,
          'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(4000),
      });
      if (resp.ok) {
        const data = await resp.json();
        const suggestions = Array.isArray(data?.suggestions) ? data.suggestions : [];
        const mapped = suggestions
          .map((s: any) => s.placePrediction)
          .filter(Boolean)
          .slice(0, 6)
          .map((p: any) => ({
            placeId: p.placeId || '',
            label: p.text?.text || '',
            primaryText: p.structuredFormat?.mainText?.text || p.text?.text || '',
            secondaryText: p.structuredFormat?.secondaryText?.text || '',
            types: p.types || [],
            source: 'google_places',
          }))
          .filter((x: any) => x.label);
        if (mapped.length > 0) return mapped;
      }
    } catch {
      // fallback to Nominatim
    }
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&accept-language=en&q=${encodeURIComponent(q)}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': OSM_USER_AGENT },
      signal: AbortSignal.timeout(4500),
    });
    if (resp.ok) {
      const list = await resp.json();
      if (Array.isArray(list)) {
        return list.map((item: any) => ({
          placeId: '',
          label: item.display_name,
          primaryText: item.name || item.display_name.split(',')[0],
          secondaryText: item.display_name.split(',').slice(1, 4).join(',').trim(),
          lat: Number(item.lat),
          lng: Number(item.lon),
          countryCode: (item.address?.country_code || '').toUpperCase(),
          source: 'openstreetmap_nominatim',
        }));
      }
    }
  } catch {
    // ignore
  }

  return [];
}

// ==========================================
// 2. REAL PLACES SEARCH (GOOGLE PLACES NEW + OSM OVERPASS FALLBACK)
// ==========================================
const SEARCH_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.shortFormattedAddress',
  'places.location',
  'places.primaryType',
  'places.primaryTypeDisplayName',
  'places.types',
  'places.rating',
  'places.userRatingCount',
  'places.priceLevel',
  'places.currentOpeningHours',
  'places.regularOpeningHours',
  'places.nationalPhoneNumber',
  'places.websiteUri',
  'places.googleMapsUri',
  'places.googleMapsLinks',
  'places.photos',
  'places.editorialSummary',
].join(',');

function mapGooglePlace(
  p: any,
  section: DiscoveredPlace['section'],
  originLat: number,
  originLng: number
): DiscoveredPlace | null {
  const lat = p?.location?.latitude;
  const lng = p?.location?.longitude;
  const name = p?.displayName?.text;
  const id = p?.id;
  if (!id || !name || typeof lat !== 'number' || typeof lng !== 'number') return null;

  const types: string[] = Array.isArray(p.types) ? p.types : [];
  const primaryType = p.primaryType || types[0] || section;
  const firstPhoto = Array.isArray(p.photos) && p.photos.length > 0 ? p.photos[0] : null;
  const attributions: PlacePhotoAttribution[] = Array.isArray(firstPhoto?.authorAttributions)
    ? firstPhoto.authorAttributions.map((a: any) => ({
        displayName: a.displayName,
        uri: a.uri,
      }))
    : [];

  let categoryTag: DiscoveredPlace['categoryTag'];
  if (section === 'hotel') {
    categoryTag = 'hotel';
  } else if (section === 'destination') {
    const low = `${primaryType} ${types.join(' ')} ${name}`.toLowerCase();
    categoryTag = low.includes('market') ? 'food_market' : 'tourist_destination';
  } else {
    categoryTag = classifyFoodCategory(types, primaryType, name);
  }

  const weekdayDescriptions: string[] | null =
    p.currentOpeningHours?.weekdayDescriptions ||
    p.regularOpeningHours?.weekdayDescriptions ||
    null;

  return {
    placeId: id,
    source: 'google_places',
    section,
    categoryTag,
    name,
    primaryType,
    cuisineOrCategory: p.primaryTypeDisplayName?.text || humanizeType(primaryType),
    address: p.formattedAddress || p.shortFormattedAddress || 'Address unavailable',
    lat,
    lng,
    distanceKm: haversineKm(originLat, originLng, lat, lng),
    rating: typeof p.rating === 'number' ? Number(p.rating.toFixed(1)) : null,
    reviewsCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
    priceRange: formatGooglePriceLevel(p.priceLevel),
    priceLevel: p.priceLevel || null,
    openNow:
      typeof p.currentOpeningHours?.openNow === 'boolean'
        ? p.currentOpeningHours.openNow
        : typeof p.regularOpeningHours?.openNow === 'boolean'
        ? p.regularOpeningHours.openNow
        : null,
    openingHours: Array.isArray(weekdayDescriptions) ? weekdayDescriptions : null,
    phone: p.nationalPhoneNumber || null,
    website: p.websiteUri || null,
    googleMapsUri: p.googleMapsUri || p.googleMapsLinks?.placeUri || null,
    directionsUri: p.googleMapsLinks?.directionsUri || buildDirectionsUrl(lat, lng, id),
    photoUrl: normalizePhotoUrl(firstPhoto?.name, 800),
    photoAttributions: attributions,
    signatureHighlights: types
      .filter((t) => !['point_of_interest', 'establishment', 'food', 'lodging'].includes(t))
      .slice(0, 4)
      .map(humanizeType),
    editorialSummary: p.editorialSummary?.text || null,
  };
}

async function callGoogleNearbySearch(
  lat: number,
  lng: number,
  includedTypes: string[],
  radiusMeters: number,
  section: DiscoveredPlace['section'],
  maxResultCount = 15
): Promise<{ ok: boolean; places: DiscoveredPlace[] }> {
  const mapsKey = getMapsApiKey();
  if (!mapsKey) return { ok: false, places: [] };

  try {
    const resp = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': mapsKey,
        'X-Goog-FieldMask': SEARCH_FIELD_MASK,
        'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
      },
      body: JSON.stringify({
        includedTypes,
        maxResultCount,
        rankPreference: 'POPULARITY',
        languageCode: 'en',
        locationRestriction: {
          circle: {
            center: { latitude: lat, longitude: lng },
            radius: Math.min(50000, Math.max(500, radiusMeters)),
          },
        },
      }),
      signal: AbortSignal.timeout(6500),
    });

    if (!resp.ok) {
      return { ok: false, places: [] };
    }
    const data = await resp.json();
    const rawPlaces = Array.isArray(data?.places) ? data.places : [];
    const mapped = rawPlaces
      .map((p: any) => mapGooglePlace(p, section, lat, lng))
      .filter((p: DiscoveredPlace | null): p is DiscoveredPlace => Boolean(p));
    return { ok: true, places: mapped };
  } catch {
    return { ok: false, places: [] };
  }
}

export async function searchGooglePlacesByText(
  textQuery: string,
  section: DiscoveredPlace['section'],
  biasLat?: number,
  biasLng?: number,
  includedType?: string,
  pageSize = 15
): Promise<{ ok: boolean; places: DiscoveredPlace[] }> {
  const mapsKey = getMapsApiKey();
  if (!mapsKey) return { ok: false, places: [] };

  try {
    const body: Record<string, any> = {
      textQuery,
      pageSize: Math.min(20, Math.max(1, pageSize)),
      languageCode: 'en',
    };
    if (includedType) {
      body.includedType = includedType;
    }
    if (typeof biasLat === 'number' && typeof biasLng === 'number' && Number.isFinite(biasLat) && Number.isFinite(biasLng)) {
      body.locationBias = {
        circle: {
          center: { latitude: biasLat, longitude: biasLng },
          radius: 25000,
        },
      };
    }

    const resp = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': mapsKey,
        'X-Goog-FieldMask': SEARCH_FIELD_MASK,
        'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(6500),
    });

    if (!resp.ok) return { ok: false, places: [] };
    const data = await resp.json();
    const rawPlaces = Array.isArray(data?.places) ? data.places : [];
    const originLat = typeof biasLat === 'number' ? biasLat : rawPlaces[0]?.location?.latitude || 0;
    const originLng = typeof biasLng === 'number' ? biasLng : rawPlaces[0]?.location?.longitude || 0;

    const mapped = rawPlaces
      .map((p: any) => mapGooglePlace(p, section, originLat, originLng))
      .filter((p: DiscoveredPlace | null): p is DiscoveredPlace => Boolean(p));

    return { ok: true, places: mapped };
  } catch {
    return { ok: false, places: [] };
  }
}

// ==========================================
// 2B. OPENSTREETMAP OVERPASS FALLBACK (REAL PUBLIC MAP DATA)
// ==========================================
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

async function runOverpassQuery(ql: string): Promise<any[]> {
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': OSM_USER_AGENT,
        },
        body: `data=${encodeURIComponent(ql)}`,
        signal: AbortSignal.timeout(7500),
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      if (Array.isArray(data?.elements)) {
        return data.elements;
      }
    } catch {
      // try next mirror
    }
  }
  return [];
}

function mapOsmElement(
  el: any,
  section: DiscoveredPlace['section'],
  originLat: number,
  originLng: number
): DiscoveredPlace | null {
  const tags = el?.tags || {};
  const name = tags['name:en'] || tags.name;
  const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
  const lng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
  if (!name || typeof lat !== 'number' || typeof lng !== 'number') return null;

  const placeId = `osm:${el.type}:${el.id}`;
  const addressParts = [
    tags['addr:housenumber'],
    tags['addr:street'],
    tags['addr:suburb'] || tags['addr:neighbourhood'],
    tags['addr:city'] || tags['addr:town'],
    tags['addr:country'],
  ].filter(Boolean);
  const address = addressParts.length > 0 ? addressParts.join(', ') : tags['addr:full'] || 'Mapped location';

  const amenity = tags.amenity || tags.tourism || tags.shop || '';
  let categoryTag: DiscoveredPlace['categoryTag'] = 'restaurant';
  if (section === 'hotel') {
    categoryTag = 'hotel';
  } else if (section === 'destination') {
    categoryTag = amenity === 'marketplace' ? 'food_market' : 'tourist_destination';
  } else if (amenity === 'cafe' || amenity === 'bakery') {
    categoryTag = 'cafe';
  } else if (amenity === 'fast_food' || amenity === 'food_court') {
    categoryTag = 'street_food';
  } else if (amenity === 'marketplace') {
    categoryTag = 'food_market';
  }

  const cuisines = tags.cuisine
    ? String(tags.cuisine)
        .split(/[;,]/)
        .map((c) => humanizeType(c.trim()))
        .filter(Boolean)
    : [];

  return {
    placeId,
    source: 'openstreetmap',
    section,
    categoryTag,
    name,
    primaryType: amenity || section,
    cuisineOrCategory:
      section === 'hotel'
        ? humanizeType(tags.tourism || 'Hotel')
        : cuisines.length > 0
        ? cuisines.slice(0, 2).join(' • ')
        : humanizeType(amenity || 'Restaurant'),
    address,
    lat,
    lng,
    distanceKm: haversineKm(originLat, originLng, lat, lng),
    rating: null,
    reviewsCount: null,
    priceRange: null,
    priceLevel: null,
    openNow: null,
    openingHours: tags.opening_hours ? [String(tags.opening_hours)] : null,
    phone: tags.phone || tags['contact:phone'] || null,
    website: tags.website || tags['contact:website'] || null,
    googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${lat},${lng}`)}`,
    directionsUri: buildDirectionsUrl(lat, lng),
    photoUrl: null,
    photoAttributions: [],
    signatureHighlights: cuisines.slice(0, 4),
    editorialSummary: tags.description || null,
  };
}

async function fetchOsmNearbyPlaces(
  lat: number,
  lng: number,
  radiusMeters: number
): Promise<{
  restaurants: DiscoveredPlace[];
  hotels: DiscoveredPlace[];
  destinations: DiscoveredPlace[];
}> {
  const r = Math.min(12000, Math.max(1500, Math.round(radiusMeters)));
  const ql = `
[out:json][timeout:10];
(
  nwr["amenity"~"^(restaurant|cafe|fast_food|food_court|bakery|marketplace)$"]["name"](around:${r},${lat},${lng});
  nwr["tourism"~"^(hotel|guest_house|hostel|motel|resort)$"]["name"](around:${r},${lat},${lng});
  nwr["tourism"~"^(attraction|museum|viewpoint)$"]["name"](around:${r},${lat},${lng});
);
out center 90;
`.trim();

  const elements = await runOverpassQuery(ql);
  const restaurants: DiscoveredPlace[] = [];
  const hotels: DiscoveredPlace[] = [];
  const destinations: DiscoveredPlace[] = [];

  for (const el of elements) {
    const t = el?.tags || {};
    if (t.tourism && ['hotel', 'guest_house', 'hostel', 'motel', 'resort'].includes(t.tourism)) {
      const mapped = mapOsmElement(el, 'hotel', lat, lng);
      if (mapped) hotels.push(mapped);
    } else if (t.amenity && ['restaurant', 'cafe', 'fast_food', 'food_court', 'bakery', 'marketplace'].includes(t.amenity)) {
      const mapped = mapOsmElement(el, 'restaurant', lat, lng);
      if (mapped) restaurants.push(mapped);
    } else if (t.tourism && ['attraction', 'museum', 'viewpoint'].includes(t.tourism)) {
      const mapped = mapOsmElement(el, 'destination', lat, lng);
      if (mapped) destinations.push(mapped);
    }
  }

  const sortByDist = (arr: DiscoveredPlace[]) =>
    arr.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));

  return {
    restaurants: sortByDist(restaurants).slice(0, 20),
    hotels: sortByDist(hotels).slice(0, 15),
    destinations: sortByDist(destinations).slice(0, 12),
  };
}

function deduplicatePlaces(places: DiscoveredPlace[]): DiscoveredPlace[] {
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const out: DiscoveredPlace[] = [];
  for (const p of places) {
    const nameKey = `${p.name.toLowerCase().trim()}@${p.lat.toFixed(3)},${p.lng.toFixed(3)}`;
    if (seenIds.has(p.placeId) || seenNames.has(nameKey)) continue;
    seenIds.add(p.placeId);
    seenNames.add(nameKey);
    out.push(p);
  }
  return out;
}

export async function fetchVerifiedPlacesForLocation(
  lat: number,
  lng: number,
  locationName?: string,
  radiusMeters = 6000
): Promise<{
  restaurants: DiscoveredPlace[];
  hotels: DiscoveredPlace[];
  destinations: DiscoveredPlace[];
  placesProvider: 'google_places' | 'openstreetmap' | 'mixed';
}> {
  const mapsKey = getMapsApiKey();
  let restaurants: DiscoveredPlace[] = [];
  let hotels: DiscoveredPlace[] = [];
  let destinations: DiscoveredPlace[] = [];
  let usedGoogle = false;
  let usedOsm = false;

  if (mapsKey) {
    const [restRes, cafeStreetRes, hotelRes, attrRes] = await Promise.all([
      callGoogleNearbySearch(lat, lng, ['restaurant', 'bakery'], radiusMeters, 'restaurant', 14),
      callGoogleNearbySearch(lat, lng, ['cafe', 'meal_takeaway', 'coffee_shop'], radiusMeters, 'restaurant', 8),
      callGoogleNearbySearch(lat, lng, ['hotel', 'lodging', 'hostel', 'resort_hotel'], radiusMeters, 'hotel', 12),
      callGoogleNearbySearch(lat, lng, ['tourist_attraction', 'market'], radiusMeters, 'destination', 10),
    ]);

    if (restRes.ok || hotelRes.ok) {
      usedGoogle = true;
      restaurants = deduplicatePlaces([...restRes.places, ...cafeStreetRes.places]);
      hotels = deduplicatePlaces(hotelRes.places);
      destinations = deduplicatePlaces(attrRes.places);
    }

    // If rural or sparse nearby circle, broaden via radius 25km or Text Search in city
    if (restaurants.length < 3 && locationName) {
      const [broadRest, broadHotel] = await Promise.all([
        searchGooglePlacesByText(`best local restaurants and food in ${locationName}`, 'restaurant', lat, lng, undefined, 12),
        hotels.length < 2
          ? searchGooglePlacesByText(`hotels in ${locationName}`, 'hotel', lat, lng, undefined, 10)
          : Promise.resolve({ ok: false, places: [] }),
      ]);
      if (broadRest.ok) {
        usedGoogle = true;
        restaurants = deduplicatePlaces([...restaurants, ...broadRest.places]);
      }
      if (broadHotel.ok) {
        hotels = deduplicatePlaces([...hotels, ...broadHotel.places]);
      }
    }
  }

  // Always fall back to OpenStreetMap Overpass if Google Places returned nothing or wasn't authorized
  if (restaurants.length === 0 && hotels.length === 0) {
    const osmData = await fetchOsmNearbyPlaces(lat, lng, radiusMeters);
    if (osmData.restaurants.length > 0 || osmData.hotels.length > 0 || osmData.destinations.length > 0) {
      usedOsm = true;
      restaurants = osmData.restaurants;
      hotels = osmData.hotels;
      destinations = osmData.destinations;
    }
  }

  // Strictly guarantee Hotels never appear inside Restaurants array and vice versa
  const hotelIds = new Set(hotels.map((h) => h.placeId));
  restaurants = restaurants.filter((r) => !hotelIds.has(r.placeId) && r.categoryTag !== 'hotel');

  // Sort restaurants: highest rating first (if available), then nearest distance
  restaurants.sort((a, b) => {
    const ra = a.rating ?? -1;
    const rb = b.rating ?? -1;
    if (rb !== ra) return rb - ra;
    return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
  });

  hotels.sort((a, b) => {
    const ra = a.rating ?? -1;
    const rb = b.rating ?? -1;
    if (rb !== ra) return rb - ra;
    return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
  });

  const placesProvider: 'google_places' | 'openstreetmap' | 'mixed' =
    usedGoogle && usedOsm ? 'mixed' : usedGoogle ? 'google_places' : 'openstreetmap';

  return { restaurants, hotels, destinations, placesProvider };
}

// ==========================================
// 3. WIKIPEDIA & WIKIMEDIA COMMONS VERIFIED SUMMARIES / IMAGES
// ==========================================
async function fetchWikipediaSummary(titleQuery: string): Promise<{
  title: string;
  extract: string;
  imageUrl: string | null;
  pageUrl: string | null;
} | null> {
  const clean = titleQuery.trim();
  if (!clean) return null;

  const memKey = `wiki:${clean.toLowerCase()}`;
  const cached = getEphemeral<any>(memKey);
  if (cached !== undefined && cached !== null) return cached;

  try {
    // 1. Direct summary lookup
    const directUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clean.replace(/\s+/g, '_'))}`;
    let resp = await fetch(directUrl, {
      headers: { 'User-Agent': OSM_USER_AGENT },
      signal: AbortSignal.timeout(4000),
    });

    let data: any = null;
    if (resp.ok) {
      data = await resp.json();
    }

    // 2. If missing or disambiguation page, use search API then summary
    if (!data || data.type === 'disambiguation' || !data.extract) {
      const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(clean)}&srlimit=1&format=json`;
      const sResp = await fetch(searchUrl, {
        headers: { 'User-Agent': OSM_USER_AGENT },
        signal: AbortSignal.timeout(4000),
      });
      if (sResp.ok) {
        const sData = await sResp.json();
        const bestTitle = sData?.query?.search?.[0]?.title;
        if (bestTitle) {
          resp = await fetch(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(bestTitle.replace(/\s+/g, '_'))}`,
            { headers: { 'User-Agent': OSM_USER_AGENT }, signal: AbortSignal.timeout(4000) }
          );
          if (resp.ok) {
            data = await resp.json();
          }
        }
      }
    }

    if (data && data.extract) {
      const result = {
        title: data.title || clean,
        extract: String(data.extract),
        imageUrl: data.thumbnail?.source || data.originalimage?.source || null,
        pageUrl: data.content_urls?.desktop?.page || null,
      };
      setEphemeral(memKey, result, 30 * 60 * 1000);
      return result;
    }
  } catch {
    // ignore
  }
  return null;
}

async function fetchFoodImageFromWikimedia(dishName: string, countryName?: string): Promise<{
  imageUrl: string | null;
  imageSource: 'wikimedia_commons' | 'wikipedia' | 'unavailable';
  wikiExtract: string | null;
}> {
  // Try Wikipedia article for dish first
  const wiki = await fetchWikipediaSummary(dishName);
  if (wiki?.imageUrl) {
    return {
      imageUrl: wiki.imageUrl,
      imageSource: 'wikipedia',
      wikiExtract: wiki.extract,
    };
  }

  // Try dish + cuisine/country
  if (countryName) {
    const wikiCountry = await fetchWikipediaSummary(`${dishName} ${countryName}`);
    if (wikiCountry?.imageUrl) {
      return {
        imageUrl: wikiCountry.imageUrl,
        imageSource: 'wikipedia',
        wikiExtract: wikiCountry.extract,
      };
    }
  }

  // Direct Wikimedia Commons file search fallback
  try {
    const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      `${dishName} food`
    )}&gsrlimit=2&prop=imageinfo&iiprop=url|mime&iiurlwidth=800&format=json`;
    const resp = await fetch(commonsUrl, {
      headers: { 'User-Agent': OSM_USER_AGENT },
      signal: AbortSignal.timeout(4000),
    });
    if (resp.ok) {
      const data = await resp.json();
      const pages = Object.values(data?.query?.pages || {}) as any[];
      for (const page of pages) {
        const info = page?.imageinfo?.[0];
        const url = info?.thumburl || info?.url;
        if (url && typeof info?.mime === 'string' && info.mime.startsWith('image/') && !url.endsWith('.svg')) {
          return {
            imageUrl: url,
            imageSource: 'wikimedia_commons',
            wikiExtract: wiki?.extract || null,
          };
        }
      }
    }
  } catch {
    // ignore
  }

  return {
    imageUrl: null,
    imageSource: 'unavailable',
    wikiExtract: wiki?.extract || null,
  };
}

// ==========================================
// 4. FAMOUS LOCAL FOODS CULTURAL ENGINE (GEMINI + WIKIPEDIA + CLOUD SQL CACHE)
// ==========================================
async function generateLocalFoodsWithGemini(
  location: GeoLocationInfo
): Promise<Array<{
  englishName: string;
  localName: string;
  nativeScript?: string;
  dishType: string;
  originRegion: string;
  shortDescription: string;
  culturalBackground: string;
  keyIngredients: string[];
  howItsEaten?: string;
  diningSearchTerm: string;
}> | null> {
  const ai = getAiClient();
  if (!ai) return null;

  const targetPlace = [location.city, location.region, location.country].filter(Boolean).join(', ');
  const prompt = `You are a culinary historian. List 6 genuinely famous, authentic traditional foods or regional specialty dishes of "${targetPlace}" (Country: ${location.country || 'Global'}).
Rules:
- Strictly real traditional foods eaten in that exact city, region, or country.
- Do NOT mention or invent any specific restaurant names, hotel names, addresses, or ratings.
- Respond ONLY with a valid JSON array of objects, with these exact keys:
  - "englishName": string
  - "localName": string (name in local transliteration)
  - "nativeScript": string (local script if applicable, else empty string)
  - "dishType": string (one of: "Traditional Classic", "Street Food", "Regional Specialty", "Dessert & Drink")
  - "originRegion": string (specific city/province/country of origin)
  - "shortDescription": string (concise 1-2 sentence description)
  - "culturalBackground": string (2-3 sentences on culinary history & regional significance)
  - "keyIngredients": array of 5-7 real ingredient strings
  - "howItsEaten": string (short note on traditional pairing/etiquette)
  - "diningSearchTerm": string (1-2 word food search keyword like "ramen", "croissant", "tacos", "momo", "pad thai")`;

  try {
    const result = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.3,
        },
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 9000)),
    ]);

    if (!result || !result.text) return null;
    const parsed = JSON.parse(result.text);
    const items = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.foods) ? parsed.foods : [];
    if (items.length === 0) return null;

    return items.slice(0, 7).map((item: any) => ({
      englishName: String(item.englishName || item.name || 'Local Specialty'),
      localName: String(item.localName || item.englishName || ''),
      nativeScript: item.nativeScript ? String(item.nativeScript) : undefined,
      dishType: String(item.dishType || 'Regional Specialty'),
      originRegion: String(item.originRegion || targetPlace),
      shortDescription: String(item.shortDescription || ''),
      culturalBackground: String(item.culturalBackground || item.shortDescription || ''),
      keyIngredients: Array.isArray(item.keyIngredients)
        ? item.keyIngredients.map((i: any) => String(i)).slice(0, 8)
        : [],
      howItsEaten: item.howItsEaten ? String(item.howItsEaten) : undefined,
      diningSearchTerm: String(item.diningSearchTerm || item.englishName || 'restaurant'),
    }));
  } catch (err) {
    if (isGeminiQuotaError(err)) {
      markGeminiCooldown(30);
    }
    return null;
  }
}

const COUNTRY_TO_MEALDB_AREA: Record<string, string> = {
  US: 'American',
  GB: 'British',
  CA: 'Canadian',
  CN: 'Chinese',
  HR: 'Croatian',
  NL: 'Dutch',
  EG: 'Egyptian',
  PH: 'Filipino',
  FR: 'French',
  GR: 'Greek',
  IN: 'Indian',
  IE: 'Irish',
  IT: 'Italian',
  JM: 'Jamaican',
  JP: 'Japanese',
  KE: 'Kenyan',
  MY: 'Malaysian',
  MX: 'Mexican',
  MA: 'Moroccan',
  NO: 'Norwegian',
  PL: 'Polish',
  PT: 'Portuguese',
  RU: 'Russian',
  ES: 'Spanish',
  TH: 'Thai',
  TN: 'Tunisian',
  TR: 'Turkish',
  UA: 'Ukrainian',
  VN: 'Vietnamese',
};

function isGarbageDishTitle(title: string): boolean {
  const low = title.toLowerCase().trim();
  return (
    low.startsWith('list of') ||
    low.startsWith('history of') ||
    low.startsWith('culture of') ||
    low.endsWith('cuisine') ||
    low === 'cuisine' ||
    low === 'course' ||
    low.includes('final table') ||
    low.includes('masterchef') ||
    low.includes('food network') ||
    low.includes('christmas in') ||
    low.includes('disambiguation')
  );
}

async function fetchMealDbAreaDishes(countryCode?: string): Promise<
  Array<{
    englishName: string;
    localName: string;
    dishType: string;
    originRegion: string;
    shortDescription: string;
    culturalBackground: string;
    keyIngredients: string[];
    diningSearchTerm: string;
    imageUrl?: string | null;
    imageSource?: 'wikimedia_commons' | 'wikipedia' | 'unavailable';
  }>
> {
  const area = countryCode ? COUNTRY_TO_MEALDB_AREA[countryCode.toUpperCase()] : undefined;
  if (!area) return [];

  try {
    const resp = await fetch(
      `https://www.themealdb.com/api/json/v1/1/filter.php?a=${encodeURIComponent(area)}`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!resp.ok) return [];
    const data = await resp.json();
    const meals = Array.isArray(data?.meals) ? data.meals.slice(0, 6) : [];
    const details = await Promise.all(
      meals.map(async (m: any) => {
        try {
          const detRes = await fetch(
            `https://www.themealdb.com/api/json/v1/1/lookup.php?i=${encodeURIComponent(m.idMeal)}`,
            { signal: AbortSignal.timeout(3500) }
          );
          const detJson = detRes.ok ? await detRes.json() : null;
          const meal = detJson?.meals?.[0];
          const ingredients: string[] = [];
          if (meal) {
            for (let i = 1; i <= 20; i++) {
              const ing = meal[`strIngredient${i}`];
              if (ing && typeof ing === 'string' && ing.trim()) {
                ingredients.push(ing.trim());
              }
            }
          }
          const title = String(m.strMeal || meal?.strMeal || 'Regional Dish');
          const summary = meal?.strInstructions
            ? String(meal.strInstructions).split('. ').slice(0, 2).join('. ') + '.'
            : `Traditional ${area} culinary specialty: ${title}.`;
          return {
            englishName: title,
            localName: title,
            dishType: meal?.strCategory || `${area} Classic`,
            originRegion: area,
            shortDescription: summary,
            culturalBackground: meal?.strInstructions || summary,
            keyIngredients: ingredients.slice(0, 8),
            diningSearchTerm: area.toLowerCase(),
            imageUrl: m.strMealThumb || meal?.strMealThumb || null,
            imageSource: (m.strMealThumb ? 'wikimedia_commons' : 'unavailable') as
              | 'wikimedia_commons'
              | 'wikipedia'
              | 'unavailable',
          };
        } catch {
          return null;
        }
      })
    );
    return details.filter((d): d is NonNullable<typeof d> => Boolean(d));
  } catch {
    return [];
  }
}

async function fetchMealDbSingleDish(dishName: string): Promise<{
  imageUrl: string | null;
  ingredients: string[];
  instructions: string | null;
  category: string | null;
  area: string | null;
} | null> {
  try {
    const resp = await fetch(
      `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(dishName)}`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    const meal = data?.meals?.[0];
    if (!meal) return null;
    const ingredients: string[] = [];
    for (let i = 1; i <= 20; i++) {
      const ing = meal[`strIngredient${i}`];
      if (ing && typeof ing === 'string' && ing.trim()) {
        ingredients.push(ing.trim());
      }
    }
    return {
      imageUrl: meal.strMealThumb || null,
      ingredients: ingredients.slice(0, 10),
      instructions: meal.strInstructions || null,
      category: meal.strCategory || null,
      area: meal.strArea || null,
    };
  } catch {
    return null;
  }
}

async function fetchWikipediaDishesFallback(location: GeoLocationInfo): Promise<
  Array<{
    englishName: string;
    localName: string;
    dishType: string;
    originRegion: string;
    shortDescription: string;
    culturalBackground: string;
    keyIngredients: string[];
    diningSearchTerm: string;
    imageUrl?: string | null;
    imageSource?: 'wikimedia_commons' | 'wikipedia' | 'unavailable';
  }>
> {
  // 1. Try TheMealDB live regional dishes first (real images & ingredient lists)
  const mealDbDishes = await fetchMealDbAreaDishes(location.countryCode);
  if (mealDbDishes.length > 0) {
    return mealDbDishes;
  }

  // 2. Try fast direct Wikidata query (dish P31=Q746549, country of origin P495)
  if (location.countryCode && /^[a-zA-Z]{2}$/.test(location.countryCode)) {
    try {
      const sparql = `SELECT ?dishLabel ?nativeLabel ?sitelinks WHERE {
        ?country wdt:P297 "${location.countryCode.toUpperCase()}" .
        ?dish wdt:P31 wd:Q746549 ; wdt:P495 ?country ; wikibase:sitelinks ?sitelinks .
        OPTIONAL { ?dish wdt:P1705 ?nativeLabel . }
        ?article schema:about ?dish ; schema:isPartOf <https://en.wikipedia.org/> .
        SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
      } ORDER BY DESC(?sitelinks) LIMIT 6`;
      const wdRes = await fetch(
        `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`,
        {
          headers: { 'User-Agent': OSM_USER_AGENT, Accept: 'application/sparql-results+json' },
          signal: AbortSignal.timeout(4500),
        }
      );
      if (wdRes.ok) {
        const wdJson = await wdRes.json();
        const bindings = Array.isArray(wdJson?.results?.bindings) ? wdJson.results.bindings : [];
        const candidates = bindings
          .map((b: any) => ({
            title: String(b?.dishLabel?.value || '').trim(),
            native: String(b?.nativeLabel?.value || '').trim(),
          }))
          .filter((c: { title: string; native: string }) => c.title && !/^Q\d+$/.test(c.title) && !isGarbageDishTitle(c.title));

        const summaries = await Promise.all(
          candidates.slice(0, 5).map(async (c: { title: string; native: string }) => {
            const s = await fetchWikipediaSummary(c.title);
            return s ? { ...s, native: c.native } : null;
          })
        );
        const validWd = summaries.filter(Boolean) as Array<{
          title: string;
          native: string;
          extract: string;
          imageUrl: string | null;
          pageUrl: string | null;
        }>;
        if (validWd.length > 0) {
          return validWd.map((s) => ({
            englishName: s.title,
            localName: s.native || s.title,
            dishType: 'Regional Specialty',
            originRegion: [location.city, location.country].filter(Boolean).join(', ') || 'Global',
            shortDescription: s.extract.split('. ').slice(0, 2).join('. ') + '.',
            culturalBackground: s.extract,
            keyIngredients: [],
            diningSearchTerm: s.title.split(' ')[0] || 'restaurant',
            imageUrl: s.imageUrl,
            imageSource: s.imageUrl ? 'wikipedia' : 'unavailable',
          }));
        }
      }
    } catch {
      // fall through to filtered Wikipedia search
    }
  }

  // 3. Fallback to Wikipedia search strictly verifying country relevance + culinary terms
  const countryOrCity = location.country || location.city || 'World';
  const stem = countryOrCity.slice(0, Math.min(5, countryOrCity.length)).toLowerCase();
  const query = `"${countryOrCity}" traditional dish food -cuisine -"List of" -"History of"`;
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=15&format=json`;
    const resp = await fetch(searchUrl, {
      headers: { 'User-Agent': OSM_USER_AGENT },
      signal: AbortSignal.timeout(4500),
    });
    if (resp.ok) {
      const data = await resp.json();
      const hits = (Array.isArray(data?.query?.search) ? data.query.search : []).filter(
        (h: any) => typeof h?.title === 'string' && !isGarbageDishTitle(h.title)
      );
      const summaries = await Promise.all(
        hits.slice(0, 6).map((h: any) => fetchWikipediaSummary(h.title))
      );
      const valid = (summaries.filter(Boolean) as Array<{
        title: string;
        extract: string;
        imageUrl: string | null;
        pageUrl: string | null;
      }>).filter((s) => {
        const text = `${s.title} ${s.extract}`.toLowerCase();
        const matchesPlace = stem.length >= 3 ? text.includes(stem) : true;
        const isCulinary = /\b(dish|food|soup|stew|bread|pastry|dessert|noodle|rice|meat|fish|dairy|cheese|fermented|traditional)\b/i.test(
          s.extract
        );
        return matchesPlace && isCulinary;
      });
      if (valid.length > 0) {
        return valid.map((s) => ({
          englishName: s.title,
          localName: s.title,
          dishType: 'Culinary Tradition',
          originRegion: [location.city, location.country].filter(Boolean).join(', ') || 'Global',
          shortDescription: s.extract.split('. ').slice(0, 2).join('. ') + '.',
          culturalBackground: s.extract,
          keyIngredients: [],
          diningSearchTerm: s.title.split(' ')[0] || 'restaurant',
          imageUrl: s.imageUrl,
          imageSource: s.imageUrl ? 'wikipedia' : 'unavailable',
        }));
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export async function getFamousFoodsForLocation(
  location: GeoLocationInfo,
  verifiedRestaurants: DiscoveredPlace[] = []
): Promise<FamousLocalFood[]> {
  const regionSlug = slugify(location.city || location.region || location.country || 'global');
  const cacheKey = `culture:v3:${(location.countryCode || 'xx').toLowerCase()}:${regionSlug}`;

  let rawFoods: Array<{
    englishName: string;
    localName: string;
    nativeScript?: string;
    dishType: string;
    originRegion: string;
    shortDescription: string;
    culturalBackground: string;
    keyIngredients: string[];
    howItsEaten?: string;
    diningSearchTerm: string;
    imageUrl?: string | null;
    imageSource?: 'wikimedia_commons' | 'wikipedia' | 'unavailable';
    descriptionSource?: 'ai_cultural_guide' | 'wikipedia_summary' | 'culinary_archive';
  }> | null = null;

  // 1. Check persistent Cloud SQL discovery_cache (ONLY cultural/wiki content, NEVER Google Places data)
  const cachedRecord = await pgSync.getDiscoveryCache<{ foods: any[] }>(cacheKey);
  if (cachedRecord?.foods && Array.isArray(cachedRecord.foods) && cachedRecord.foods.length > 0) {
    rawFoods = cachedRecord.foods;
  }

  // 2. Prioritize Culinary Atlas first -> then Gemini (when available & un-exhausted) -> then TheMealDB / Wikipedia
  if (!rawFoods) {
    const atlasDishes = findAtlasDishesForLocation(
      location.city || location.region,
      location.country,
      location.countryCode
    );
    if (atlasDishes.length > 0) {
      const enrichedAtlas = await Promise.all(
        atlasDishes.map(async (d) => {
          const media = await fetchFoodImageFromWikimedia(d.wikiTitle || d.englishName, d.originCountry);
          return {
            ...d,
            imageUrl: media.imageUrl,
            imageSource: media.imageSource,
            descriptionSource: 'culinary_archive' as const,
          };
        })
      );
      rawFoods = enrichedAtlas;
      await pgSync.setDiscoveryCache(
        cacheKey,
        'destination_culture',
        { foods: rawFoods },
        { country: location.country, city: location.city, ttlHours: 168 }
      );
    } else {
      const geminiFoods = await generateLocalFoodsWithGemini(location);
      if (geminiFoods && geminiFoods.length > 0) {
        const enrichedWithImages = await Promise.all(
          geminiFoods.map(async (f) => {
            const media = await fetchFoodImageFromWikimedia(f.englishName, location.country);
            return {
              ...f,
              imageUrl: media.imageUrl,
              imageSource: media.imageSource,
              descriptionSource: 'ai_cultural_guide' as const,
            };
          })
        );
        rawFoods = enrichedWithImages;
        await pgSync.setDiscoveryCache(
          cacheKey,
          'destination_culture',
          { foods: rawFoods },
          { country: location.country, city: location.city, ttlHours: 168 }
        );
      } else {
        const wikiFoods = await fetchWikipediaDishesFallback(location);
        const enrichedWiki = await Promise.all(
          wikiFoods.map(async (f) => {
            if (f.imageUrl) {
              return {
                ...f,
                imageSource: f.imageSource || ('wikimedia_commons' as const),
                descriptionSource: 'wikipedia_summary' as const,
              };
            }
            const media = await fetchFoodImageFromWikimedia(f.englishName, location.country);
            return {
              ...f,
              imageUrl: media.imageUrl,
              imageSource: media.imageSource,
              descriptionSource: 'wikipedia_summary' as const,
            };
          })
        );
        rawFoods = enrichedWiki;
        if (rawFoods.length > 0) {
          await pgSync.setDiscoveryCache(
            cacheKey,
            'destination_culture',
            { foods: rawFoods },
            { country: location.country, city: location.city, ttlHours: 72 }
          );
        }
      }
    }
  }

  // 3. Dynamically attach matching REAL verified restaurants (never cached from before)
  return (rawFoods || []).map((f) => {
    const term = (f.diningSearchTerm || f.englishName).toLowerCase();
    const matchedPlaces = verifiedRestaurants
      .filter(
        (r) =>
          r.name.toLowerCase().includes(term) ||
          r.cuisineOrCategory.toLowerCase().includes(term) ||
          r.signatureHighlights.some((h) => h.toLowerCase().includes(term))
      )
      .slice(0, 3);

    const fallbackLocalPlaces =
      matchedPlaces.length > 0 ? matchedPlaces : verifiedRestaurants.slice(0, 2);

    return {
      slug: slugify(`${f.englishName}-${location.countryCode || location.country || 'world'}`),
      englishName: f.englishName,
      localName: f.localName || f.englishName,
      nativeScript: f.nativeScript,
      dishType: f.dishType,
      originCountry: location.country || 'International',
      originRegion: f.originRegion || location.city || location.country,
      countryCode: location.countryCode,
      flag: location.flag,
      shortDescription: f.shortDescription,
      culturalBackground: f.culturalBackground,
      keyIngredients: f.keyIngredients || [],
      howItsEaten: f.howItsEaten,
      imageUrl: f.imageUrl || null,
      imageSource: f.imageSource || 'unavailable',
      descriptionSource: f.descriptionSource || 'ai_cultural_guide',
      diningSearchTerm: f.diningSearchTerm || f.englishName,
      suggestedPlaces: fallbackLocalPlaces.map((p) => ({
        placeId: p.placeId,
        name: p.name,
        rating: p.rating,
        address: p.address,
        distanceKm: p.distanceKm,
      })),
    };
  });
}

export async function getDestinationOverview(location: GeoLocationInfo): Promise<DestinationOverview> {
  const titleQuery = location.city && location.country && location.city !== location.country
    ? `${location.city}, ${location.country}`
    : location.city || location.country || location.name;

  const cacheKey = `dest_intro:v1:${slugify(titleQuery)}`;
  const cached = await pgSync.getDiscoveryCache<DestinationOverview>(cacheKey);
  if (cached) return cached;

  const wiki =
    (await fetchWikipediaSummary(location.city || location.country)) ||
    (await fetchWikipediaSummary(titleQuery));

  const overview: DestinationOverview = {
    title: wiki?.title || location.name,
    summary:
      wiki?.extract?.split('. ').slice(0, 3).join('. ') + (wiki?.extract ? '.' : '') ||
      `Explore traditional regional dishes, authentic local restaurants, and nearby accommodations in ${location.name}.`,
    imageUrl: wiki?.imageUrl || null,
    wikipediaUrl: wiki?.pageUrl || null,
    source: wiki ? 'wikipedia' : 'basic',
  };

  if (wiki) {
    await pgSync.setDiscoveryCache(cacheKey, 'wiki_summary', overview, {
      country: location.country,
      city: location.city,
      ttlHours: 240,
    });
  }

  return overview;
}

// ==========================================
// 5. RELATED COMMUNITY POSTS MATCHING
// ==========================================
export function findMatchingCommunityPosts(
  location: GeoLocationInfo | null,
  queryKeywords: string[] = [],
  viewerId?: string,
  limit = 12
) {
  const published = db.getPosts().filter((p) => p.status === 'published');
  const cityLow = (location?.city || '').toLowerCase();
  const countryLow = (location?.country || '').toLowerCase();
  const regionLow = (location?.region || '').toLowerCase();

  const scored = published.map((post) => {
    let score = 0;
    let distanceKm: number | null = null;
    const locText = `${post.location || ''} ${post.locationCity || ''} ${post.locationCountry || ''}`.toLowerCase();
    const contentText = `${post.dish} ${post.description} ${(post.hashtags || []).join(' ')} ${post.category}`.toLowerCase();

    if (
      location &&
      typeof post.locationLat === 'number' &&
      typeof post.locationLng === 'number'
    ) {
      distanceKm = haversineKm(location.lat, location.lng, post.locationLat, post.locationLng);
      if (distanceKm < 25) score += 100;
      else if (distanceKm < 150) score += 70;
      else if (distanceKm < 600) score += 35;
    }

    if (cityLow && locText.includes(cityLow)) score += 60;
    if (regionLow && locText.includes(regionLow)) score += 35;
    if (countryLow && locText.includes(countryLow)) score += 45;

    for (const kw of queryKeywords) {
      const k = kw.toLowerCase().trim();
      if (k.length < 2) continue;
      if (post.dish.toLowerCase().includes(k)) score += 50;
      else if (contentText.includes(k)) score += 20;
    }

    if (post.isFeatured) score += 5;

    return { post, score, distanceKm };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return new Date(b.post.createdAt).getTime() - new Date(a.post.createdAt).getTime();
  });

  const relevant = scored.filter((item) => item.score > 0);
  const chosen = relevant.length > 0 ? relevant.slice(0, limit) : scored.slice(0, limit);

  return {
    matchedCount: relevant.length,
    posts: chosen.map((item) => ({
      ...db.enrichPost(item.post, viewerId),
      distanceKm: item.distanceKm,
      isLocationMatch: item.score >= 20,
    })),
  };
}

// ==========================================
// 6. FULL DESTINATION DISCOVERY ORCHESTRATOR
// ==========================================
export async function discoverDestination(params: {
  lat?: number;
  lng?: number;
  query?: string;
  viewerId?: string;
  radiusMeters?: number;
}) {
  let location: GeoLocationInfo | null = null;

  if (typeof params.lat === 'number' && typeof params.lng === 'number' && Number.isFinite(params.lat) && Number.isFinite(params.lng)) {
    location = await reverseGeocodeCoords(params.lat, params.lng);
  } else if (params.query && params.query.trim()) {
    location = await geocodeLocationText(params.query.trim());
  }

  if (!location) {
    throw new Error('Could not resolve that geographical location.');
  }

  const [overview, placesResult] = await Promise.all([
    getDestinationOverview(location),
    fetchVerifiedPlacesForLocation(
      location.lat,
      location.lng,
      location.name,
      params.radiusMeters || 6000
    ),
  ]);

  const famousFoods = await getFamousFoodsForLocation(location, placesResult.restaurants);
  const community = findMatchingCommunityPosts(
    location,
    famousFoods.map((f) => f.englishName),
    params.viewerId,
    8
  );

  return {
    location,
    overview,
    famousFoods,
    restaurants: placesResult.restaurants,
    hotels: placesResult.hotels,
    foodDestinations: placesResult.destinations,
    communityPosts: community.posts,
    matchedCommunityCount: community.matchedCount,
    placesProvider: placesResult.placesProvider,
  };
}

// ==========================================
// 7. PLACE DETAIL (GOOGLE PLACES NEW / OSM)
// ==========================================
const DETAIL_FIELD_MASK = [
  'id',
  'displayName',
  'formattedAddress',
  'shortFormattedAddress',
  'location',
  'primaryType',
  'primaryTypeDisplayName',
  'types',
  'rating',
  'userRatingCount',
  'priceLevel',
  'currentOpeningHours',
  'regularOpeningHours',
  'nationalPhoneNumber',
  'internationalPhoneNumber',
  'websiteUri',
  'googleMapsUri',
  'googleMapsLinks',
  'photos',
  'reviews',
  'editorialSummary',
  'dineIn',
  'takeout',
  'delivery',
  'reservable',
  'servesVegetarianFood',
  'outdoorSeating',
].join(',');

export async function getPlaceDetailById(
  placeId: string,
  originLat?: number,
  originLng?: number
): Promise<PlaceDetailFull | null> {
  const cleanId = decodeURIComponent(placeId).trim();
  if (!cleanId) return null;

  // OpenStreetMap place detail
  if (cleanId.startsWith('osm:')) {
    const parts = cleanId.split(':');
    const osmType = parts[1];
    const osmNum = parts[2];
    if (!osmType || !osmNum) return null;

    const ql = `[out:json][timeout:10]; ${osmType}(${osmNum}); out center;`;
    const elements = await runOverpassQuery(ql);
    const el = elements[0];
    if (!el) return null;

    const tags = el.tags || {};
    const isHotel = Boolean(tags.tourism && ['hotel', 'guest_house', 'hostel', 'motel', 'resort'].includes(tags.tourism));
    const base = mapOsmElement(
      el,
      isHotel ? 'hotel' : 'restaurant',
      typeof originLat === 'number' ? originLat : el.lat || el.center?.lat || 0,
      typeof originLng === 'number' ? originLng : el.lon || el.center?.lon || 0
    );
    if (!base) return null;

    const amenities: string[] = [];
    if (tags.internet_access === 'wlan' || tags.internet_access === 'yes') amenities.push('Wi-Fi Available');
    if (tags.wheelchair === 'yes') amenities.push('Wheelchair Accessible');
    if (tags.outdoor_seating === 'yes') amenities.push('Outdoor Seating');
    if (tags['diet:vegetarian'] === 'yes' || tags['diet:vegetarian'] === 'only') amenities.push('Vegetarian Options');
    if (tags['diet:vegan'] === 'yes') amenities.push('Vegan Options');
    if (tags.air_conditioning === 'yes') amenities.push('Air Conditioning');
    if (tags.stars) amenities.push(`${tags.stars}-Star Rating`);

    return {
      ...base,
      photos: [],
      reviews: [],
      amenities,
      googleMapsLinks: {
        directionsUri: base.directionsUri,
      },
    };
  }

  // Google Places API (New) Place Details
  const mapsKey = getMapsApiKey();
  if (!mapsKey) return null;

  try {
    const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(cleanId)}?languageCode=en`;
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': mapsKey,
        'X-Goog-FieldMask': DETAIL_FIELD_MASK,
        'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
      },
      signal: AbortSignal.timeout(6500),
    });

    if (!resp.ok) return null;
    const p = await resp.json();
    const types: string[] = Array.isArray(p.types) ? p.types : [];
    const isHotel = types.some((t) =>
      ['lodging', 'hotel', 'resort_hotel', 'hostel', 'bed_and_breakfast', 'motel'].includes(t)
    );
    const section: DiscoveredPlace['section'] = isHotel
      ? 'hotel'
      : types.includes('tourist_attraction')
      ? 'destination'
      : 'restaurant';

    const lat = p.location?.latitude ?? 0;
    const lng = p.location?.longitude ?? 0;
    const dist =
      typeof originLat === 'number' && typeof originLng === 'number' && Number.isFinite(originLat) && Number.isFinite(originLng)
        ? haversineKm(originLat, originLng, lat, lng)
        : null;

    const base = mapGooglePlace(p, section, typeof originLat === 'number' ? originLat : lat, typeof originLng === 'number' ? originLng : lng);
    if (!base) return null;
    base.distanceKm = dist;

    const photos = (Array.isArray(p.photos) ? p.photos : []).slice(0, 6).map((ph: any) => ({
      url: normalizePhotoUrl(ph.name, 1000) || '',
      attributions: Array.isArray(ph.authorAttributions)
        ? ph.authorAttributions.map((a: any) => ({ displayName: a.displayName, uri: a.uri }))
        : [],
    })).filter((ph: any) => ph.url);

    const reviews = (Array.isArray(p.reviews) ? p.reviews : []).slice(0, 5).map((r: any) => ({
      authorName: r.authorAttribution?.displayName || 'Local Reviewer',
      authorPhotoUri: r.authorAttribution?.photoUri || undefined,
      rating: typeof r.rating === 'number' ? r.rating : null,
      relativeTime: r.relativePublishTimeDescription || '',
      text: r.text?.text || r.originalText?.text || '',
    })).filter((r: any) => r.text);

    const amenities: string[] = [];
    if (p.dineIn) amenities.push('Dine-In');
    if (p.takeout) amenities.push('Takeout');
    if (p.delivery) amenities.push('Delivery');
    if (p.reservable) amenities.push('Reservations');
    if (p.servesVegetarianFood) amenities.push('Vegetarian Friendly');
    if (p.outdoorSeating) amenities.push('Outdoor Seating');

    return {
      ...base,
      phone: p.internationalPhoneNumber || p.nationalPhoneNumber || base.phone,
      photos,
      reviews,
      amenities,
      googleMapsLinks: p.googleMapsLinks || {
        placeUri: base.googleMapsUri || undefined,
        directionsUri: base.directionsUri,
      },
    };
  } catch {
    return null;
  }
}

// ==========================================
// 8. FOOD DETAIL ENDPOINT
// ==========================================
export async function getFoodDetail(params: {
  name: string;
  country?: string;
  city?: string;
  lat?: number;
  lng?: number;
  viewerId?: string;
}) {
  const dishName = params.name.trim();
  const regionLabel = [params.city, params.country].filter(Boolean).join(', ') || 'Global Heritage';
  const cacheKey = `food_detail:v2:${slugify(dishName)}:${slugify(regionLabel)}`;

  let detail = await pgSync.getDiscoveryCache<any>(cacheKey);

  if (!detail) {
    const atlasMatch = findAtlasDishByName(dishName, params.country);
    const [wikiMedia, mealDbMatch, aiDetails] = await Promise.all([
      fetchFoodImageFromWikimedia(atlasMatch?.wikiTitle || dishName, params.country),
      fetchMealDbSingleDish(dishName),
      (async () => {
        if (atlasMatch) return null;
        const ai = getAiClient();
        if (!ai) return null;
        try {
          const prompt = `Provide an accurate cultural & culinary profile of the dish "${dishName}"${
            params.country ? ` associated with ${regionLabel}` : ''
          }.
Rules:
- Never fabricate restaurant names, ratings, or addresses.
- Return valid JSON only with keys:
  "englishName": string,
  "localName": string,
  "nativeScript": string,
  "originCountry": string,
  "originRegion": string,
  "dishType": string,
  "shortDescription": string,
  "culturalBackground": string,
  "keyIngredients": string[] (6-10 authentic ingredients),
  "preparationNotes": string,
  "howItsEaten": string,
  "bestPairedWith": string[]`;
          const resp = await Promise.race([
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: prompt,
              config: { responseMimeType: 'application/json', temperature: 0.25 },
            }),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
          ]);
          if (resp?.text) return JSON.parse(resp.text);
        } catch (err) {
          if (isGeminiQuotaError(err)) markGeminiCooldown(30);
          return null;
        }
        return null;
      })(),
    ]);

    const resolvedIngredients =
      Array.isArray(aiDetails?.keyIngredients) && aiDetails.keyIngredients.length > 0
        ? aiDetails.keyIngredients
        : atlasMatch?.keyIngredients?.length
        ? atlasMatch.keyIngredients
        : mealDbMatch?.ingredients || [];

    const resolvedImage = wikiMedia.imageUrl || mealDbMatch?.imageUrl || null;
    const resolvedImageSource = wikiMedia.imageUrl
      ? wikiMedia.imageSource
      : mealDbMatch?.imageUrl
      ? 'wikimedia_commons'
      : 'unavailable';

    detail = {
      slug: slugify(dishName),
      englishName: aiDetails?.englishName || atlasMatch?.englishName || dishName,
      localName: aiDetails?.localName || atlasMatch?.localName || dishName,
      nativeScript: aiDetails?.nativeScript || atlasMatch?.nativeScript || '',
      originCountry: aiDetails?.originCountry || atlasMatch?.originCountry || params.country || mealDbMatch?.area || 'International',
      originRegion: aiDetails?.originRegion || atlasMatch?.originRegion || params.city || params.country || 'Traditional',
      dishType: aiDetails?.dishType || atlasMatch?.dishType || mealDbMatch?.category || 'Traditional Dish',
      shortDescription:
        aiDetails?.shortDescription ||
        atlasMatch?.shortDescription ||
        (wikiMedia.wikiExtract ? wikiMedia.wikiExtract.split('. ').slice(0, 2).join('. ') + '.' : `Authentic culinary specialty: ${dishName}.`),
      culturalBackground:
        aiDetails?.culturalBackground ||
        (atlasMatch && wikiMedia.wikiExtract
          ? `${atlasMatch.culturalBackground}\n\n${wikiMedia.wikiExtract}`
          : atlasMatch?.culturalBackground ||
            wikiMedia.wikiExtract ||
            mealDbMatch?.instructions ||
            `${dishName} is a beloved cultural dish celebrated in ${regionLabel}.`),
      keyIngredients: resolvedIngredients,
      preparationNotes: aiDetails?.preparationNotes || atlasMatch?.preparationNotes || mealDbMatch?.instructions || '',
      howItsEaten: aiDetails?.howItsEaten || atlasMatch?.howItsEaten || '',
      bestPairedWith:
        Array.isArray(aiDetails?.bestPairedWith) && aiDetails.bestPairedWith.length > 0
          ? aiDetails.bestPairedWith
          : atlasMatch?.bestPairedWith || [],
      imageUrl: resolvedImage,
      imageSource: resolvedImageSource,
      descriptionSource: aiDetails
        ? 'ai_cultural_guide'
        : atlasMatch
        ? 'culinary_archive'
        : wikiMedia.wikiExtract
        ? 'wikipedia_summary'
        : 'culinary_archive',
    };

    await pgSync.setDiscoveryCache(cacheKey, 'food_detail', detail, {
      country: params.country || '',
      city: params.city || '',
      ttlHours: 168,
    });
  }

  // Real local places serving / matching this food
  const placeQuery = params.city || params.country
    ? `${dishName} restaurant in ${[params.city, params.country].filter(Boolean).join(', ')}`
    : `${dishName} restaurant`;

  const searchRes = await searchGooglePlacesByText(
    placeQuery,
    'restaurant',
    params.lat,
    params.lng,
    'restaurant',
    8
  );

  let whereToTry: DiscoveredPlace[] = searchRes.places;
  if (whereToTry.length === 0 && typeof params.lat === 'number' && typeof params.lng === 'number') {
    const osm = await fetchOsmNearbyPlaces(params.lat, params.lng, 7000);
    whereToTry = osm.restaurants.slice(0, 6);
  }

  const fakeLoc: GeoLocationInfo | null =
    typeof params.lat === 'number' && typeof params.lng === 'number'
      ? {
          name: regionLabel,
          city: params.city || '',
          region: '',
          country: params.country || '',
          countryCode: '',
          flag: '🌍',
          lat: params.lat,
          lng: params.lng,
          formattedAddress: regionLabel,
          source: 'fallback',
        }
      : null;

  const relatedPosts = findMatchingCommunityPosts(
    fakeLoc,
    [dishName, detail.localName].filter(Boolean),
    params.viewerId,
    6
  );

  return {
    food: detail,
    whereToTry,
    relatedPosts: relatedPosts.posts,
  };
}

// ==========================================
// 9. LOCATION-ADAPTIVE FEED
// ==========================================
export async function getLocationAdaptiveFeed(params: {
  lat?: number;
  lng?: number;
  city?: string;
  country?: string;
  countryCode?: string;
  tab?: string;
  category?: string;
  hashtag?: string;
  viewerId?: string;
}) {
  const tab = (params.tab || 'near_me').toLowerCase();

  let location: GeoLocationInfo | null = null;
  if (typeof params.lat === 'number' && typeof params.lng === 'number' && Number.isFinite(params.lat) && Number.isFinite(params.lng)) {
    location = await reverseGeocodeCoords(params.lat, params.lng);
  } else if (params.city || params.country) {
    location = await geocodeLocationText([params.city, params.country].filter(Boolean).join(', '));
  }

  // Filter community posts by category / hashtag and rank by geo proximity
  let rawPosts = db.getPosts().filter((p) => p.status === 'published');
  if (params.category && params.category.toLowerCase() !== 'all') {
    const cat = params.category.toLowerCase();
    rawPosts = rawPosts.filter((p) => p.category.toLowerCase() === cat);
  }
  if (params.hashtag) {
    const tag = params.hashtag.replace(/^#+/, '').toLowerCase();
    rawPosts = rawPosts.filter((p) => (p.hashtags || []).some((h) => h.toLowerCase() === tag));
  }

  const cityLow = (location?.city || params.city || '').toLowerCase();
  const countryLow = (location?.country || params.country || '').toLowerCase();

  const rankedPosts = rawPosts.map((p) => {
    let geoScore = 0;
    let distanceKm: number | null = null;
    if (location && typeof p.locationLat === 'number' && typeof p.locationLng === 'number') {
      distanceKm = haversineKm(location.lat, location.lng, p.locationLat, p.locationLng);
      if (distanceKm < 30) geoScore += 120;
      else if (distanceKm < 200) geoScore += 80;
      else if (distanceKm < 800) geoScore += 40;
    }
    const locStr = `${p.location || ''} ${p.locationCity || ''} ${p.locationCountry || ''}`.toLowerCase();
    if (cityLow && locStr.includes(cityLow)) geoScore += 70;
    if (countryLow && locStr.includes(countryLow)) geoScore += 50;

    return {
      ...db.enrichPost(p, params.viewerId),
      distanceKm,
      geoScore,
      isLocalMatch: geoScore >= 40,
    };
  });

  if (tab === 'trending_food') {
    rankedPosts.sort((a, b) => (b.likesCount ?? b.likes ?? 0) - (a.likesCount ?? a.likes ?? 0));
  } else if (tab === 'around_world') {
    rankedPosts.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } else {
    rankedPosts.sort((a, b) => {
      if (b.geoScore !== a.geoScore) return b.geoScore - a.geoScore;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }

  let famousFoods: FamousLocalFood[] = [];
  let restaurants: DiscoveredPlace[] = [];
  let hotels: DiscoveredPlace[] = [];
  let destinations: DiscoveredPlace[] = [];
  let placesProvider: string = 'none';

  if (location && tab !== 'around_world') {
    const placesData = await fetchVerifiedPlacesForLocation(location.lat, location.lng, location.name, 6500);
    restaurants = placesData.restaurants;
    hotels = placesData.hotels;
    destinations = placesData.destinations;
    placesProvider = placesData.placesProvider;

    if (['near_me', 'local_food', 'famous_dishes'].includes(tab)) {
      famousFoods = await getFamousFoodsForLocation(location, restaurants);
    }
  }

  return {
    location,
    tab,
    posts: rankedPosts,
    famousFoods,
    restaurants,
    hotels,
    foodDestinations: destinations,
    placesProvider,
  };
}

// ==========================================
// 10. NATURAL-LANGUAGE GLOBAL FOOD SEARCH
// ==========================================
function parseGlobalSearchQuery(rawQuery: string): {
  raw: string;
  intent: 'hotel' | 'restaurant' | 'food' | 'destination';
  subject: string;
  destinationText: string;
} {
  const q = rawQuery.trim();
  const low = q.toLowerCase();

  let intent: 'hotel' | 'restaurant' | 'food' | 'destination' = 'destination';
  if (/\b(hotel|hotels|stay|resort|hostel|lodging|accommodation)\b/i.test(low)) {
    intent = 'hotel';
  } else if (/\b(restaurant|restaurants|eatery|dining|cafe|cafes|bistro|ramen|sushi|momo|pizza|tacos|pad thai|curry|biryani|croissant)\b/i.test(low)) {
    intent = 'restaurant';
  } else if (/\b(famous food|local food|traditional food|dish|dishes|street food|specialty)\b/i.test(low)) {
    intent = 'food';
  }

  // Match patterns like "Best ramen in Tokyo", "Hotels near Kyoto Station", "Famous food in Kathmandu"
  const prepositionMatch = q.match(/^(.+?)\s+(?:in|near|at|around|of)\s+(.+)$/i);
  if (prepositionMatch) {
    const left = prepositionMatch[1]
      .replace(/^(best|top|famous|traditional|local|popular|authentic)\s+/i, '')
      .trim();
    const right = prepositionMatch[2].trim();
    return {
      raw: q,
      intent,
      subject: left,
      destinationText: right,
    };
  }

  return {
    raw: q,
    intent,
    subject: q.replace(/^(best|top|famous|traditional|local)\s+/i, '').trim(),
    destinationText: q,
  };
}

export async function executeGlobalSearch(params: {
  q: string;
  lat?: number;
  lng?: number;
  viewerId?: string;
}) {
  const parsed = parseGlobalSearchQuery(params.q);

  let targetLocation: GeoLocationInfo | null = null;
  if (parsed.destinationText) {
    targetLocation = await geocodeLocationText(parsed.destinationText);
  }
  if (!targetLocation && typeof params.lat === 'number' && typeof params.lng === 'number') {
    targetLocation = await reverseGeocodeCoords(params.lat, params.lng);
  }

  let restaurants: DiscoveredPlace[] = [];
  let hotels: DiscoveredPlace[] = [];
  let famousFoods: FamousLocalFood[] = [];
  let overview: DestinationOverview | null = null;

  if (targetLocation) {
    const [destOverview, searchPlaces] = await Promise.all([
      getDestinationOverview(targetLocation),
      (async () => {
        if (parsed.intent === 'hotel') {
          const hotelSearch = await searchGooglePlacesByText(
            parsed.raw,
            'hotel',
            targetLocation!.lat,
            targetLocation!.lng,
            undefined,
            12
          );
          const nearby = await fetchVerifiedPlacesForLocation(targetLocation!.lat, targetLocation!.lng, targetLocation!.name, 5000);
          return {
            restaurants: nearby.restaurants.slice(0, 6),
            hotels: deduplicatePlaces([...hotelSearch.places, ...nearby.hotels]),
          };
        }

        const textSearch = await searchGooglePlacesByText(
          parsed.subject !== parsed.destinationText
            ? `${parsed.subject} in ${targetLocation!.name}`
            : `restaurants in ${targetLocation!.name}`,
          'restaurant',
          targetLocation!.lat,
          targetLocation!.lng,
          undefined,
          12
        );
        const nearby = await fetchVerifiedPlacesForLocation(targetLocation!.lat, targetLocation!.lng, targetLocation!.name, 5000);
        return {
          restaurants: deduplicatePlaces([...textSearch.places, ...nearby.restaurants]),
          hotels: nearby.hotels,
        };
      })(),
    ]);

    overview = destOverview;
    restaurants = searchPlaces.restaurants;
    hotels = searchPlaces.hotels;
    famousFoods = await getFamousFoodsForLocation(targetLocation, restaurants);
  } else {
    // Pure dish/food query without resolved city
    const textSearch = await searchGooglePlacesByText(
      parsed.raw,
      parsed.intent === 'hotel' ? 'hotel' : 'restaurant',
      params.lat,
      params.lng,
      undefined,
      12
    );
    if (parsed.intent === 'hotel') {
      hotels = textSearch.places;
    } else {
      restaurants = textSearch.places;
    }
  }

  const community = findMatchingCommunityPosts(
    targetLocation,
    [parsed.subject, parsed.destinationText, ...params.q.split(/\s+/)],
    params.viewerId,
    12
  );

  return {
    query: params.q,
    parsed,
    destination: targetLocation,
    overview,
    famousFoods,
    restaurants,
    hotels,
    communityPosts: community.posts,
  };
}
