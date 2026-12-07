import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { pgSync } from './pgPersistence.ts';
import { isGeminiAvailable, isGeminiQuotaError, markGeminiCooldown } from './discoveryService.ts';
import {
  WORLDWIDE_LANGUAGES,
  LanguageOption,
  computeLocaleCoverage,
  getProviderLanguageCode,
  normalizeWorldwideLanguageCode,
  resolveLanguageMeta,
} from '../shared/languageRegistry.ts';

export function normalizeLanguageCode(raw?: string | null): string {
  return normalizeWorldwideLanguageCode(raw) || 'en';
}

export function isValidWorldwideLanguageCode(raw?: string | null): boolean {
  return normalizeWorldwideLanguageCode(raw) !== null;
}

const LOCALE_DIRS_CACHE: Map<string, Record<string, unknown>> = new Map();
let coverageCatalogCache: LanguageOption[] | null = null;

function loadLocaleBundlesFromDisk(): Map<string, Record<string, unknown>> {
  if (LOCALE_DIRS_CACHE.size > 0) return LOCALE_DIRS_CACHE;
  try {
    const localesRoot = path.resolve(process.cwd(), 'src', 'locales');
    if (!fs.existsSync(localesRoot)) return LOCALE_DIRS_CACHE;
    const entries = fs.readdirSync(localesRoot, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      const filePath = path.join(localesRoot, ent.name, 'translation.json');
      if (!fs.existsSync(filePath)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
        LOCALE_DIRS_CACHE.set(ent.name, parsed);
      } catch {
        // Ignore malformed locale file
      }
    }
  } catch {
    // Ignore disk read error
  }
  return LOCALE_DIRS_CACHE;
}

export function getWorldwideLanguageCatalog(options?: {
  query?: string;
  customTag?: string;
}): {
  totalCount: number;
  uiBundledCount: number;
  languages: LanguageOption[];
  customResolved: LanguageOption | null;
} {
  if (!coverageCatalogCache) {
    const bundles = loadLocaleBundlesFromDisk();
    const enBundle = bundles.get('en') || {};
    coverageCatalogCache = WORLDWIDE_LANGUAGES.map((entry) => {
      const exactBundle = bundles.get(entry.code);
      if (exactBundle) {
        return {
          ...entry,
          coverage: computeLocaleCoverage(enBundle, exactBundle),
        };
      }
      const baseCode = entry.code.split('-')[0];
      const baseBundle = baseCode !== entry.code ? bundles.get(baseCode) : undefined;
      if (baseBundle) {
        return {
          ...entry,
          coverage: computeLocaleCoverage(enBundle, baseBundle, baseCode),
        };
      }
      return {
        ...entry,
        coverage: computeLocaleCoverage(enBundle, null),
      };
    });
  }

  let list = coverageCatalogCache;
  if (options?.query && options.query.trim()) {
    const q = options.query.trim().toLowerCase();
    list = list.filter(
      (l) =>
        l.nativeName.toLowerCase().includes(q) ||
        l.englishName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q) ||
        l.regionHint.toLowerCase().includes(q) ||
        l.script.toLowerCase().includes(q)
    );
  }

  let customResolved: LanguageOption | null = null;
  const candidateTag = (options?.customTag || options?.query || '').trim();
  if (candidateTag) {
    const normalized = normalizeWorldwideLanguageCode(candidateTag);
    if (normalized) {
      const alreadyInCatalog = coverageCatalogCache.find(
        (item) => item.code.toLowerCase() === normalized.toLowerCase()
      );
      if (!alreadyInCatalog) {
        const bundles = loadLocaleBundlesFromDisk();
        const enBundle = bundles.get('en') || {};
        const baseCode = normalized.split('-')[0];
        const baseBundle = bundles.get(baseCode) || null;
        const resolved = resolveLanguageMeta(normalized);
        customResolved = {
          ...resolved,
          coverage: computeLocaleCoverage(
            enBundle,
            baseBundle,
            baseBundle ? baseCode : undefined
          ),
        };
      }
    }
  }

  const uiBundledCount = coverageCatalogCache.filter(
    (l) => l.coverage && l.coverage.status !== 'fallback_only'
  ).length;

  return {
    totalCount: coverageCatalogCache.length,
    uiBundledCount,
    languages: list,
    customResolved,
  };
}

function makeCacheKey(text: string, targetLang: string, sourceLang: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${sourceLang}::${targetLang}::${text}`)
    .digest('hex')
    .slice(0, 32);
  return `tr:${targetLang}:${hash}`;
}

// Fast in-memory cache backed by Cloud SQL translation_cache
const memTranslationCache = new Map<string, { translatedText: string; sourceLang: string }>();

function setMemCache(key: string, val: { translatedText: string; sourceLang: string }) {
  if (memTranslationCache.size > 2000) {
    const first = memTranslationCache.keys().next().value;
    if (first) memTranslationCache.delete(first);
  }
  memTranslationCache.set(key, val);
}

// Protect @mentions, #hashtags, and URLs from machine translation corruption
function maskSpecialTokens(input: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  const pattern = /(https?:\/\/[^\s]+|@[a-zA-Z0-9_.-]+|#[a-zA-Z0-9_\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff\u0900-\u097f\u0e00-\u0e7f\u3040-\u30ff\u4e00-\u9faf\uac00-\ud7af]+)/g;
  const masked = input.replace(pattern, (match) => {
    const idx = tokens.length;
    tokens.push(match);
    return `[[SAVORU_${idx}]]`;
  });
  return { masked, tokens };
}

function unmaskSpecialTokens(output: string, tokens: string[]): string {
  if (tokens.length === 0) return output;
  return output.replace(/\[\[\s*SAVORU_(\d+)\s*\]\]/gi, (_m, idxStr) => {
    const idx = Number(idxStr);
    return Number.isInteger(idx) && tokens[idx] !== undefined ? tokens[idx] : _m;
  });
}

async function translateViaGoogleGtx(
  text: string,
  targetLang: string,
  sourceLang: string
): Promise<{ translatedText: string; detectedSourceLang: string } | null> {
  try {
    const sl = sourceLang && sourceLang !== 'auto' ? getProviderLanguageCode(sourceLang) : 'auto';
    const tl = getProviderLanguageCode(targetLang);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      sl
    )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'SAVORU-Translator/2.0' },
      signal: AbortSignal.timeout(7000),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as any;
    if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
    const joined = data[0]
      .map((chunk: any) => (Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''))
      .join('')
      .trim();
    if (!joined) return null;
    const detected = typeof data[2] === 'string' ? data[2] : sl;
    return { translatedText: joined, detectedSourceLang: detected };
  } catch {
    return null;
  }
}

async function translateViaMyMemory(
  text: string,
  targetLang: string,
  sourceLang: string
): Promise<{ translatedText: string; detectedSourceLang: string } | null> {
  try {
    const sl = sourceLang && sourceLang !== 'auto' ? getProviderLanguageCode(sourceLang) : 'en';
    const tl = getProviderLanguageCode(targetLang);
    if (sl.toLowerCase() === tl.toLowerCase()) {
      return { translatedText: text, detectedSourceLang: sl };
    }
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text.slice(0, 500)
    )}&langpair=${encodeURIComponent(`${sl}|${tl}`)}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!resp.ok) return null;
    const data = (await resp.json()) as any;
    const translated = data?.responseData?.translatedText;
    if (!translated || typeof translated !== 'string') return null;
    return { translatedText: translated.trim(), detectedSourceLang: sl };
  } catch {
    return null;
  }
}

async function translateViaGemini(
  text: string,
  targetLang: string
): Promise<{ translatedText: string; detectedSourceLang: string } | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !isGeminiAvailable()) return null;
  try {
    const meta = resolveLanguageMeta(targetLang);
    const ai = new GoogleGenAI({ apiKey });
    const resp = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `Translate the following culinary social post or food note naturally into ${meta.englishName} (${meta.nativeName}, BCP 47 tag "${meta.code}"). Preserve any [[SAVORU_N]] tokens verbatim. Return ONLY the translated text without quotes or commentary:\n\n${text}`,
    });
    const out = resp.text?.trim();
    if (!out) return null;
    return { translatedText: out, detectedSourceLang: 'auto' };
  } catch (err) {
    if (isGeminiQuotaError(err)) markGeminiCooldown(30);
    return null;
  }
}

export async function translateSingleText(
  rawText: string,
  targetLangRaw: string,
  sourceLangRaw = 'auto'
): Promise<{
  original: string;
  translated: string;
  detectedSourceLang: string;
  cached: boolean;
}> {
  const text = (rawText || '').trim();
  const targetLang = normalizeLanguageCode(targetLangRaw);
  const sourceLang = sourceLangRaw && sourceLangRaw !== 'auto' ? normalizeLanguageCode(sourceLangRaw) : 'auto';

  if (!text) {
    return { original: '', translated: '', detectedSourceLang: sourceLang, cached: true };
  }

  if (sourceLang !== 'auto' && sourceLang.toLowerCase() === targetLang.toLowerCase()) {
    return { original: text, translated: text, detectedSourceLang: sourceLang, cached: true };
  }

  const cacheKey = makeCacheKey(text, targetLang, sourceLang);
  const memHit = memTranslationCache.get(cacheKey);
  if (memHit) {
    return {
      original: text,
      translated: memHit.translatedText,
      detectedSourceLang: memHit.sourceLang,
      cached: true,
    };
  }

  const dbHit = await pgSync.getTranslationCache(cacheKey);
  if (dbHit) {
    setMemCache(cacheKey, dbHit);
    return {
      original: text,
      translated: dbHit.translatedText,
      detectedSourceLang: dbHit.sourceLang,
      cached: true,
    };
  }

  const { masked, tokens } = maskSpecialTokens(text);

  let provider = 'google_gtx';
  let result = await translateViaGoogleGtx(masked, targetLang, sourceLang);

  if (!result) {
    provider = 'gemini';
    result = await translateViaGemini(masked, targetLang);
  }
  if (!result) {
    provider = 'mymemory';
    result = await translateViaMyMemory(masked, targetLang, sourceLang);
  }

  if (!result) {
    return {
      original: text,
      translated: text,
      detectedSourceLang: sourceLang,
      cached: false,
    };
  }

  const restored = unmaskSpecialTokens(result.translatedText, tokens);
  const cacheEntry = { translatedText: restored, sourceLang: result.detectedSourceLang || sourceLang };
  setMemCache(cacheKey, cacheEntry);
  void pgSync.setTranslationCache({
    cacheKey,
    sourceLang: cacheEntry.sourceLang,
    targetLang,
    sourceText: text,
    translatedText: restored,
    provider,
  });

  return {
    original: text,
    translated: restored,
    detectedSourceLang: cacheEntry.sourceLang,
    cached: false,
  };
}

export async function translateTexts(params: {
  texts: string[];
  targetLang: string;
  sourceLang?: string;
}) {
  const targetLang = normalizeLanguageCode(params.targetLang);
  const sourceLang = params.sourceLang || 'auto';
  const cleanTexts = params.texts.slice(0, 12).map((t) => String(t || '').slice(0, 2500));

  const results = await Promise.all(
    cleanTexts.map((txt) => translateSingleText(txt, targetLang, sourceLang))
  );

  return {
    targetLang,
    translations: results,
  };
}
