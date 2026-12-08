import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { translateContentBatch } from '../services/translationClient';

export type TranslationUiStatus = 'idle' | 'loading' | 'translated' | 'same_language' | 'error';

export function useContentTranslation(originals: string[]) {
  const { language, languageMeta } = useLanguage();
  const originalsKey = useMemo(() => JSON.stringify(originals), [originals]);

  const [status, setStatus] = useState<TranslationUiStatus>('idle');
  const [translatedForLang, setTranslatedForLang] = useState<string>('');
  const [translatedForKey, setTranslatedForKey] = useState<string>('');
  const [translatedTexts, setTranslatedTexts] = useState<string[]>(originals);
  const [showOriginal, setShowOriginal] = useState<boolean>(false);
  const [detectedSourceLang, setDetectedSourceLang] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const requestVersionRef = useRef(0);

  // Immediately clear stale translations whenever app language or original text changes
  useEffect(() => {
    requestVersionRef.current += 1;
    setStatus('idle');
    setTranslatedForLang('');
    setTranslatedForKey('');
    setTranslatedTexts(originals);
    setShowOriginal(false);
    setDetectedSourceLang(null);
    setErrorMsg(null);
  }, [language, originalsKey]);

  const isCurrentMatch =
    translatedForLang === language && translatedForKey === originalsKey;

  const displayTargetLangName = useMemo(() => {
    // Use English language name (e.g., "Japanese", "Nepali") when UI is English; native name otherwise
    if (language.toLowerCase().startsWith('en')) {
      return languageMeta.englishName;
    }
    return languageMeta.nativeName || languageMeta.englishName;
  }, [language, languageMeta.englishName, languageMeta.nativeName]);

  const triggerTranslate = useCallback(async () => {
    if (status === 'loading') return;

    // If already translated for current app language & text version, simply toggle Original <-> Translated
    if (status === 'translated' && isCurrentMatch) {
      setShowOriginal((prev) => !prev);
      return;
    }

    const requestId = ++requestVersionRef.current;
    const requestedLang = language;
    const requestedKey = originalsKey;

    setStatus('loading');
    setErrorMsg(null);

    try {
      const outcome = await translateContentBatch(originals, requestedLang);
      if (requestVersionRef.current !== requestId) return;

      setDetectedSourceLang(outcome.detectedSourceLang || null);
      setTranslatedForLang(requestedLang);
      setTranslatedForKey(requestedKey);

      if (outcome.alreadyInTargetLang) {
        setTranslatedTexts(originals);
        setShowOriginal(false);
        setStatus('same_language');
        return;
      }

      setTranslatedTexts(outcome.items.map((item) => item.translated));
      setShowOriginal(false);
      setStatus('translated');
    } catch (err: any) {
      if (requestVersionRef.current !== requestId) return;
      const msg =
        err?.response?.data?.error ||
        err?.message ||
        'Could not translate right now.';
      setErrorMsg(msg);
      setStatus('error');
    }
  }, [status, isCurrentMatch, language, originals, originalsKey]);

  const showOriginalView = useCallback(() => {
    if (status === 'translated' && isCurrentMatch) {
      setShowOriginal(true);
    }
  }, [status, isCurrentMatch]);

  const showTranslatedView = useCallback(() => {
    if (status === 'translated' && isCurrentMatch) {
      setShowOriginal(false);
    }
  }, [status, isCurrentMatch]);

  const isShowingTranslated =
    status === 'translated' && isCurrentMatch && !showOriginal;

  return {
    language,
    displayTargetLangName,
    status: isCurrentMatch || status === 'loading' || status === 'error' ? status : 'idle',
    isShowingTranslated,
    showOriginal,
    translatedTexts: isShowingTranslated ? translatedTexts : originals,
    detectedSourceLang,
    errorMsg,
    triggerTranslate,
    showOriginalView,
    showTranslatedView,
  };
}
