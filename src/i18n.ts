import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import {
  WORLDWIDE_LANGUAGES,
  COUNTRY_TO_LANGUAGE,
  LanguageOption,
  LanguageCoverage,
  computeLocaleCoverage,
  normalizeWorldwideLanguageCode,
  resolveLanguageMeta,
} from '../shared/languageRegistry';

import en from './locales/en/translation.json';
import ne from './locales/ne/translation.json';
import ja from './locales/ja/translation.json';
import ko from './locales/ko/translation.json';
import th from './locales/th/translation.json';
import zhCN from './locales/zh-CN/translation.json';
import zhTW from './locales/zh-TW/translation.json';
import fr from './locales/fr/translation.json';
import de from './locales/de/translation.json';
import es from './locales/es/translation.json';
import it from './locales/it/translation.json';
import ar from './locales/ar/translation.json';
import hi from './locales/hi/translation.json';
import id from './locales/id/translation.json';
import pt from './locales/pt/translation.json';

export type { LanguageOption, LanguageCoverage };
export { COUNTRY_TO_LANGUAGE };

const resources: Record<string, { translation: Record<string, unknown> }> = {
  en: { translation: en },
  ne: { translation: ne },
  ja: { translation: ja },
  ko: { translation: ko },
  th: { translation: th },
  'zh-CN': { translation: zhCN },
  'zh-TW': { translation: zhTW },
  fr: { translation: fr },
  de: { translation: de },
  es: { translation: es },
  it: { translation: it },
  ar: { translation: ar },
  hi: { translation: hi },
  id: { translation: id },
  pt: { translation: pt },
};

const BUNDLE_MAP: Record<string, Record<string, unknown>> = Object.fromEntries(
  Object.entries(resources).map(([k, v]) => [k, v.translation])
);

export function getCoverageForLanguage(code: string): LanguageCoverage {
  const exact = BUNDLE_MAP[code];
  if (exact) {
    return computeLocaleCoverage(en, exact);
  }
  const base = code.split('-')[0];
  if (base && base !== code && BUNDLE_MAP[base]) {
    return computeLocaleCoverage(en, BUNDLE_MAP[base], base);
  }
  return computeLocaleCoverage(en, null);
}

export const LANGUAGE_OPTIONS: LanguageOption[] = WORLDWIDE_LANGUAGES.map((entry) => ({
  ...entry,
  coverage: getCoverageForLanguage(entry.code),
}));

export const SUPPORTED_LANGUAGE_CODES = new Set(LANGUAGE_OPTIONS.map((l) => l.code));

export function normalizeLanguageCode(raw?: string | null): string | null {
  return normalizeWorldwideLanguageCode(raw);
}

export function detectBrowserLanguage(): string | null {
  if (typeof navigator === 'undefined') return null;
  const candidates =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : navigator.language
      ? [navigator.language]
      : [];
  for (const cand of candidates) {
    const matched = normalizeLanguageCode(cand);
    if (matched) return matched;
  }
  return null;
}

export function getLanguageMeta(code: string): LanguageOption {
  const meta = resolveLanguageMeta(code);
  return {
    ...meta,
    coverage: meta.coverage || getCoverageForLanguage(meta.code),
  };
}

export function isRtlLanguage(code: string): boolean {
  return getLanguageMeta(code).dir === 'rtl';
}

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: 'en',
    fallbackLng: (code) => {
      if (!code || code === 'en') return ['en'];
      const base = code.split('-')[0];
      if (base && base !== code && BUNDLE_MAP[base]) {
        return [base, 'en'];
      }
      return ['en'];
    },
    returnEmptyString: false,
    returnNull: false,
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
    },
  });
}

export default i18n;
