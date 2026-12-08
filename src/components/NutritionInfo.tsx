import { useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { aiService } from '../services/api';

export default function NutritionInfo({ recipe }: { recipe: any }) {
  const { t } = useTranslation();
  const [nutrition, setNutrition] = useState<{
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const getNutrition = async (bypassCooldown = false) => {
    if (loading) return;
    setLoading(true);
    setUnavailable(false);
    try {
      const response = await aiService.getNutrition(recipe, bypassCooldown);
      if (
        response.data &&
        typeof response.data.calories === 'number' &&
        response.data.calories > 0
      ) {
        setNutrition(response.data);
      } else {
        setUnavailable(true);
      }
    } catch {
      setUnavailable(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-4 space-y-2">
      <button
        type="button"
        disabled={loading}
        onClick={() => getNutrition(false)}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-brand-primary)] hover:underline disabled:opacity-50"
      >
        {loading && <Loader2 size={14} className="animate-spin" />}
        <span>
          {loading
            ? t('ai.nutritionEstimating', 'Estimating nutrition...')
            : t('ai.nutritionEstimateBtn', 'Get Nutrition Estimate')}
        </span>
      </button>

      {unavailable && (
        <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            {t(
              'ai.unavailableMessage',
              'AI responses are temporarily unavailable. Please try again later. Other SAVORU features are still available.'
            )}
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={() => getNutrition(true)}
            className="inline-flex items-center gap-1 font-bold text-amber-950 underline hover:no-underline"
          >
            <RotateCcw size={12} />
            <span>{t('ai.retry', 'Retry')}</span>
          </button>
        </div>
      )}

      {nutrition && (
        <div className="mt-2 text-sm grid grid-cols-2 gap-2 text-gray-600 bg-gray-50 p-2.5 rounded-xl border border-gray-100">
          <p>Calories: {nutrition.calories} kcal</p>
          <p>Protein: {nutrition.protein}g</p>
          <p>Carbs: {nutrition.carbs}g</p>
          <p>Fat: {nutrition.fat}g</p>
        </div>
      )}
    </div>
  );
}
