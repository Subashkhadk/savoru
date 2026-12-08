import { translationService } from './api';

export interface TranslatedItemResult {
  original: string;
  translated: string;
  detectedSourceLang: string;
  alreadyInTargetLang: boolean;
}

export interface BatchTranslationOutcome {
  targetLang: string;
  detectedSourceLang: string;
  alreadyInTargetLang: boolean;
  items: TranslatedItemResult[];
}

const CLIENT_CACHE_LIMIT = 1000;
const clientCache = new Map<string, TranslatedItemResult>();
const inFlightRequests = new Map<string, Promise<BatchTranslationOutcome>>();

function makeClientCacheKey(targetLang: string, text: string): string {
  return `${targetLang}::${text}`;
}

function setClientCacheEntry(key: string, entry: TranslatedItemResult) {
  if (clientCache.size >= CLIENT_CACHE_LIMIT) {
    const oldestKey = clientCache.keys().next().value;
    if (oldestKey) clientCache.delete(oldestKey);
  }
  clientCache.set(key, entry);
}

function hasTranslatableLetters(text: string): boolean {
  const stripped = text
    .replace(/https?:\/\/[^\s]+|www\.[^\s]+|@[a-zA-Z0-9_.-]+|#[a-zA-Z0-9_\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff\u0900-\u097f\u0e00-\u0e7f\u3040-\u30ff\u4e00-\u9faf\uac00-\ud7af]+/g, '')
    .trim();
  return /[\p{L}]/u.test(stripped);
}

export async function translateContentBatch(
  texts: string[],
  targetLang: string
): Promise<BatchTranslationOutcome> {
  const normalizedTarget = (targetLang || 'en').trim();
  const normalizedInputs = texts.map((t) => String(t ?? ''));

  const results: Array<TranslatedItemResult | null> = normalizedInputs.map((txt) => {
    const trimmed = txt.trim();
    if (!trimmed) {
      return {
        original: txt,
        translated: txt,
        detectedSourceLang: normalizedTarget,
        alreadyInTargetLang: true,
      };
    }
    const cached = clientCache.get(makeClientCacheKey(normalizedTarget, trimmed));
    return cached || null;
  });

  const missingIndices: number[] = [];
  const missingTexts: string[] = [];
  results.forEach((entry, idx) => {
    if (!entry) {
      missingIndices.push(idx);
      missingTexts.push(normalizedInputs[idx].trim());
    }
  });

  if (missingIndices.length === 0) {
    const finalItems = results as TranslatedItemResult[];
    const meaningful = finalItems.filter((item) => hasTranslatableLetters(item.original));
    const alreadyInTargetLang =
      meaningful.length > 0 && meaningful.every((item) => item.alreadyInTargetLang);
    const detected =
      meaningful.find((item) => item.detectedSourceLang && item.detectedSourceLang !== 'auto')
        ?.detectedSourceLang ||
      finalItems[0]?.detectedSourceLang ||
      'auto';

    return {
      targetLang: normalizedTarget,
      detectedSourceLang: detected,
      alreadyInTargetLang,
      items: finalItems,
    };
  }

  const dedupeKey = `${normalizedTarget}::${JSON.stringify(missingTexts)}`;
  let batchPromise = inFlightRequests.get(dedupeKey);

  if (!batchPromise) {
    batchPromise = (async () => {
      try {
        const res = await translationService.translate({
          texts: missingTexts,
          targetLang: normalizedTarget,
        });
        const serverItems = res.data?.translations || [];
        const items: TranslatedItemResult[] = missingTexts.map((orig, i) => {
          const item = serverItems[i];
          const entry: TranslatedItemResult = {
            original: orig,
            translated: item?.translated ?? orig,
            detectedSourceLang: item?.detectedSourceLang || res.data?.detectedSourceLang || 'auto',
            alreadyInTargetLang: Boolean(item?.alreadyInTargetLang),
          };
          if (!item?.failed) {
            setClientCacheEntry(makeClientCacheKey(normalizedTarget, orig), entry);
          }
          return entry;
        });

        const meaningful = items.filter((item) => hasTranslatableLetters(item.original));
        return {
          targetLang: res.data?.targetLang || normalizedTarget,
          detectedSourceLang:
            res.data?.detectedSourceLang || items[0]?.detectedSourceLang || 'auto',
          alreadyInTargetLang:
            typeof res.data?.alreadyInTargetLang === 'boolean'
              ? res.data.alreadyInTargetLang
              : meaningful.length > 0 && meaningful.every((item) => item.alreadyInTargetLang),
          items,
        };
      } finally {
        inFlightRequests.delete(dedupeKey);
      }
    })();
    inFlightRequests.set(dedupeKey, batchPromise);
  }

  const resolvedBatch = await batchPromise;
  const merged = [...results];
  missingIndices.forEach((targetIdx, batchPos) => {
    merged[targetIdx] = resolvedBatch.items[batchPos] || {
      original: normalizedInputs[targetIdx],
      translated: normalizedInputs[targetIdx],
      detectedSourceLang: 'auto',
      alreadyInTargetLang: false,
    };
  });

  const finalItems = merged as TranslatedItemResult[];
  const meaningful = finalItems.filter((item) => hasTranslatableLetters(item.original));
  const alreadyInTargetLang =
    meaningful.length > 0 && meaningful.every((item) => item.alreadyInTargetLang);
  const detected =
    meaningful.find((item) => item.detectedSourceLang && item.detectedSourceLang !== 'auto')
      ?.detectedSourceLang ||
    finalItems[0]?.detectedSourceLang ||
    'auto';

  return {
    targetLang: normalizedTarget,
    detectedSourceLang: detected,
    alreadyInTargetLang,
    items: finalItems,
  };
}
