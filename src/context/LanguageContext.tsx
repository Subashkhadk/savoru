import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import i18n, {
  LANGUAGE_OPTIONS,
  COUNTRY_TO_LANGUAGE,
  LanguageOption,
  detectBrowserLanguage,
  getLanguageMeta,
  normalizeLanguageCode,
} from '../i18n';
import { useAuth, AppUser } from './AuthContext';
import { useLocationContext } from './LocationContext';
import { authService } from '../services/api';

const STORAGE_LANG_KEY = 'savoru_language_pref';
const STORAGE_EXPLICIT_KEY = 'savoru_language_explicit';
const STORAGE_EXPLICIT_OWNER_KEY = 'savoru_language_explicit_owner';
const getUserManualOverrideKey = (userId: string) => `savoru_language_manual_override_${userId}`;
const getUserFirstLoginCheckedKey = (userId: string) => `savoru_first_login_lang_checked_${userId}`;

function safeStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

interface LanguageContextValue {
  language: string;
  languageMeta: LanguageOption;
  isRtl: boolean;
  detectionSource: 'user_account' | 'saved_guest' | 'browser_locale' | 'gps_region' | 'fallback';
  suggestedLanguage: LanguageOption | null;
  suggestedFromBrowserTag: string | null;
  acceptSuggestedLanguage: () => Promise<void>;
  dismissSuggestedLanguage: (options?: { revertToAccountDefault?: boolean }) => void;
  setLanguage: (code: string, options?: { persistToAccount?: boolean }) => Promise<void>;
  resolveLanguageOption: (rawCode: string) => LanguageOption | null;
  formatDate: (date: string | number | Date, options?: Intl.DateTimeFormatOptions) => string;
  formatDateTime: (date: string | number | Date) => string;
  formatNumber: (num: number) => string;
  formatCurrency: (amount: number, currency?: string) => string;
  supportedLanguages: LanguageOption[];
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

function getSavedGuestLanguage(): string | null {
  const isExplicit = safeStorageGet(STORAGE_EXPLICIT_KEY) === '1';
  const owner = safeStorageGet(STORAGE_EXPLICIT_OWNER_KEY);
  const raw = safeStorageGet(STORAGE_LANG_KEY);
  if (!raw || !isExplicit) return null;
  if (owner && owner !== 'guest') return null;
  return normalizeLanguageCode(raw);
}

function resolveUserManualOverride(user: AppUser): {
  hasOverride: boolean;
  overrideCode: string | null;
} {
  const perUserManual = safeStorageGet(getUserManualOverrideKey(user.id)) === '1';
  const accountPref = user.preferredLanguage ? normalizeLanguageCode(user.preferredLanguage) : null;
  const hasAccountOverride = Boolean(accountPref && accountPref !== 'en');

  if (perUserManual || hasAccountOverride) {
    const localSaved = safeStorageGet(STORAGE_LANG_KEY);
    const localOwner = safeStorageGet(STORAGE_EXPLICIT_OWNER_KEY);
    const localCode =
      localOwner === user.id && localSaved ? normalizeLanguageCode(localSaved) : null;
    return {
      hasOverride: true,
      overrideCode: accountPref || localCode || 'en',
    };
  }

  return { hasOverride: false, overrideCode: accountPref };
}

/**
 * Checks `navigator.language` on a user's first login to suggest an initial language setting,
 * while strictly respecting any saved manual override in the user's settings.
 */
export function useFirstLoginLanguageSuggestion(params: {
  user: AppUser | null;
  onApplySuggestedInitial: (code: string) => void;
  onRespectSavedOverride: (code: string) => void;
}) {
  const { user, onApplySuggestedInitial, onRespectSavedOverride } = params;
  const [suggestedLanguage, setSuggestedLanguage] = useState<LanguageOption | null>(null);
  const [suggestedFromBrowserTag, setSuggestedFromBrowserTag] = useState<string | null>(null);

  const onApplyRef = useRef(onApplySuggestedInitial);
  onApplyRef.current = onApplySuggestedInitial;
  const onRespectRef = useRef(onRespectSavedOverride);
  onRespectRef.current = onRespectSavedOverride;

  useEffect(() => {
    if (!user?.id) {
      setSuggestedLanguage(null);
      setSuggestedFromBrowserTag(null);
      return;
    }

    // 1. Always respect a saved manual override in user settings (local or Cloud SQL account preference)
    const { hasOverride, overrideCode } = resolveUserManualOverride(user);
    if (hasOverride) {
      safeStorageSet(getUserFirstLoginCheckedKey(user.id), '1');
      setSuggestedLanguage(null);
      setSuggestedFromBrowserTag(null);
      if (overrideCode) {
        onRespectRef.current(overrideCode);
      }
      return;
    }

    // 2. If user explicitly picked a language in guest settings right before logging in, respect it
    const preLoginGuestOverride = getSavedGuestLanguage();
    if (preLoginGuestOverride) {
      safeStorageSet(getUserManualOverrideKey(user.id), '1');
      safeStorageSet(STORAGE_EXPLICIT_OWNER_KEY, user.id);
      safeStorageSet(getUserFirstLoginCheckedKey(user.id), '1');
      setSuggestedLanguage(null);
      setSuggestedFromBrowserTag(null);
      onRespectRef.current(preLoginGuestOverride);
      return;
    }

    // 3. On first login (no saved manual override), check browser's navigator.language to suggest initial language
    const alreadyCheckedFirstLogin = safeStorageGet(getUserFirstLoginCheckedKey(user.id)) === '1';
    if (alreadyCheckedFirstLogin) {
      return;
    }

    safeStorageSet(getUserFirstLoginCheckedKey(user.id), '1');

    if (typeof navigator === 'undefined') return;
    const rawNavigatorLang = navigator.language || detectBrowserLanguage() || '';
    const browserSuggested = normalizeLanguageCode(rawNavigatorLang);
    if (!browserSuggested) return;

    const accountDefault = user.preferredLanguage ? normalizeLanguageCode(user.preferredLanguage) : 'en';
    onApplyRef.current(browserSuggested);

    if (browserSuggested !== (accountDefault || 'en')) {
      setSuggestedLanguage(getLanguageMeta(browserSuggested));
      setSuggestedFromBrowserTag(rawNavigatorLang || browserSuggested);
    } else {
      setSuggestedLanguage(null);
      setSuggestedFromBrowserTag(null);
    }
  }, [user?.id, user?.preferredLanguage]);

  const clearSuggestion = useCallback(() => {
    setSuggestedLanguage(null);
    setSuggestedFromBrowserTag(null);
  }, []);

  return {
    suggestedLanguage,
    suggestedFromBrowserTag,
    clearSuggestion,
  };
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token, setSession } = useAuth();
  const { physicalLocation } = useLocationContext();
  const explicitSelectionRef = useRef<boolean>(Boolean(getSavedGuestLanguage()));

  const resolveInitialLanguage = (): {
    code: string;
    source: LanguageContextValue['detectionSource'];
  } => {
    // 1. Saved explicit user/guest preference
    if (user?.id) {
      const { hasOverride, overrideCode } = resolveUserManualOverride(user);
      if (hasOverride && overrideCode) {
        return { code: overrideCode, source: 'user_account' };
      }
    }
    const explicitGuest = getSavedGuestLanguage();
    if (explicitGuest) {
      return { code: explicitGuest, source: user ? 'user_account' : 'saved_guest' };
    }

    // 2. Browser / device locale (navigator.language)
    const browserLang =
      (typeof navigator !== 'undefined' && navigator.language
        ? normalizeLanguageCode(navigator.language)
        : null) || detectBrowserLanguage();
    if (browserLang) {
      return { code: browserLang, source: 'browser_locale' };
    }

    // 3. Initial first-visit physical GPS location country fallback
    const cc = physicalLocation?.countryCode?.toUpperCase();
    if (cc && COUNTRY_TO_LANGUAGE[cc]) {
      return { code: COUNTRY_TO_LANGUAGE[cc], source: 'gps_region' };
    }

    // 4. Fallback to English
    return { code: 'en', source: 'fallback' };
  };

  const initial = resolveInitialLanguage();
  const [language, setLanguageState] = useState<string>(initial.code);
  const [detectionSource, setDetectionSource] = useState<LanguageContextValue['detectionSource']>(initial.source);

  const handleApplySuggestedInitial = useCallback((suggestedCode: string) => {
    setLanguageState(suggestedCode);
    setDetectionSource('browser_locale');
  }, []);

  const handleRespectSavedOverride = useCallback((overrideCode: string) => {
    explicitSelectionRef.current = true;
    setLanguageState(overrideCode);
    setDetectionSource('user_account');
    safeStorageSet(STORAGE_LANG_KEY, overrideCode);
    safeStorageSet(STORAGE_EXPLICIT_KEY, '1');
    if (user?.id) {
      safeStorageSet(STORAGE_EXPLICIT_OWNER_KEY, user.id);
    }
  }, [user?.id]);

  // First-login navigator.language suggestion hook (respecting saved manual override)
  const { suggestedLanguage, suggestedFromBrowserTag, clearSuggestion } = useFirstLoginLanguageSuggestion({
    user,
    onApplySuggestedInitial: handleApplySuggestedInitial,
    onRespectSavedOverride: handleRespectSavedOverride,
  });

  // Apply physical GPS regional language ONLY when no explicit choice and no matched browser locale exist
  useEffect(() => {
    if (explicitSelectionRef.current || getSavedGuestLanguage()) return;
    if (user?.id && resolveUserManualOverride(user).hasOverride) return;
    if ((typeof navigator !== 'undefined' && navigator.language && normalizeLanguageCode(navigator.language)) || detectBrowserLanguage()) {
      return;
    }
    const cc = physicalLocation?.countryCode?.toUpperCase();
    if (cc && COUNTRY_TO_LANGUAGE[cc]) {
      setLanguageState(COUNTRY_TO_LANGUAGE[cc]);
      setDetectionSource('gps_region');
    }
  }, [physicalLocation?.countryCode, user]);

  const languageMeta = useMemo(() => getLanguageMeta(language), [language]);
  const isRtl = languageMeta.dir === 'rtl';

  // Keep i18n, <html dir>, and <html lang> synchronized immediately on language change
  useEffect(() => {
    if (i18n.language !== language) {
      void i18n.changeLanguage(language);
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
      document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    }
  }, [language, isRtl]);

  const setLanguage = useCallback(
    async (rawCode: string, options?: { persistToAccount?: boolean }) => {
      const normalized = normalizeLanguageCode(rawCode) || 'en';
      explicitSelectionRef.current = true;
      setLanguageState(normalized);
      setDetectionSource(user ? 'user_account' : 'saved_guest');
      clearSuggestion();

      safeStorageSet(STORAGE_LANG_KEY, normalized);
      safeStorageSet(STORAGE_EXPLICIT_KEY, '1');
      safeStorageSet(STORAGE_EXPLICIT_OWNER_KEY, user?.id || 'guest');
      if (user?.id) {
        safeStorageSet(getUserManualOverrideKey(user.id), '1');
        safeStorageSet(getUserFirstLoginCheckedKey(user.id), '1');
      }

      if (options?.persistToAccount !== false && token && user) {
        try {
          const res = await authService.updateMyLanguage(normalized);
          if (res.data?.user) {
            setSession(token, res.data.user);
          }
        } catch (err) {
          console.error('[Language] Failed to sync preferredLanguage to account:', err);
        }
      }
    },
    [token, user, setSession, clearSuggestion]
  );

  const acceptSuggestedLanguage = useCallback(async () => {
    if (!suggestedLanguage) return;
    await setLanguage(suggestedLanguage.code, { persistToAccount: true });
  }, [suggestedLanguage, setLanguage]);

  const dismissSuggestedLanguage = useCallback(
    (options?: { revertToAccountDefault?: boolean }) => {
      if (user?.id) {
        safeStorageSet(getUserFirstLoginCheckedKey(user.id), '1');
      }
      if (options?.revertToAccountDefault) {
        const accountCode = (user?.preferredLanguage && normalizeLanguageCode(user.preferredLanguage)) || 'en';
        setLanguageState(accountCode);
        setDetectionSource(user ? 'user_account' : 'fallback');
      }
      clearSuggestion();
    },
    [user, clearSuggestion]
  );

  const resolveLanguageOption = useCallback((rawCode: string): LanguageOption | null => {
    const normalized = normalizeLanguageCode(rawCode);
    if (!normalized) return null;
    return getLanguageMeta(normalized);
  }, []);

  const formatDate = useCallback(
    (date: string | number | Date, options?: Intl.DateTimeFormatOptions) => {
      try {
        const d = date instanceof Date ? date : new Date(date);
        if (Number.isNaN(d.getTime())) return String(date);
        return new Intl.DateTimeFormat(
          [languageMeta.locale, 'en-US'],
          options || { year: 'numeric', month: 'short', day: 'numeric' }
        ).format(d);
      } catch {
        return String(date);
      }
    },
    [languageMeta.locale]
  );

  const formatDateTime = useCallback(
    (date: string | number | Date) => {
      try {
        const d = date instanceof Date ? date : new Date(date);
        if (Number.isNaN(d.getTime())) return String(date);
        return new Intl.DateTimeFormat([languageMeta.locale, 'en-US'], {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(d);
      } catch {
        return String(date);
      }
    },
    [languageMeta.locale]
  );

  const formatNumber = useCallback(
    (num: number) => {
      try {
        return new Intl.NumberFormat([languageMeta.locale, 'en-US']).format(num);
      } catch {
        return String(num);
      }
    },
    [languageMeta.locale]
  );

  const formatCurrency = useCallback(
    (amount: number, currency = 'JPY') => {
      try {
        return new Intl.NumberFormat([languageMeta.locale, 'en-US'], {
          style: 'currency',
          currency,
          maximumFractionDigits: currency.toUpperCase() === 'JPY' ? 0 : 2,
        }).format(amount);
      } catch {
        return `${currency.toUpperCase()} ${amount}`;
      }
    },
    [languageMeta.locale]
  );

  return (
    <LanguageContext.Provider
      value={{
        language,
        languageMeta,
        isRtl,
        detectionSource,
        suggestedLanguage,
        suggestedFromBrowserTag,
        acceptSuggestedLanguage,
        dismissSuggestedLanguage,
        setLanguage,
        resolveLanguageOption,
        formatDate,
        formatDateTime,
        formatNumber,
        formatCurrency,
        supportedLanguages: LANGUAGE_OPTIONS,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return ctx;
}
