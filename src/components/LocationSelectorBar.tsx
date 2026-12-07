import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  MapPin,
  Navigation,
  Search,
  Globe,
  Loader2,
  X,
  ChevronDown,
  Compass,
  Info,
  Check,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  useLocationContext,
  POPULAR_GLOBAL_DESTINATIONS,
} from '../context/LocationContext';
import { discoveryService, GeoLocationInfo } from '../services/api';
import {
  findCountryMeta,
  getCitiesForCountry,
  searchWorldCountries,
  WorldCountryMeta,
} from '../data/worldLocations';

interface LocationSelectorBarProps {
  onLocationChanged?: (loc: GeoLocationInfo) => void;
  showExploreLink?: boolean;
  compact?: boolean;
  forceOpen?: boolean;
}

export default function LocationSelectorBar({
  onLocationChanged,
  showExploreLink = true,
  compact = false,
  forceOpen = false,
}: LocationSelectorBarProps) {
  const { t } = useTranslation();
  const {
    discoveryLocation,
    hasUserLocation,
    isManualOverride,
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
    requestGpsLocation,
  } = useLocationContext();

  const [isOpen, setIsOpen] = useState(forceOpen);
  const [selectedCountry, setSelectedCountry] = useState<string>(
    hasUserLocation ? discoveryLocation.country : ''
  );
  const [selectedCountryCode, setSelectedCountryCode] = useState<string>(
    hasUserLocation ? discoveryLocation.countryCode : ''
  );
  const [cityInput, setCityInput] = useState<string>(
    hasUserLocation ? discoveryLocation.city : ''
  );

  const [countryDropdownOpen, setCountryDropdownOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [cityDropdownOpen, setCityDropdownOpen] = useState(false);
  const [remoteCitySuggestions, setRemoteCitySuggestions] = useState<any[]>([]);
  const [applying, setApplying] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const countryDropdownRef = useRef<HTMLDivElement>(null);
  const cityDropdownRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<number | null>(null);

  // Sync draft form values when active location changes externally (e.g., login restore or preset)
  useEffect(() => {
    if (hasUserLocation) {
      setSelectedCountry(discoveryLocation.country || '');
      setSelectedCountryCode(discoveryLocation.countryCode || '');
      setCityInput(discoveryLocation.city || '');
    } else {
      setSelectedCountry('');
      setSelectedCountryCode('');
      setCityInput('');
    }
  }, [
    hasUserLocation,
    discoveryLocation.country,
    discoveryLocation.countryCode,
    discoveryLocation.city,
  ]);

  // Automatically open manual selector when permission is declined, dismissed, or unavailable
  useEffect(() => {
    if (
      gpsStatus === 'denied' ||
      gpsStatus === 'dismissed' ||
      gpsStatus === 'unavailable' ||
      gpsStatus === 'timeout'
    ) {
      setIsOpen(true);
    }
  }, [gpsStatus]);

  // Close dropdown menus when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        countryDropdownRef.current &&
        !countryDropdownRef.current.contains(e.target as Node)
      ) {
        setCountryDropdownOpen(false);
      }
      if (
        cityDropdownRef.current &&
        !cityDropdownRef.current.contains(e.target as Node)
      ) {
        setCityDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced autocomplete suggestions for city input
  useEffect(() => {
    if (!isOpen || !cityDropdownOpen) return;
    const trimmedCity = cityInput.trim();
    if (trimmedCity.length < 2) {
      setRemoteCitySuggestions([]);
      return;
    }

    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    const controller = new AbortController();

    debounceRef.current = window.setTimeout(async () => {
      try {
        const query = selectedCountry
          ? `${trimmedCity}, ${selectedCountry}`
          : trimmedCity;
        const countryMeta = findCountryMeta(selectedCountryCode || selectedCountry);
        const res = await discoveryService.autocomplete(
          query,
          countryMeta?.lat ?? discoveryLocation.lat,
          countryMeta?.lng ?? discoveryLocation.lng,
          controller.signal
        );
        setRemoteCitySuggestions(res.data?.suggestions || []);
      } catch {
        // ignore abort
      }
    }, 260);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      controller.abort();
    };
  }, [
    cityInput,
    selectedCountry,
    selectedCountryCode,
    isOpen,
    cityDropdownOpen,
    discoveryLocation.lat,
    discoveryLocation.lng,
  ]);

  const filteredCountries = useMemo(
    () => searchWorldCountries(countrySearch),
    [countrySearch]
  );

  const localCityOptions = useMemo(
    () => getCitiesForCountry(selectedCountryCode || selectedCountry, cityInput),
    [selectedCountryCode, selectedCountry, cityInput]
  );

  const selectedCountryMeta = useMemo(
    () => findCountryMeta(selectedCountryCode || selectedCountry),
    [selectedCountryCode, selectedCountry]
  );

  const friendlyGpsMessage = useMemo(() => {
    if (!gpsError && !gpsErrorKey) {
      return null;
    }
    if (gpsErrorKey === 'permissionDeclined' || gpsStatus === 'denied' || gpsStatus === 'dismissed') {
      return t(
        'location.permissionDeclined',
        'Location permission was declined. You can select any city or country manually below.'
      );
    }
    if (gpsErrorKey === 'timeout' || gpsStatus === 'timeout') {
      return t(
        'location.gpsTimeout',
        'Location request timed out. You can try again or select any city or country manually below.'
      );
    }
    if (gpsErrorKey === 'unavailable' || gpsStatus === 'unavailable') {
      return t(
        'location.gpsUnavailable',
        'Location services are currently unavailable. You can select any city or country manually below.'
      );
    }
    return gpsError;
  }, [gpsError, gpsErrorKey, gpsStatus, t]);

  const handleSelectCountry = (country: WorldCountryMeta | null) => {
    if (!country) {
      setSelectedCountry('');
      setSelectedCountryCode('');
    } else {
      setSelectedCountry(country.name);
      setSelectedCountryCode(country.code);
    }
    setCountrySearch('');
    setCountryDropdownOpen(false);
    setLookupError(null);
  };

  const handleSaveManualLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCity = cityInput.trim();
    const cleanCountry = selectedCountry.trim();
    if (!cleanCity && !cleanCountry) {
      setLookupError(
        t(
          'location.selectCountryOrCityError',
          'Please select a country, enter a city, or clear your location.'
        )
      );
      return;
    }

    try {
      setApplying(true);
      setLookupError(null);
      const loc = await setManualCountryCity({
        country: cleanCountry,
        countryCode: selectedCountryCode,
        flag: selectedCountryMeta?.flag,
        city: cleanCity,
      });
      if (loc) {
        onLocationChanged?.(loc);
        setIsOpen(false);
      } else {
        setLookupError(
          t('location.lookupFailed', 'Could not resolve that location. Please try another city or country.')
        );
      }
    } catch {
      setLookupError(
        t('location.lookupFailed', 'Could not resolve that location. Please try another city or country.')
      );
    } finally {
      setApplying(false);
    }
  };

  const handlePickPreset = (preset: GeoLocationInfo) => {
    setDiscoveryLocation(preset, true, true);
    onLocationChanged?.(preset);
    setIsOpen(false);
    setLookupError(null);
  };

  const handleDetectGps = async () => {
    const loc = await requestGpsLocation();
    if (loc) {
      onLocationChanged?.(loc);
      setIsOpen(false);
    }
  };

  const handleClearLocation = async () => {
    await clearLocation();
    setSelectedCountry('');
    setSelectedCountryCode('');
    setCityInput('');
    setLookupError(null);
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-3 sm:p-4 space-y-3">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200/70 flex items-center justify-center text-xl flex-shrink-0">
            {hasUserLocation ? discoveryLocation.flag || '🌍' : '🌍'}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                  !hasUserLocation
                    ? 'text-gray-700 bg-gray-100 border-gray-200'
                    : isManualOverride
                    ? 'text-amber-900 bg-amber-50 border-amber-200/80'
                    : 'text-emerald-800 bg-emerald-50 border-emerald-200/70'
                }`}
              >
                {!hasUserLocation
                  ? t('location.optionalBadge', 'Location Optional')
                  : isManualOverride
                  ? t('location.manualMode', 'Manual')
                  : gpsStatus === 'granted'
                  ? t('location.gpsActive', 'GPS Active')
                  : t('location.activeLocation', 'Active Discovery Location')}
              </span>
              {hasUserLocation && discoveryLocation.country && discoveryLocation.city && (
                <span className="text-[11px] font-semibold text-gray-500">
                  {discoveryLocation.country}
                </span>
              )}
              {saveLocationSuccess && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                  <Check size={12} /> {t('location.locationSaved', 'Location saved')}
                </span>
              )}
            </div>
            <h3 className="font-black text-sm sm:text-base text-gray-900 truncate">
              {hasUserLocation
                ? discoveryLocation.name
                : t('location.globalOptionalTitle', 'Worldwide Discovery')}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleDetectGps}
            disabled={gpsLoading}
            className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 transition"
          >
            {gpsLoading ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Navigation size={13} />
            )}
            <span>
              {gpsLoading
                ? t('location.detectingGps', 'Detecting GPS...')
                : t('location.useMyCurrentLocation', 'Use My Current Location')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsOpen((v) => !v)}
            aria-expanded={isOpen}
            className="px-3 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold flex items-center gap-1.5 transition"
          >
            <Globe size={13} />
            <span>
              {hasUserLocation
                ? t('location.changeLocation', 'Change Location')
                : t('location.selectLocation', 'Select Location')}
            </span>
            <ChevronDown
              size={13}
              className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {showExploreLink && (
            <Link
              to={
                hasUserLocation
                  ? `/explore?lat=${discoveryLocation.lat}&lng=${discoveryLocation.lng}&name=${encodeURIComponent(
                      discoveryLocation.name
                    )}`
                  : '/explore'
              }
              className="px-3 py-2 rounded-xl bg-[var(--color-brand-primary)] hover:bg-[#122a24] text-white text-xs font-bold flex items-center gap-1.5 transition"
            >
              <Compass size={13} />
              <span>{t('location.exploreMap', 'Explore Map')}</span>
            </Link>
          )}
        </div>
      </div>

      {/* Friendly Non-Blocking Permission / GPS Notice */}
      {friendlyGpsMessage && (
        <div
          role="status"
          className="flex items-start justify-between gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5"
        >
          <div className="flex items-start gap-2 min-w-0">
            <Info size={15} className="flex-shrink-0 mt-0.5 text-amber-600" />
            <span className="font-medium leading-relaxed break-words">{friendlyGpsMessage}</span>
          </div>
          <button
            type="button"
            onClick={clearGpsNotice}
            aria-label={t('common.close', 'Close')}
            className="text-amber-700 hover:text-amber-950 p-0.5 flex-shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Manual Country + City Selector Panel */}
      {isOpen && (
        <form
          onSubmit={handleSaveManualLocation}
          className="pt-3 border-t border-gray-100 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Searchable Country Dropdown */}
            <div ref={countryDropdownRef} className="relative space-y-1">
              <label className="block text-[11px] font-bold text-gray-600">
                {t('location.countryLabel', 'Country (Optional)')}
              </label>
              <div className="relative flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setCountryDropdownOpen((v) => !v);
                    setCityDropdownOpen(false);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-xs bg-gray-50 hover:bg-gray-100/80 border border-gray-200 flex items-center justify-between gap-2 text-left transition"
                >
                  <span className={`flex items-center gap-2 min-w-0 ${selectedCountry ? 'pe-6' : ''}`}>
                    <span className="text-sm leading-none">
                      {selectedCountryMeta?.flag || '🌐'}
                    </span>
                    <span
                      className={`truncate ${
                        selectedCountry ? 'font-bold text-gray-900' : 'text-gray-400'
                      }`}
                    >
                      {selectedCountry || t('location.selectCountryPlaceholder', 'Select any country...')}
                    </span>
                  </span>
                  <ChevronDown size={14} className="text-gray-400 flex-shrink-0" />
                </button>
                {selectedCountry && (
                  <button
                    type="button"
                    onClick={() => handleSelectCountry(null)}
                    aria-label={t('location.clearCountry', 'Clear country')}
                    className="absolute end-8 p-1 text-gray-400 hover:text-gray-700"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {countryDropdownOpen && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white rounded-2xl border border-gray-200 shadow-xl overflow-hidden">
                  <div className="p-2 border-b border-gray-100 bg-gray-50/80">
                    <div className="relative">
                      <Search
                        size={13}
                        className="absolute start-2.5 top-1/2 -translate-y-1/2 text-gray-400"
                      />
                      <input
                        type="text"
                        value={countrySearch}
                        onChange={(e) => setCountrySearch(e.target.value)}
                        placeholder={t('location.searchCountryPlaceholder', 'Search countries...')}
                        autoFocus
                        className="w-full ps-8 pe-3 py-1.5 rounded-lg text-xs bg-white border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20"
                      />
                    </div>
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-gray-100">
                    <button
                      type="button"
                      onClick={() => handleSelectCountry(null)}
                      className="w-full text-left px-3 py-2 text-xs text-gray-500 hover:bg-gray-50 flex items-center gap-2"
                    >
                      <span>🌍</span>
                      <span>{t('location.anyCountryOption', 'Any / No country selected')}</span>
                    </button>
                    {filteredCountries.length === 0 ? (
                      <div className="px-3 py-4 text-center text-xs text-gray-400">
                        {t('common.noResults', 'No results found')}
                      </div>
                    ) : (
                      filteredCountries.map((country) => {
                        const active =
                          country.code === selectedCountryCode ||
                          country.name.toLowerCase() === selectedCountry.toLowerCase();
                        return (
                          <button
                            key={country.code}
                            type="button"
                            onClick={() => handleSelectCountry(country)}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition ${
                              active
                                ? 'bg-emerald-50 text-emerald-900 font-bold'
                                : 'hover:bg-amber-50/60 text-gray-800'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span>{country.flag}</span>
                              <span className="truncate">{country.name}</span>
                            </span>
                            {active && <Check size={13} className="text-emerald-700 flex-shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Searchable City Input + Dropdown */}
            <div ref={cityDropdownRef} className="relative space-y-1">
              <label className="block text-[11px] font-bold text-gray-600">
                {t('location.cityLabel', 'City (Optional)')}
              </label>
              <div className="relative">
                <MapPin
                  size={14}
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  type="text"
                  value={cityInput}
                  onFocus={() => {
                    setCityDropdownOpen(true);
                    setCountryDropdownOpen(false);
                  }}
                  onChange={(e) => {
                    setCityInput(e.target.value);
                    setCityDropdownOpen(true);
                    setLookupError(null);
                  }}
                  placeholder={
                    selectedCountry
                      ? t('location.cityInCountryPlaceholder', {
                          country: selectedCountry,
                          defaultValue: `Enter or pick a city in ${selectedCountry}...`,
                        })
                      : t('location.selectCityPlaceholder', 'Enter or search any city...')
                  }
                  className="w-full ps-9 pe-8 py-2.5 rounded-xl text-xs bg-gray-50 border border-gray-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20"
                />
                {cityInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setCityInput('');
                      setRemoteCitySuggestions([]);
                    }}
                    aria-label={t('location.clearCity', 'Clear city')}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {cityDropdownOpen &&
                (localCityOptions.length > 0 || remoteCitySuggestions.length > 0) && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white rounded-2xl border border-gray-200 shadow-xl max-h-56 overflow-y-auto divide-y divide-gray-100">
                    {localCityOptions.map((item) => (
                      <button
                        key={`${item.countryCode}-${item.city}`}
                        type="button"
                        onClick={() => {
                          setCityInput(item.city);
                          if (!selectedCountry) {
                            setSelectedCountry(item.country);
                            setSelectedCountryCode(item.countryCode);
                          }
                          setCityDropdownOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-amber-50/60 flex items-center justify-between gap-2 transition"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span>{item.flag}</span>
                          <span className="font-bold text-gray-900 truncate">
                            {item.city}
                          </span>
                        </span>
                        <span className="text-[11px] text-gray-500 flex-shrink-0">
                          {item.country}
                        </span>
                      </button>
                    ))}
                    {remoteCitySuggestions.map((item, idx) => (
                      <button
                        key={`remote-${item.label}-${idx}`}
                        type="button"
                        onClick={() => {
                          setCityInput(item.primaryText || item.label);
                          setCityDropdownOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-gray-50 flex items-center gap-2"
                      >
                        <MapPin
                          size={12}
                          className="text-[var(--color-brand-primary)] flex-shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-gray-900 truncate">
                            {item.primaryText}
                          </div>
                          {item.secondaryText && (
                            <div className="text-[11px] text-gray-500 truncate">
                              {item.secondaryText}
                            </div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
            </div>
          </div>

          {lookupError && (
            <p className="text-xs text-rose-600 font-medium">{lookupError}</p>
          )}

          {/* Submit & Clear Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={applying || savingLocation || (!cityInput.trim() && !selectedCountry.trim())}
                className="px-4 py-2 rounded-xl bg-[var(--color-brand-primary)] hover:bg-[#122a24] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition"
              >
                {applying || savingLocation ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Check size={13} />
                )}
                <span>{t('location.saveLocation', 'Save Location')}</span>
              </button>

              {hasUserLocation && (
                <button
                  type="button"
                  onClick={handleClearLocation}
                  className="px-3 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <Trash2 size={12} />
                  <span>{t('location.clearLocation', 'Clear Location')}</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-xs font-semibold text-gray-500 hover:text-gray-800 px-2 py-1"
            >
              {t('common.close', 'Close')}
            </button>
          </div>

          {/* Popular Global Quick Picks */}
          {!compact && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                {t('location.popularDestinations', 'Popular Global Destinations')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {POPULAR_GLOBAL_DESTINATIONS.map((preset) => {
                  const active =
                    hasUserLocation &&
                    preset.city.toLowerCase() === discoveryLocation.city.toLowerCase() &&
                    preset.country.toLowerCase() === discoveryLocation.country.toLowerCase();
                  return (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => handlePickPreset(preset)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition ${
                        active
                          ? 'bg-[var(--color-brand-primary)] text-white border-[var(--color-brand-primary)]'
                          : 'bg-gray-50 hover:bg-amber-50 text-gray-700 border-gray-200'
                      }`}
                    >
                      <span>{preset.flag}</span>
                      <span>{preset.city}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
