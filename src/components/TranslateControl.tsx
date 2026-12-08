import React from 'react';
import { Languages, Loader2, RotateCcw, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useContentTranslation } from '../hooks/useContentTranslation';

interface TranslateActionBarProps {
  status: 'idle' | 'loading' | 'translated' | 'same_language' | 'error';
  isShowingTranslated: boolean;
  displayTargetLangName: string;
  errorMsg?: string | null;
  onTrigger: () => void;
  compact?: boolean;
  className?: string;
}

export function TranslateActionBar({
  status,
  isShowingTranslated,
  displayTargetLangName,
  errorMsg,
  onTrigger,
  compact = false,
  className = '',
}: TranslateActionBarProps) {
  const { t } = useTranslation();

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onTrigger();
  };

  if (status === 'same_language') {
    return (
      <div
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className={`inline-flex items-center gap-1.5 text-[11px] font-medium text-gray-500 ${className}`}
      >
        <CheckCircle2 size={compact ? 11 : 12} className="text-emerald-600 flex-shrink-0" />
        <span>{t('feed.alreadyInLanguage', 'Already in your app language')}</span>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className={`flex flex-wrap items-center gap-2 text-[11px] ${className}`}
      >
        <span className="text-rose-600 font-medium">
          {errorMsg || t('feed.translationError', 'Could not translate right now.')}
        </span>
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1 font-bold text-[var(--color-brand-primary)] hover:underline"
        >
          <RotateCcw size={11} />
          <span>{t('feed.retry', 'Retry')}</span>
        </button>
      </div>
    );
  }

  const buttonLabel =
    status === 'loading'
      ? t('feed.translating', 'Translating...')
      : status === 'translated'
      ? isShowingTranslated
        ? t('feed.seeOriginal', 'See Original')
        : t('feed.seeTranslation', 'See Translation')
      : t('feed.translate', 'Translate');

  return (
    <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${className}`}>
      <button
        type="button"
        onClick={handleClick}
        disabled={status === 'loading'}
        className={`inline-flex items-center gap-1 font-bold text-[var(--color-brand-primary)] hover:underline disabled:opacity-50 transition ${
          compact ? 'text-[10px] sm:text-[11px]' : 'text-xs'
        }`}
      >
        {status === 'loading' ? (
          <Loader2 size={compact ? 11 : 12} className="animate-spin flex-shrink-0" />
        ) : (
          <Languages size={compact ? 11 : 12} className="flex-shrink-0" />
        )}
        <span>{buttonLabel}</span>
      </button>

      {status === 'translated' && isShowingTranslated && (
        <span className="text-[10px] sm:text-[11px] text-gray-500 font-medium">
          • {t('feed.translatedTo', { lang: displayTargetLangName })}
        </span>
      )}
    </div>
  );
}

interface TranslatableTextBlockProps {
  text: string;
  secondaryText?: string;
  textClassName?: string;
  secondaryClassName?: string;
  compact?: boolean;
  className?: string;
}

export function TranslatableTextBlock({
  text,
  secondaryText,
  textClassName = 'text-xs sm:text-sm text-gray-700 leading-relaxed whitespace-pre-line break-words',
  secondaryClassName = 'text-xs text-gray-600 leading-relaxed whitespace-pre-line break-words',
  compact = true,
  className = '',
}: TranslatableTextBlockProps) {
  const inputs = React.useMemo(
    () => (secondaryText !== undefined ? [text, secondaryText] : [text]),
    [text, secondaryText]
  );

  const {
    status,
    isShowingTranslated,
    translatedTexts,
    displayTargetLangName,
    errorMsg,
    triggerTranslate,
  } = useContentTranslation(inputs);

  if (!text || !text.trim()) return null;

  return (
    <div className={`space-y-1.5 min-w-0 ${className}`}>
      {status === 'translated' && isShowingTranslated ? (
        <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/70 p-2.5 sm:p-3 space-y-1.5 min-w-0">
          <div className="text-[10px] font-bold text-emerald-800 flex items-center gap-1">
            <Languages size={11} className="flex-shrink-0" />
            <span>{displayTargetLangName}</span>
          </div>
          <p dir="auto" className={textClassName}>
            {translatedTexts[0]}
          </p>
          {secondaryText !== undefined && translatedTexts[1] && (
            <p dir="auto" className={secondaryClassName}>
              {translatedTexts[1]}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-1 min-w-0">
          <p dir="auto" className={textClassName}>
            {text}
          </p>
          {secondaryText !== undefined && secondaryText && (
            <p dir="auto" className={secondaryClassName}>
              {secondaryText}
            </p>
          )}
        </div>
      )}

      <TranslateActionBar
        status={status}
        isShowingTranslated={isShowingTranslated}
        displayTargetLangName={displayTargetLangName}
        errorMsg={errorMsg}
        onTrigger={triggerTranslate}
        compact={compact}
      />
    </div>
  );
}
