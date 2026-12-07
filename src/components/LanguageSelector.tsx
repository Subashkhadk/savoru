import React, { useState, useMemo } from 'react';
import { Globe, Search, Check, X, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useLanguage } from '../context/LanguageContext';
import type { LanguageOption } from '../i18n';
import type { RegionGroup } from '../../shared/languageRegistry';

interface LanguageSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLanguageSelected?: (code: string) => void;
}

const REGION_FILTERS: Array<{ key: 'ALL' | RegionGroup; labelKey?: string; fallbackLabel: string }> = [
  { key: 'ALL', labelKey: 'common.allRegions', fallbackLabel: 'All Regions' },
  { key: 'Asia & Pacific', fallbackLabel: 'Asia & Pacific' },
  { key: 'Europe', fallbackLabel: 'Europe' },
  { key: 'Middle East & Africa', fallbackLabel: 'Middle East & Africa' },
  { key: 'Americas', fallbackLabel: 'Americas' },
  { key: 'Global', fallbackLabel: 'Global' },
];

export function getCoverageBadgeInfo(
  lang: LanguageOption,
  t: TFunction
): { label: string; className: string } {
  const cov = lang.coverage;
  if (!cov || cov.status === 'fallback_only') {
    return {
      label: t('common.coverageFallback'),
      className: 'bg-slate-100 text-slate-600 border-slate-200',
    };
  }
  if (cov.status === 'complete') {
    return {
      label: cov.inheritedFrom
        ? t('common.coverageInherited', { base: cov.inheritedFrom })
        : t('common.coverageComplete'),
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  return {
    label: t('common.coveragePartial', { percent: cov.percent }),
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

export const FirstLoginLanguageSuggestionCard: React.FC<{
  compact?: boolean;
  onAccepted?: () => void;
}> = ({ compact = false, onAccepted }) => {
  const { t } = useTranslation();
  const {
    suggestedLanguage,
    suggestedFromBrowserTag,
    acceptSuggestedLanguage,
    dismissSuggestedLanguage,
  } = useLanguage();
  const [saving, setSaving] = useState(false);

  if (!suggestedLanguage) return null;

  return (
    <div
      className={`rounded-2xl border border-amber-200 bg-amber-50/80 text-amber-950 ${
        compact ? 'p-2.5 space-y-2' : 'p-3.5 space-y-2.5'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-extrabold text-amber-800 flex items-center gap-1.5">
            <Sparkles size={13} className="text-amber-600 flex-shrink-0" />
            <span className="truncate">
              {t('common.browserSuggestionTitle', {
                browserLang: suggestedFromBrowserTag || suggestedLanguage.code,
              })}
            </span>
          </div>
          <p className="text-[11px] text-amber-900/90 mt-0.5 leading-snug">
            {t('common.browserSuggestionDesc', {
              language: `${suggestedLanguage.nativeName} (${suggestedLanguage.englishName})`,
            })}
          </p>
        </div>
        <button
          type="button"
          onClick={() => dismissSuggestedLanguage({ revertToAccountDefault: true })}
          className="p-1 rounded-lg text-amber-700/70 hover:text-amber-900 hover:bg-amber-100 transition flex-shrink-0"
          aria-label={t('common.keepCurrent')}
        >
          <X size={13} />
        </button>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            await acceptSuggestedLanguage();
            setSaving(false);
            onAccepted?.();
          }}
          className="px-3 py-1.5 rounded-lg bg-[var(--color-brand-primary)] text-white text-[11px] font-bold hover:bg-[#122a24] transition disabled:opacity-50"
        >
          {t('common.applyAndSave', { language: suggestedLanguage.nativeName })}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => dismissSuggestedLanguage({ revertToAccountDefault: true })}
          className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-200 text-amber-900 text-[11px] font-semibold hover:bg-amber-100/60 transition"
        >
          {t('common.keepCurrent')}
        </button>
      </div>
    </div>
  );
};

export const LanguageSelectorModal: React.FC<LanguageSelectorModalProps> = ({
  isOpen,
  onClose,
  onLanguageSelected,
}) => {
  const { t } = useTranslation();
  const { language, supportedLanguages, setLanguage, resolveLanguageOption, suggestedLanguage } = useLanguage();
  const [query, setQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<'ALL' | RegionGroup>('ALL');
  const [savingCode, setSavingCode] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return supportedLanguages.filter((l) => {
      if (regionFilter !== 'ALL' && l.regionGroup !== regionFilter) return false;
      if (!q) return true;
      return (
        l.nativeName.toLowerCase().includes(q) ||
        l.englishName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q) ||
        l.regionHint.toLowerCase().includes(q) ||
        l.script.toLowerCase().includes(q)
      );
    });
  }, [query, regionFilter, supportedLanguages]);

  const customResolved = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return null;
    const candidate = resolveLanguageOption(trimmed);
    if (!candidate) return null;
    const alreadyShown = filtered.some(
      (item) => item.code.toLowerCase() === candidate.code.toLowerCase()
    );
    return alreadyShown ? null : candidate;
  }, [query, filtered, resolveLanguageOption]);

  if (!isOpen) return null;

  const handleSelect = async (code: string) => {
    setSavingCode(code);
    await setLanguage(code);
    setSavingCode(null);
    onLanguageSelected?.(code);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden z-10 max-h-[88dvh] flex flex-col">
        <div className="p-4 border-b border-gray-100 flex items-center justify-between gap-2 bg-gradient-to-r from-amber-50/70 to-orange-50/30">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--color-brand-primary)] text-white flex items-center justify-center shadow-sm">
              <Globe size={18} />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-gray-900">{t('common.languageSettings')}</h3>
              <p className="text-[11px] text-gray-500">
                {t('common.worldwideCount', { count: supportedLanguages.length })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition"
            aria-label={t('common.close')}
          >
            <X size={18} />
          </button>
        </div>

        {suggestedLanguage && (
          <div className="px-3 pt-3">
            <FirstLoginLanguageSuggestionCard
              compact
              onAccepted={() => {
                onLanguageSelected?.(suggestedLanguage.code);
                onClose();
              }}
            />
          </div>
        )}

        <div className="p-3 border-b border-gray-100 space-y-2.5">
          <div className="relative">
            <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`${t('common.searchLanguage')} (e.g. Nepali, العربية, pt-BR, Swahili, am)`}
              className="w-full ps-9 pe-8 py-2 rounded-xl text-xs bg-gray-50 border border-gray-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                aria-label={t('common.close')}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {REGION_FILTERS.map((rf) => {
              const active = regionFilter === rf.key;
              return (
                <button
                  key={rf.key}
                  type="button"
                  onClick={() => setRegionFilter(rf.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition ${
                    active
                      ? 'bg-[var(--color-brand-primary)] text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {rf.labelKey ? t(rf.labelKey) : rf.fallbackLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-y-auto p-2 space-y-1 flex-1">
          {customResolved && (
            <button
              type="button"
              disabled={savingCode !== null}
              onClick={() => handleSelect(customResolved.code)}
              className="w-full text-start px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 bg-amber-50/70 hover:bg-amber-100/70 border border-amber-200 transition mb-1.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Sparkles size={13} className="text-amber-600 flex-shrink-0" />
                  <span className="font-bold text-sm text-gray-900">{customResolved.nativeName}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-amber-200 text-amber-800">
                    {customResolved.code}
                  </span>
                  {customResolved.dir === 'rtl' && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {t('common.rtlBadge')}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-amber-900/80 mt-0.5">
                  {t('common.useCustomLanguage', { code: customResolved.code })} — {customResolved.englishName}
                </div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md border bg-white text-gray-700 border-gray-200 flex-shrink-0">
                {getCoverageBadgeInfo(customResolved, t).label}
              </span>
            </button>
          )}

          {filtered.length === 0 && !customResolved ? (
            <p className="text-center text-xs text-gray-400 py-8">{t('common.noResults')}</p>
          ) : (
            filtered.map((lang) => {
              const isSelected = lang.code.toLowerCase() === language.toLowerCase();
              const badge = getCoverageBadgeInfo(lang, t);
              return (
                <button
                  key={lang.code}
                  type="button"
                  disabled={savingCode !== null}
                  onClick={() => handleSelect(lang.code)}
                  className={`w-full text-start px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 transition ${
                    isSelected
                      ? 'bg-[var(--color-brand-highlight,#faeade)]/40 text-[var(--color-brand-primary)] border border-amber-300/70'
                      : 'hover:bg-gray-50 text-gray-800 border border-transparent'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-sm text-gray-900">{lang.nativeName}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 ltr-keep">
                        {lang.code}
                      </span>
                      {lang.dir === 'rtl' && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {t('common.rtlBadge')}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5 truncate">
                      {lang.englishName} • {lang.regionHint} ({lang.script})
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    {isSelected && (
                      <div className="w-6 h-6 rounded-full bg-[var(--color-brand-primary)] text-white flex items-center justify-center flex-shrink-0">
                        <Check size={14} />
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] border-t border-gray-100 bg-gray-50/70 text-[11px] text-gray-500 leading-snug">
          {t('common.coverageNote')}
        </div>
      </div>
    </div>
  );
};

export const LanguageSelectorButton: React.FC<{ variant?: 'compact' | 'drawer' }> = ({
  variant = 'drawer',
}) => {
  const { t } = useTranslation();
  const { languageMeta } = useLanguage();
  const [open, setOpen] = useState(false);

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold transition"
          title={t('common.languageSettings')}
          aria-label={t('common.languageSettings')}
        >
          <Globe size={15} className="text-[var(--color-brand-primary)]" />
          <span className="hidden md:inline max-w-[84px] truncate">{languageMeta.nativeName}</span>
          <span className="md:hidden uppercase text-[10px]">{languageMeta.code.split('-')[0]}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl transition"
        >
          <span className="flex items-center gap-2">
            <Globe size={15} className="text-[var(--color-brand-primary)]" />
            <span>{t('common.languageSettings')}</span>
          </span>
          <span className="text-[11px] font-bold text-[var(--color-brand-primary)] bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 max-w-[115px] sm:max-w-[140px] truncate">
            {languageMeta.nativeName}
          </span>
        </button>
      )}
      <LanguageSelectorModal isOpen={open} onClose={() => setOpen(false)} />
    </>
  );
};

export default LanguageSelectorButton;
