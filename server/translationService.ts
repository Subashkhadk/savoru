import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';
import { pgSync } from './pgPersistence.ts';
import {
  classifyGeminiFailure,
  isGeminiAvailable,
  recordAiFailure,
  recordAiSuccess,
} from './aiDiagnostics.ts';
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

// ==========================================
// TRANSLATION RATE LIMITER
// ==========================================
const translationRateMap = new Map<string, number[]>();
const TRANSLATE_WINDOW_MS = 60_000;
const TRANSLATE_MAX_REQUESTS = 45;

export function checkTranslationRateLimit(key: string): {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
} {
  const now = Date.now();
  const cutoff = now - TRANSLATE_WINDOW_MS;
  const timestamps = (translationRateMap.get(key) || []).filter((ts) => ts > cutoff);

  if (timestamps.length >= TRANSLATE_MAX_REQUESTS) {
    const oldest = timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + TRANSLATE_WINDOW_MS - now) / 1000));
    translationRateMap.set(key, timestamps);
    return { allowed: false, retryAfterSeconds, remaining: 0 };
  }

  timestamps.push(now);
  translationRateMap.set(key, timestamps);
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, TRANSLATE_MAX_REQUESTS - timestamps.length),
  };
}

// ==========================================
// LANGUAGE EQUIVALENCE & SCRIPT DETECTION
// ==========================================
export function areLanguagesEquivalent(langA?: string | null, langB?: string | null): boolean {
  if (!langA || !langB || langA === 'auto' || langB === 'auto') return false;
  const normA = normalizeWorldwideLanguageCode(langA) || langA.trim();
  const normB = normalizeWorldwideLanguageCode(langB) || langB.trim();
  const lowerA = normA.toLowerCase();
  const lowerB = normB.toLowerCase();
  if (lowerA === lowerB) return true;

  // Keep Simplified vs Traditional Chinese distinct
  if (lowerA.startsWith('zh') && lowerB.startsWith('zh')) {
    const isTradA = lowerA.includes('tw') || lowerA.includes('hk') || lowerA.includes('hant') || lowerA === 'yue';
    const isTradB = lowerB.includes('tw') || lowerB.includes('hk') || lowerB.includes('hant') || lowerB === 'yue';
    return isTradA === isTradB;
  }

  const baseA = lowerA.split('-')[0];
  const baseB = lowerB.split('-')[0];
  return Boolean(baseA && baseB && baseA === baseB);
}

function detectClearScriptLanguage(text: string): string | null {
  if (/[\u3040-\u30FF]/.test(text)) return 'ja';
  if (/[\uAC00-\uD7AF]/.test(text)) return 'ko';
  if (/[\u0E00-\u0E7F]/.test(text)) return 'th';
  if (/[\u0900-\u097F]/.test(text)) {
    // Distinguish Nepali vs Hindi by common grammatical markers when Devanagari is present
    if (/(?:छ|छु|छौ|छन्|थियो|थिए|खाएँ|गर्न|भने|लाई|को\s|मा\s|बाट\s|होस्|गर्नुहोस्)/.test(text)) {
      return 'ne';
    }
    return 'hi';
  }
  if (/[\u0980-\u09FF]/.test(text)) return 'bn';
  if (/[\u0600-\u06FF]/.test(text)) return 'ar';
  if (/[\u0400-\u04FF]/.test(text)) return 'ru';
  return null;
}

function makeCacheKey(text: string, targetLang: string, sourceLang: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${sourceLang}::${targetLang}::${text}`)
    .digest('hex')
    .slice(0, 32);
  return `tr:v3:${targetLang}:${hash}`;
}

export interface SingleTranslationResult {
  original: string;
  translated: string;
  detectedSourceLang: string;
  alreadyInTargetLang: boolean;
  cached: boolean;
  failed?: boolean;
}

// Fast in-memory cache + in-flight deduplication backed by Cloud SQL translation_cache
const memTranslationCache = new Map<string, { translatedText: string; sourceLang: string }>();
const inFlightTranslations = new Map<string, Promise<SingleTranslationResult>>();

function setMemCache(key: string, val: { translatedText: string; sourceLang: string }) {
  if (memTranslationCache.size > 2500) {
    const first = memTranslationCache.keys().next().value;
    if (first) memTranslationCache.delete(first);
  }
  memTranslationCache.set(key, val);
}

// Protect @mentions, #hashtags, and URLs from machine translation corruption
function maskSpecialTokens(input: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  const pattern = /(https?:\/\/[^\s]+|www\.[^\s]+|@[a-zA-Z0-9_.-]+|#[a-zA-Z0-9_\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff\u0900-\u097f\u0e00-\u0e7f\u3040-\u30ff\u4e00-\u9faf\uac00-\ud7af]+)/g;
  const masked = input.replace(pattern, (match) => {
    const idx = tokens.length;
    tokens.push(match);
    return `[[SAVORU_${idx}]]`;
  });
  return { masked, tokens };
}

function unmaskSpecialTokens(output: string, tokens: string[]): string {
  if (tokens.length === 0) return output;
  // Re-insert space if an MT engine collapsed whitespace between adjacent placeholder tokens
  const spaced = output.replace(/(\[\[\s*SAVORU_\d+\s*\]\])(?=\[\[\s*SAVORU_\d+\s*\]\])/gi, '$1 ');
  return spaced.replace(/\[\[\s*SAVORU_(\d+)\s*\]\]/gi, (match, idxStr, offset, fullStr) => {
    const idx = Number(idxStr);
    if (!Number.isInteger(idx) || tokens[idx] === undefined) return match;
    const token = tokens[idx];
    const prevChar = offset > 0 ? fullStr[offset - 1] : '';
    const needsLeadingSpace =
      token.startsWith('http') &&
      prevChar &&
      !/[\s(\["'「『（]/.test(prevChar);
    return needsLeadingSpace ? ` ${token}` : token;
  });
}

function chunkTextForProvider(text: string, maxLen = 1200): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > maxLen) {
    let splitAt = remaining.lastIndexOf('\n', maxLen);
    if (splitAt < maxLen * 0.4) {
      splitAt = remaining.lastIndexOf('. ', maxLen);
      if (splitAt > 0) splitAt += 1;
    }
    if (splitAt < maxLen * 0.4) {
      splitAt = remaining.lastIndexOf(' ', maxLen);
    }
    if (splitAt <= 0) splitAt = maxLen;
    chunks.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt).replace(/^\s+/, '');
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function translateViaGoogleGtxSegment(
  segment: string,
  tl: string,
  sl: string
): Promise<{ translatedText: string; detectedSourceLang: string } | null> {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      sl
    )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(segment)}`;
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

async function translateViaGoogleGtx(
  text: string,
  targetLang: string,
  sourceLang: string
): Promise<{ translatedText: string; detectedSourceLang: string } | null> {
  const sl = sourceLang && sourceLang !== 'auto' ? getProviderLanguageCode(sourceLang) : 'auto';
  const tl = getProviderLanguageCode(targetLang);

  // Preserve exact line breaks and paragraphs by translating line-by-line or paragraph-by-paragraph
  const parts = text.split(/(\r?\n+)/);
  if (parts.length > 1 && parts.length <= 40) {
    let detectedSourceLang = sl;
    const outParts: string[] = [];
    for (const part of parts) {
      if (!part || /^\r?\n+$/.test(part)) {
        outParts.push(part);
        continue;
      }
      if (!part.trim()) {
        outParts.push(part);
        continue;
      }
      const chunks = chunkTextForProvider(part, 1200);
      const translatedChunks: string[] = [];
      for (const chunk of chunks) {
        const res = await translateViaGoogleGtxSegment(chunk, tl, sl);
        if (!res) return null;
        if (res.detectedSourceLang && res.detectedSourceLang !== 'auto') {
          detectedSourceLang = res.detectedSourceLang;
        }
        translatedChunks.push(res.translatedText);
      }
      outParts.push(translatedChunks.join(' '));
    }
    return { translatedText: outParts.join(''), detectedSourceLang };
  }

  const chunks = chunkTextForProvider(text, 1200);
  const translatedChunks: string[] = [];
  let detectedSourceLang = sl;
  for (const chunk of chunks) {
    const res = await translateViaGoogleGtxSegment(chunk, tl, sl);
    if (!res) return null;
    if (res.detectedSourceLang && res.detectedSourceLang !== 'auto') {
      detectedSourceLang = res.detectedSourceLang;
    }
    translatedChunks.push(res.translatedText);
  }
  return { translatedText: translatedChunks.join('\n'), detectedSourceLang };
}

async function translateViaMyMemorySegment(
  segment: string,
  tl: string,
  sl: string
): Promise<{ translatedText: string; detectedSourceLang: string } | null> {
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      segment
    )}&langpair=${encodeURIComponent(`${sl}|${tl}`)}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!resp.ok) return null;
    const data = (await resp.json()) as any;
    const statusStr = String(data?.responseStatus || '');
    const details = String(data?.responseDetails || '').toUpperCase();
    // MyMemory returns 403 "PLEASE SELECT TWO DISTINCT LANGUAGES" when autodetected source == target
    if (statusStr === '403' && details.includes('DISTINCT LANGUAGES')) {
      return { translatedText: segment, detectedSourceLang: tl };
    }
    const translated = data?.responseData?.translatedText;
    if (!translated || typeof translated !== 'string') return null;
    const detected =
      typeof data?.responseData?.detectedLanguage === 'string' && data.responseData.detectedLanguage.trim()
        ? data.responseData.detectedLanguage.trim()
        : sl === 'autodetect'
        ? 'auto'
        : sl;
    return { translatedText: translated.trim(), detectedSourceLang: detected };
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
    const scriptHint = detectClearScriptLanguage(text);
    const sl =
      sourceLang && sourceLang !== 'auto'
        ? getProviderLanguageCode(sourceLang)
        : scriptHint && !areLanguagesEquivalent(scriptHint, targetLang)
        ? getProviderLanguageCode(scriptHint)
        : 'autodetect';
    const tl = getProviderLanguageCode(targetLang);

    if (sl !== 'autodetect' && areLanguagesEquivalent(sl, tl)) {
      return { translatedText: text, detectedSourceLang: sl };
    }

    // Preserve paragraphs & line breaks cleanly across MyMemory segments
    const parts = text.split(/(\r?\n+)/);
    if (parts.length > 1 && parts.length <= 40) {
      let detectedSourceLang = sl === 'autodetect' ? scriptHint || 'auto' : sl;
      const outParts: string[] = [];
      for (const part of parts) {
        if (!part || /^\r?\n+$/.test(part) || !part.trim()) {
          outParts.push(part);
          continue;
        }
        const chunks = chunkTextForProvider(part, 450);
        const translatedChunks: string[] = [];
        for (const chunk of chunks) {
          const res = await translateViaMyMemorySegment(chunk, tl, sl);
          if (!res) return null;
          if (res.detectedSourceLang && res.detectedSourceLang !== 'auto') {
            detectedSourceLang = res.detectedSourceLang;
          }
          translatedChunks.push(res.translatedText);
        }
        outParts.push(translatedChunks.join(' '));
      }
      return { translatedText: outParts.join(''), detectedSourceLang };
    }

    const chunks = chunkTextForProvider(text, 450);
    const translatedChunks: string[] = [];
    let detectedSourceLang = sl === 'autodetect' ? scriptHint || 'auto' : sl;
    for (const chunk of chunks) {
      const res = await translateViaMyMemorySegment(chunk, tl, sl);
      if (!res) return null;
      if (res.detectedSourceLang && res.detectedSourceLang !== 'auto') {
        detectedSourceLang = res.detectedSourceLang;
      }
      translatedChunks.push(res.translatedText);
    }
    return { translatedText: translatedChunks.join(' '), detectedSourceLang };
  } catch {
    return null;
  }
}

async function translateViaGemini(
  text: string,
  targetLang: string
): Promise<{ translatedText: string; detectedSourceLang: string } | null> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || !isGeminiAvailable()) return null;
  try {
    const meta = resolveLanguageMeta(targetLang);
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    const resp = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents:
          `Detect the language of the input text and translate it naturally into ${meta.englishName} (${meta.nativeName}, BCP 47 "${meta.code}").\n` +
          `Rules:\n` +
          `- Preserve original meaning, tone, emojis, punctuation, paragraphs, and line breaks exactly.\n` +
          `- Preserve any [[SAVORU_N]] tokens, @mentions, #hashtags, URLs, usernames, brand/restaurant names, and proper nouns appropriately.\n` +
          `- Do not invent or omit facts.\n` +
          `- If the input is already written in ${meta.englishName} (${meta.code}), return the input unchanged in translatedText.\n\n` +
          `Input text:\n${text}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedSourceLang: {
                type: Type.STRING,
                description: 'Detected BCP 47 language code of the input text (e.g., en, ja, ne, ko, zh-CN, fr).',
              },
              translatedText: {
                type: Type.STRING,
                description: 'Natural translation in the requested target language.',
              },
            },
            required: ['detectedSourceLang', 'translatedText'],
          },
        },
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 9000)),
    ]);

    if (!resp?.text) return null;
    const parsed = JSON.parse(resp.text) as { detectedSourceLang?: string; translatedText?: string };
    const out = parsed?.translatedText?.trim();
    if (!out) return null;
    const detected =
      typeof parsed?.detectedSourceLang === 'string' && parsed.detectedSourceLang.trim()
        ? parsed.detectedSourceLang.trim()
        : 'auto';
    recordAiSuccess('gemini-4-hydrogen');
    return { translatedText: out, detectedSourceLang: detected };
  } catch (err) {
    recordAiFailure(classifyGeminiFailure(err), { isProbe: true });
    return null;
  }
}

function resolveDetectedSource(rawDetected: string | undefined, originalText: string, fallback: string): string {
  const clearScript = detectClearScriptLanguage(originalText);
  if (rawDetected && rawDetected !== 'auto') {
    const normalized = normalizeWorldwideLanguageCode(rawDetected) || rawDetected;
    const base = normalized.toLowerCase().split('-')[0];
    if (clearScript && ['en', 'es', 'fr', 'de', 'pt', 'it', 'id'].includes(base)) {
      return clearScript;
    }
    return normalized;
  }
  if (clearScript) return clearScript;
  return fallback;
}

function hasTranslatableWords(text: string): boolean {
  const stripped = text
    .replace(/https?:\/\/[^\s]+|www\.[^\s]+|@[a-zA-Z0-9_.-]+|#[a-zA-Z0-9_\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff\u0900-\u097f\u0e00-\u0e7f\u3040-\u30ff\u4e00-\u9faf\uac00-\ud7af]+/g, '')
    .trim();
  return /[\p{L}]/u.test(stripped);
}

export async function translateSingleText(
  rawText: string,
  targetLangRaw: string,
  sourceLangRaw = 'auto'
): Promise<SingleTranslationResult> {
  const text = (rawText || '').trim();
  const targetLang = normalizeLanguageCode(targetLangRaw);
  const sourceLang = sourceLangRaw && sourceLangRaw !== 'auto' ? normalizeLanguageCode(sourceLangRaw) : 'auto';

  if (!text) {
    return {
      original: '',
      translated: '',
      detectedSourceLang: sourceLang === 'auto' ? targetLang : sourceLang,
      alreadyInTargetLang: true,
      cached: true,
    };
  }

  // If text contains no natural language words (only URLs, hashtags, @mentions, numbers, emojis)
  if (!hasTranslatableWords(text)) {
    return {
      original: text,
      translated: text,
      detectedSourceLang: targetLang,
      alreadyInTargetLang: true,
      cached: true,
    };
  }

  if (sourceLang !== 'auto' && areLanguagesEquivalent(sourceLang, targetLang)) {
    return {
      original: text,
      translated: text,
      detectedSourceLang: sourceLang,
      alreadyInTargetLang: true,
      cached: true,
    };
  }

  const cacheKey = makeCacheKey(text, targetLang, sourceLang);
  const memHit = memTranslationCache.get(cacheKey);
  if (memHit) {
    const detected = resolveDetectedSource(memHit.sourceLang, text, 'auto');
    const isSame = areLanguagesEquivalent(detected, targetLang);
    return {
      original: text,
      translated: isSame ? text : memHit.translatedText,
      detectedSourceLang: detected,
      alreadyInTargetLang: isSame,
      cached: true,
    };
  }

  const existingInFlight = inFlightTranslations.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const workPromise = (async (): Promise<SingleTranslationResult> => {
    try {
      const dbHit = await pgSync.getTranslationCache(cacheKey);
      if (dbHit) {
        setMemCache(cacheKey, dbHit);
        const detected = resolveDetectedSource(dbHit.sourceLang, text, 'auto');
        const isSame = areLanguagesEquivalent(detected, targetLang);
        return {
          original: text,
          translated: isSame ? text : dbHit.translatedText,
          detectedSourceLang: detected,
          alreadyInTargetLang: isSame,
          cached: true,
        };
      }

      const { masked, tokens } = maskSpecialTokens(text);

      // Prefer Gemini when available & funded; automatically fall back to Google GTX -> MyMemory
      let provider = 'gemini';
      let result = await translateViaGemini(masked, targetLang);

      if (!result) {
        provider = 'google_gtx';
        result = await translateViaGoogleGtx(masked, targetLang, sourceLang);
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
          alreadyInTargetLang: false,
          cached: false,
          failed: true,
        };
      }

      const detected = resolveDetectedSource(result.detectedSourceLang, text, sourceLang);
      const isSameLanguage = areLanguagesEquivalent(detected, targetLang);
      const restored = isSameLanguage ? text : unmaskSpecialTokens(result.translatedText, tokens);

      const cacheEntry = { translatedText: restored, sourceLang: detected };
      setMemCache(cacheKey, cacheEntry);
      void pgSync.setTranslationCache({
        cacheKey,
        sourceLang: detected,
        targetLang,
        sourceText: text,
        translatedText: restored,
        provider,
      });

      return {
        original: text,
        translated: restored,
        detectedSourceLang: detected,
        alreadyInTargetLang: isSameLanguage,
        cached: false,
      };
    } finally {
      inFlightTranslations.delete(cacheKey);
    }
  })();

  inFlightTranslations.set(cacheKey, workPromise);
  return workPromise;
}

export async function translateTexts(params: {
  texts: string[];
  targetLang: string;
  sourceLang?: string;
}) {
  const targetLang = normalizeLanguageCode(params.targetLang);
  const sourceLang = params.sourceLang || 'auto';
  const cleanTexts = params.texts.slice(0, 12).map((t) => String(t || '').slice(0, 5000));

  const results = await Promise.all(
    cleanTexts.map((txt) => translateSingleText(txt, targetLang, sourceLang))
  );

  const anyFailed = results.some((r) => r.failed);
  const allSucceededFailed = results.length > 0 && results.every((r) => r.failed);
  const meaningfulItems = results.filter((r) => hasTranslatableWords(r.original));
  const alreadyInTargetLang =
    meaningfulItems.length > 0 && meaningfulItems.every((r) => r.alreadyInTargetLang);
  const firstDetected =
    meaningfulItems.find((r) => r.detectedSourceLang && r.detectedSourceLang !== 'auto')?.detectedSourceLang ||
    results[0]?.detectedSourceLang ||
    'auto';

  return {
    targetLang,
    detectedSourceLang: firstDetected,
    alreadyInTargetLang,
    partialFailure: anyFailed && !allSucceededFailed,
    allFailed: allSucceededFailed,
    translations: results,
  };
}
