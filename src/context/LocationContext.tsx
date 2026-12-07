import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import { authService, discoveryService, GeoLocationInfo } from '../services/api';
import { useAuth, AppUser } from './AuthContext';
import {
  countryCodeToFlag,
  findCityMeta,
  findCountryMeta,
} from '../data/worldLocations';

const STORAGE_KEY = 'savoru_discovery_location_v2';

export type GpsStatus =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'dismissed'
  | 'unavailable'
  | 'timeout';

export type GpsErrorKey =
  | 'permissionDeclined'
  | 'unavailable'
  | 'timeout'
  | 'geocodeFailed'
  | null;

export const NEUTRAL_WORLD_LOCATION: GeoLocationInfo = {
  name: 'Worldwide',
  city: '',
  region: '',
  country: '',
  countryCode: '',
  flag: '🌍',
  lat: 35.6762,
  lng: 139.6503,
  formattedAddress: 'Worldwide',
  source: 'fallback',
};

export const DEFAULT_DISCOVERY_LOCATION: GeoLocationInfo = NEUTRAL_WORLD_LOCATION;

export const POPULAR_GLOBAL_DESTINATIONS: GeoLocationInfo[] = [
  {
    name: 'Tokyo, Japan',
    city: 'Tokyo',
    region: 'Kanto',
    country: 'Japan',
    countryCode: 'JP',
    flag: '🇯🇵',
    lat: 35.6762,
    lng: 139.6503,
    formattedAddress: 'Tokyo, Japan',
    source: 'fallback',
  },
  {
    name: 'Osaka, Japan',
    city: 'Osaka',
    region: 'Kansai',
    country: 'Japan',
    countryCode: 'JP',
    flag: '🇯🇵',
    lat: 34.6937,
    lng: 135.5023,
    formattedAddress: 'Osaka, Japan',
    source: 'fallback',
  },
  {
    name: 'Kyoto, Japan',
    city: 'Kyoto',
    region: 'Kansai',
    country: 'Japan',
    countryCode: 'JP',
    flag: '🇯🇵',
    lat: 35.0116,
    lng: 135.7681,
    formattedAddress: 'Kyoto, Japan',
    source: 'fallback',
  },
  {
    name: 'Bangkok, Thailand',
    city: 'Bangkok',
    region: 'Bangkok',
    country: 'Thailand',
    countryCode: 'TH',
    flag: '🇹🇭',
    lat: 13.7563,
    lng: 100.5018,
    formattedAddress: 'Bangkok, Thailand',
    source: 'fallback',
  },
  {
    name: 'Kathmandu, Nepal',
    city: 'Kathmandu',
    region: 'Bagmati',
    country: 'Nepal',
    countryCode: 'NP',
    flag: '🇳🇵',
    lat: 27.7172,
    lng: 85.324,
    formattedAddress: 'Kathmandu, Nepal',
    source: 'fallback',
  },
  {
    name: 'Paris, France',
    city: 'Paris',
    region: 'Île-de-France',
    country: 'France',
    countryCode: 'FR',
    flag: '🇫🇷',
    lat: 48.8566,
    lng: 2.3522,
    formattedAddress: 'Paris, France',
    source: 'fallback',
  },
  {
    name: 'Rome, Italy',
    city: 'Rome',
    region: 'Lazio',
    country: 'Italy',
    countryCode: 'IT',
    flag: '🇮🇹',
    lat: 41.9028,
    lng: 12.4964,
    formattedAddress: 'Rome, Italy',
    source: 'fallback',
  },
  {
    name: 'Seoul, South Korea',
    city: 'Seoul',
    region: 'Seoul',
    country: 'South Korea',
    countryCode: 'KR',
    flag: '🇰🇷',
    lat: 37.5665,
    lng: 126.978,
    formattedAddress: 'Seoul, South Korea',
    source: 'fallback',
  },
  {
    name: 'New York, United States',
    city: 'New York',
    region: 'New York',
    country: 'United States',
    countryCode: 'US',
    flag: '🇺🇸',
    lat: 40.7128,
    lng: -74.006,
    formattedAddress: 'New York, NY, USA',
    source: 'fallback',
  },
  {
    name: 'Istanbul, Türkiye',
    city: 'Istanbul',
    region: 'Istanbul',
    country: 'Türkiye',
    countryCode: 'TR',
    flag: '🇹🇷',
    lat: 41.0082,
    lng: 28.9784,
    formattedAddress: 'Istanbul, Türkiye',
    source: 'fallback',
  },
];

export interface ManualLocationInput {
  country?: string;
  countryCode?: string;
  flag?: string;
  city?: string;
}

interface StoredLocationPayload {
  location: GeoLocationInfo;
  hasUserLocation: boolean;
  manual: boolean;
  ownerUserId?: string | null;
}

interface LocationContextValue {
  discoveryLocation: GeoLocationInfo;
  physicalLocation: GeoLocationInfo | null;
  hasUserLocation: boolean;
  isManualOverride: boolean;
  locationSource: 'none' | 'manual' | 'gps' | 'profile';
  gpsLoading: boolean;
  gpsStatus: GpsStatus;
  gpsError: string | null;
  gpsErrorKey: GpsErrorKey;
  savingLocation: boolean;
  saveLocationSuccess: boolean;
  clearGpsNotice: () => void;
  setDiscoveryLocation: (loc: GeoLocationInfo, manual?: boolean, persistToProfile?: boolean) => void;
  setManualCountryCity: (input: ManualLocationInput) => Promise<GeoLocationInfo | null>;
  clearLocation: () => Promise<void>;
  selectLocationByQuery: (query: string) => Promise<GeoLocationInfo | null>;
  selectLocationByCoords: (lat: number, lng: number) => Promise<GeoLocationInfo | null>;
  requestGpsLocation: () => Promise<GeoLocationInfo | null>;
}

const LocationContext = createContext<LocationContextValue | undefined>(undefined);

function loadStoredLocation(currentUserId?: string | null): StoredLocationPayload {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        parsed?.location &&
        typeof parsed.location.lat === 'number' &&
        typeof parsed.location.lng === 'number' &&
        parsed?.hasUserLocation
      ) {
        if (parsed.ownerUserId && currentUserId && parsed.ownerUserId !== currentUserId) {
          return {
            location: NEUTRAL_WORLD_LOCATION,
            hasUserLocation: false,
            manual: false,
            ownerUserId: null,
          };
        }
        if (parsed.ownerUserId && !currentUserId) {
          return {
            location: NEUTRAL_WORLD_LOCATION,
            hasUserLocation: false,
            manual: false,
            ownerUserId: null,
          };
        }
        return {
          location: parsed.location,
          hasUserLocation: true,
          manual: Boolean(parsed.manual),
          ownerUserId: parsed.ownerUserId ?? null,
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    location: NEUTRAL_WORLD_LOCATION,
    hasUserLocation: false,
    manual: false,
    ownerUserId: null,
  };
}

export function buildLocationFromUserProfile(user: AppUser | null): GeoLocationInfo | null {
  if (!user) return null;
  const city = (user.city || '').trim();
  const rawCountryRaw = (user.country || '').trim();
  const rawCountry =
    rawCountryRaw.toLowerCase() === 'global' || rawCountryRaw.toLowerCase() === 'worldwide'
      ? ''
      : rawCountryRaw;
  const hasCoords =
    typeof user.locationLat === 'number' &&
    Number.isFinite(user.locationLat) &&
    typeof user.locationLng === 'number' &&
    Number.isFinite(user.locationLng);

  if (!city && !rawCountry && !hasCoords) {
    return null;
  }

  const countryMeta = findCountryMeta(user.locationCountryCode || rawCountry);
  const cityMeta = city ? findCityMeta(city, countryMeta?.code || rawCountry) : null;

  const country = countryMeta?.name || rawCountry || cityMeta?.country || '';
  const countryCode = (user.locationCountryCode || countryMeta?.code || cityMeta?.countryCode || '').toUpperCase();
  const flag = user.locationFlag || countryMeta?.flag || cityMeta?.flag || countryCodeToFlag(countryCode);

  const lat = hasCoords
    ? Number(user.locationLat)
    : cityMeta?.lat ?? countryMeta?.lat ?? NEUTRAL_WORLD_LOCATION.lat;
  const lng = hasCoords
    ? Number(user.locationLng)
    : cityMeta?.lng ?? countryMeta?.lng ?? NEUTRAL_WORLD_LOCATION.lng;

  const displayName = [city, country].filter(Boolean).join(', ') || 'Saved Location';

  return {
    name: displayName,
    city,
    region: (user.locationRegion || '').trim(),
    country,
    countryCode,
    flag,
    lat,
    lng,
    formattedAddress: displayName,
    source: 'fallback',
  };
}

export const LocationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token, setSession } = useAuth();

  const initial = loadStoredLocation(user?.id ?? null);
  const [discoveryLocation, setDiscoveryState] = useState<GeoLocationInfo>(initial.location);
  const [physicalLocation, setPhysicalLocation] = useState<GeoLocationInfo | null>(null);
  const [hasUserLocation, setHasUserLocation] = useState<boolean>(initial.hasUserLocation);
  const [isManualOverride, setIsManualOverride] = useState<boolean>(initial.manual);
  const [locationSource, setLocationSource] = useState<'none' | 'manual' | 'gps' | 'profile'>(
    initial.hasUserLocation ? (initial.manual ? 'manual' : 'gps') : 'none'
  );
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>('idle');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsErrorKey, setGpsErrorKey] = useState<GpsErrorKey>(null);
  const [savingLocation, setSavingLocation] = useState(false);
  const [saveLocationSuccess, setSaveLocationSuccess] = useState(false);

  const previousUserIdRef = useRef<string | null>(user?.id ?? null);
  const silentPermissionCheckedRef = useRef(false);
  const saveSuccessTimerRef = useRef<number | null>(null);

  const writeStorage = useCallback(
    (payload: StoredLocationPayload | null) => {
      try {
        if (!payload) {
          localStorage.removeItem(STORAGE_KEY);
        } else {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
        }
      } catch {
        // ignore storage quota errors
      }
    },
    []
  );

  const markSaveSuccess = useCallback(() => {
    setSaveLocationSuccess(true);
    if (saveSuccessTimerRef.current) window.clearTimeout(saveSuccessTimerRef.current);
    saveSuccessTimerRef.current = window.setTimeout(() => {
      setSaveLocationSuccess(false);
    }, 3000);
  }, []);

  const persistLocationToProfile = useCallback(
    async (loc: GeoLocationInfo | null, source: 'manual' | 'gps' | '') => {
      if (!token || !user) return;
      try {
        setSavingLocation(true);
        const res = await authService.updateProfile(
          loc
            ? {
                country: loc.country || '',
                city: loc.city || '',
                locationRegion: loc.region || '',
                locationCountryCode: loc.countryCode || '',
                locationFlag: loc.flag || '',
                locationLat: Number.isFinite(loc.lat) ? loc.lat : null,
                locationLng: Number.isFinite(loc.lng) ? loc.lng : null,
                locationSource: source,
              }
            : {
                country: '',
                city: '',
                locationRegion: '',
                locationCountryCode: '',
                locationFlag: '',
                locationLat: null,
                locationLng: null,
                locationSource: '',
              }
        );
        if (res.data?.user) {
          setSession(token, res.data.user);
        }
        markSaveSuccess();
      } catch {
        // Non-blocking: local selection still works even if network profile sync fails
      } finally {
        setSavingLocation(false);
      }
    },
    [token, user, setSession, markSaveSuccess]
  );

  const clearGpsNotice = useCallback(() => {
    setGpsError(null);
    setGpsErrorKey(null);
    setGpsStatus((prev) => (prev === 'granted' ? prev : 'idle'));
  }, []);

  const setDiscoveryLocation = useCallback(
    (loc: GeoLocationInfo, manual = true, saveToProfile = false) => {
      setDiscoveryState(loc);
      setHasUserLocation(true);
      setIsManualOverride(manual);
      setLocationSource(manual ? 'manual' : 'gps');
      setGpsError(null);
      setGpsErrorKey(null);
      if (manual) {
        setGpsStatus((prev) => (prev === 'granted' ? prev : 'idle'));
      }
      writeStorage({
        location: loc,
        hasUserLocation: true,
        manual,
        ownerUserId: user?.id ?? null,
      });
      if (saveToProfile && token && user) {
        void persistLocationToProfile(loc, manual ? 'manual' : 'gps');
      }
    },
    [writeStorage, user, token, persistLocationToProfile]
  );

  // Hydrate saved location for returning authenticated users & clear user-owned storage on logout
  useEffect(() => {
    const prevUserId = previousUserIdRef.current;
    const currentUserId = user?.id ?? null;

    if (currentUserId) {
      const profileLoc = buildLocationFromUserProfile(user);
      if (profileLoc) {
        const isManual = user?.locationSource !== 'gps';
        setDiscoveryState(profileLoc);
        setHasUserLocation(true);
        setIsManualOverride(isManual);
        setLocationSource(user?.locationSource === 'gps' ? 'gps' : 'profile');
        writeStorage({
          location: profileLoc,
          hasUserLocation: true,
          manual: isManual,
          ownerUserId: currentUserId,
        });
      } else if (prevUserId !== currentUserId) {
        // Signed in to an account with no saved location: carry guest manual selection if any, else keep optional/none
        const stored = loadStoredLocation(currentUserId);
        if (!stored.hasUserLocation) {
          setDiscoveryState(NEUTRAL_WORLD_LOCATION);
          setHasUserLocation(false);
          setIsManualOverride(false);
          setLocationSource('none');
        }
      }
    } else if (prevUserId && !currentUserId) {
      // Logged out cleanly
      setDiscoveryState(NEUTRAL_WORLD_LOCATION);
      setPhysicalLocation(null);
      setHasUserLocation(false);
      setIsManualOverride(false);
      setLocationSource('none');
      writeStorage(null);
    }

    previousUserIdRef.current = currentUserId;
  }, [
    user?.id,
    user?.country,
    user?.city,
    user?.locationLat,
    user?.locationLng,
    user?.locationSource,
    user?.locationFlag,
    user?.locationCountryCode,
    user?.locationRegion,
    writeStorage,
    user,
  ]);

  const setManualCountryCity = useCallback(
    async (input: ManualLocationInput): Promise<GeoLocationInfo | null> => {
      const cleanCity = (input.city || '').trim();
      const rawCountry = (input.country || '').trim();
      const countryMeta = findCountryMeta(input.countryCode || rawCountry);
      const cleanCountry = countryMeta?.name || rawCountry;
      const countryCode = (input.countryCode || countryMeta?.code || '').toUpperCase();
      const cityMeta = cleanCity ? findCityMeta(cleanCity, countryCode || cleanCountry) : null;

      if (!cleanCity && !cleanCountry) {
        return null;
      }

      const queryStr = [cleanCity, cleanCountry].filter(Boolean).join(', ');
      let geocoded: GeoLocationInfo | null = null;
      try {
        const res = await discoveryService.geocodeQuery(queryStr);
        geocoded = res.data?.location || null;
      } catch {
        geocoded = null;
      }

      const resolvedCountryCode =
        countryCode ||
        cityMeta?.countryCode ||
        geocoded?.countryCode ||
        '';
      const resolvedFlag =
        input.flag ||
        countryMeta?.flag ||
        cityMeta?.flag ||
        (cleanCountry ? geocoded?.flag : '') ||
        countryCodeToFlag(resolvedCountryCode);

      const lat =
        geocoded && Number.isFinite(geocoded.lat)
          ? geocoded.lat
          : cityMeta?.lat ?? countryMeta?.lat ?? NEUTRAL_WORLD_LOCATION.lat;
      const lng =
        geocoded && Number.isFinite(geocoded.lng)
          ? geocoded.lng
          : cityMeta?.lng ?? countryMeta?.lng ?? NEUTRAL_WORLD_LOCATION.lng;

      // Strictly respect independent selection:
      // - If user selected country-only, keep city empty.
      // - If user selected city-only, keep country empty (even if geocoder knows the country), unless they picked both.
      const finalCity = cleanCity;
      const finalCountry = cleanCountry;
      const displayName = [finalCity, finalCountry].filter(Boolean).join(', ');

      const loc: GeoLocationInfo = {
        name: displayName,
        city: finalCity,
        region: geocoded?.region || '',
        country: finalCountry,
        countryCode: resolvedCountryCode,
        flag: resolvedFlag || '🌍',
        lat,
        lng,
        formattedAddress: displayName,
        source: geocoded?.source || 'fallback',
      };

      setDiscoveryState(loc);
      setHasUserLocation(true);
      setIsManualOverride(true);
      setLocationSource('manual');
      setGpsStatus('idle');
      setGpsError(null);
      setGpsErrorKey(null);
      writeStorage({
        location: loc,
        hasUserLocation: true,
        manual: true,
        ownerUserId: user?.id ?? null,
      });

      if (token && user) {
        await persistLocationToProfile(loc, 'manual');
      } else {
        markSaveSuccess();
      }

      return loc;
    },
    [writeStorage, user, token, persistLocationToProfile, markSaveSuccess]
  );

  const clearLocation = useCallback(async () => {
    setDiscoveryState(NEUTRAL_WORLD_LOCATION);
    setHasUserLocation(false);
    setIsManualOverride(false);
    setLocationSource('none');
    setGpsError(null);
    setGpsErrorKey(null);
    setGpsStatus('idle');
    writeStorage(null);
    if (token && user) {
      await persistLocationToProfile(null, '');
    }
  }, [writeStorage, token, user, persistLocationToProfile]);

  const selectLocationByCoords = useCallback(
    async (lat: number, lng: number) => {
      try {
        const res = await discoveryService.geocodeCoords(lat, lng);
        const loc = res.data?.location;
        if (loc) {
          setDiscoveryLocation(loc, true, Boolean(token && user));
          return loc;
        }
      } catch {
        // ignore
      }
      return null;
    },
    [setDiscoveryLocation, token, user]
  );

  const selectLocationByQuery = useCallback(
    async (query: string) => {
      const clean = query.trim();
      if (!clean) return null;
      const res = await discoveryService.geocodeQuery(clean);
      const loc = res.data?.location;
      if (loc) {
        setDiscoveryLocation(loc, true, Boolean(token && user));
        return loc;
      }
      return null;
    },
    [setDiscoveryLocation, token, user]
  );

  const detectGpsInternal = useCallback(
    async (isExplicitUserAction: boolean): Promise<GeoLocationInfo | null> => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsStatus('unavailable');
        setGpsErrorKey('unavailable');
        setGpsError(
          'Location services are unavailable in this browser. You can select any city or country manually below.'
        );
        return null;
      }

      setGpsLoading(true);
      setGpsStatus('requesting');
      setGpsError(null);
      setGpsErrorKey(null);

      return new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            try {
              const { latitude, longitude } = pos.coords;
              const res = await discoveryService.geocodeCoords(latitude, longitude);
              const loc = res.data?.location || {
                name: `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`,
                city: '',
                region: '',
                country: '',
                countryCode: '',
                flag: '📍',
                lat: latitude,
                lng: longitude,
                formattedAddress: `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
                source: 'fallback' as const,
              };
              setPhysicalLocation(loc);
              setDiscoveryState(loc);
              setHasUserLocation(true);
              setIsManualOverride(false);
              setLocationSource('gps');
              setGpsStatus('granted');
              setGpsLoading(false);
              writeStorage({
                location: loc,
                hasUserLocation: true,
                manual: false,
                ownerUserId: user?.id ?? null,
              });
              if (isExplicitUserAction && token && user) {
                void persistLocationToProfile(loc, 'gps');
              }
              resolve(loc);
            } catch {
              setGpsLoading(false);
              setGpsStatus('unavailable');
              setGpsErrorKey('geocodeFailed');
              setGpsError(
                'Located GPS coordinates, but could not resolve city name. You can select a city or country manually below.'
              );
              resolve(null);
            }
          },
          async (err) => {
            setGpsLoading(false);

            if (err.code === err.PERMISSION_DENIED) {
              let nextStatus: GpsStatus = 'denied';
              try {
                if (navigator.permissions?.query) {
                  const perm = await navigator.permissions.query({
                    name: 'geolocation' as PermissionName,
                  });
                  if (perm.state === 'prompt') {
                    nextStatus = 'dismissed';
                  }
                }
              } catch {
                // ignore permissions API fallback
              }
              setGpsStatus(nextStatus);
              setGpsErrorKey('permissionDeclined');
              setGpsError(
                'Location permission was declined. You can select any city or country manually below.'
              );
            } else if (err.code === err.TIMEOUT) {
              setGpsStatus('timeout');
              setGpsErrorKey('timeout');
              setGpsError(
                'Location request timed out. You can try again or select any city or country manually below.'
              );
            } else {
              setGpsStatus('unavailable');
              setGpsErrorKey('unavailable');
              setGpsError(
                'Location services are currently unavailable. You can select any city or country manually below.'
              );
            }
            resolve(null);
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 180000 }
        );
      });
    },
    [writeStorage, user, token, persistLocationToProfile]
  );

  const requestGpsLocation = useCallback(() => {
    return detectGpsInternal(true);
  }, [detectGpsInternal]);

  // Only refresh silently once if permission is ALREADY granted and user does not have a manual/saved override
  useEffect(() => {
    if (silentPermissionCheckedRef.current) return;
    silentPermissionCheckedRef.current = true;

    if (isManualOverride || hasUserLocation || user?.locationSource === 'manual') return;
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((result) => {
          if (result.state === 'granted') {
            void detectGpsInternal(false);
          }
        })
        .catch(() => {});
    }
  }, [isManualOverride, hasUserLocation, user?.locationSource, detectGpsInternal]);

  return (
    <LocationContext.Provider
      value={{
        discoveryLocation,
        physicalLocation,
        hasUserLocation,
        isManualOverride,
        locationSource,
        gpsLoading,
        gpsStatus,
        gpsError,
        gpsErrorKey,
        savingLocation,
        saveLocationSuccess,
        clearGpsNotice,
        setDiscoveryLocation,
        setManualCountryCity,
        clearLocation,
        selectLocationByQuery,
        selectLocationByCoords,
        requestGpsLocation,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
};

export function useLocationContext() {
  const ctx = useContext(LocationContext);
  if (!ctx) {
    throw new Error('useLocationContext must be used inside LocationProvider');
  }
  return ctx;
}
