import React, { useState, useEffect } from 'react';
import {
  Calendar,
  Plus,
  Trash2,
  UtensilsCrossed,
  Sparkles,
  ChevronRight,
  CheckCircle2,
  Clock,
  Crown,
  Lock,
  Gift,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { subscriptionApi, SubscriptionStatus } from '../services/subscriptionApi';
import PremiumModal from '../components/PremiumModal';
import { PremiumBanner } from '../components/PremiumBanner';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface RecipeItem {
  id: string;
  name: string;
  cuisine: string;
  flag: string;
  calories?: string;
  cookTime?: string;
}

const AVAILABLE_RECIPES: RecipeItem[] = [
  { id: '1', name: 'Steamed Buffalo Momo', cuisine: 'Nepali', flag: '🇳🇵', calories: '380 kcal', cookTime: '30 min' },
  { id: '2', name: 'Wild Salmon Nigiri', cuisine: 'Japanese', flag: '🇯🇵', calories: '320 kcal', cookTime: '20 min' },
  { id: '3', name: 'Authentic Roman Carbonara', cuisine: 'Italian', flag: '🇮🇹', calories: '540 kcal', cookTime: '25 min' },
  { id: '4', name: 'Tonkotsu Ramen Chashu Bowl', cuisine: 'Japanese', flag: '🇯🇵', calories: '620 kcal', cookTime: '45 min' },
  { id: '5', name: 'Hyderabadi Chicken Biryani', cuisine: 'Indian/Pakistani', flag: '🥘', calories: '580 kcal', cookTime: '40 min' },
  { id: '6', name: 'Oaxacan Grilled Beef Tacos', cuisine: 'Mexican', flag: '🇲🇽', calories: '410 kcal', cookTime: '20 min' },
];

export default function MealPlannerPage() {
  const { t } = useTranslation();
  const [schedule, setSchedule] = useState<Record<string, RecipeItem[]>>({
    Mon: [AVAILABLE_RECIPES[0]],
    Wed: [AVAILABLE_RECIPES[1]],
    Fri: [AVAILABLE_RECIPES[3]],
  });

  const [activeDayMobile, setActiveDayMobile] = useState<string>('Mon');
  const [selectedRecipeToAdd, setSelectedRecipeToAdd] = useState<string>(AVAILABLE_RECIPES[0].id);
  const [subStatus, setSubStatus] = useState<SubscriptionStatus | null>(null);
  const [showPremiumModal, setShowPremiumModal] = useState(false);

  const loadSubscription = async () => {
    try {
      const data = await subscriptionApi.getStatus();
      setSubStatus(data);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadSubscription();
  }, []);

  const addRecipeToDay = async (day: string, recipe: RecipeItem) => {
    // Check lifetime limit (5 uses for Free users)
    if (subStatus && !subStatus.isPremium && (subStatus.remainingUses?.planner ?? 5) <= 0) {
      setShowPremiumModal(true);
      return;
    }

    try {
      const consumeRes = await subscriptionApi.consumeFeature('planner');
      if (subStatus && !subStatus.isPremium) {
        setSubStatus({
          ...subStatus,
          remainingUses: {
            ...subStatus.remainingUses,
            planner: consumeRes.remaining,
          },
        });
      }
    } catch (err: any) {
      if (err.response?.status === 403 || err.response?.data?.error === 'QUOTA_EXCEEDED') {
        setShowPremiumModal(true);
        return;
      }
    }

    setSchedule((prev) => ({
      ...prev,
      [day]: [...(prev[day] || []), recipe],
    }));
  };

  const removeRecipeFromDay = (day: string, index: number) => {
    setSchedule((prev) => {
      const updated = [...(prev[day] || [])];
      updated.splice(index, 1);
      return {
        ...prev,
        [day]: updated,
      };
    });
  };

  const handleMobileAdd = () => {
    const target = AVAILABLE_RECIPES.find((r) => r.id === selectedRecipeToAdd);
    if (target) {
      addRecipeToDay(activeDayMobile, target);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl p-5 shadow-xs border border-gray-100 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[var(--color-brand-primary)] text-white flex items-center justify-center shadow-md shadow-[var(--color-brand-primary)]/20">
                <Calendar size={18} />
              </div>
              <h2 className="text-xl font-black text-gray-900 tracking-tight">
                {t('planner.title')}
              </h2>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              {t('planner.subtitle')}
            </p>
          </div>

          <Link
            to="/ai?prompt=Generate a balanced 7-day world cuisine meal plan using fresh seasonal ingredients"
            className="px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition flex items-center justify-center gap-1.5 flex-shrink-0 self-start md:self-auto"
          >
            <Sparkles size={14} />
            <span>{t('planner.generatePlan')}</span>
          </Link>
        </div>

        <PremiumBanner
          remaining={subStatus?.remainingUses?.planner ?? 5}
          limit={5}
          featureName="Meal Planner"
          isPremium={subStatus?.isPremium ?? false}
          onUpgrade={() => setShowPremiumModal(true)}
        />
      </div>

      {/* Available Saved Cultural Recipes Grid */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-xs border border-gray-100 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-normal sm:tracking-wider text-gray-500">
            Available Cultural Recipes (Tap + to add to active day):
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
          {AVAILABLE_RECIPES.map((recipe) => (
            <div
              key={recipe.id}
              className="min-w-0 p-3 bg-gray-50 hover:bg-amber-50/80 border border-gray-200/80 rounded-2xl shadow-2xs transition group flex flex-col justify-between"
            >
              <div>
                <span className="text-base">{recipe.flag}</span>
                <h4 className="text-xs font-bold text-gray-900 group-hover:text-[var(--color-brand-primary)] line-clamp-1 mt-1">
                  {recipe.name}
                </h4>
                <p className="text-[10px] text-gray-500">{recipe.cuisine}</p>
              </div>

              <div className="pt-2 mt-2 border-t border-gray-200/50 flex items-center justify-between text-[10px] text-gray-400">
                <span>{recipe.cookTime}</span>
                <button
                  type="button"
                  onClick={() => addRecipeToDay(activeDayMobile, recipe)}
                  className="text-amber-700 font-bold p-1 rounded-lg hover:bg-amber-100 transition"
                  title="Add to active day"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Day Selector & Quick Add (Universal Across All Devices) */}
      <div className="bg-white rounded-3xl p-5 shadow-xs border border-gray-100 space-y-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-gray-400 block mb-2">
            Select Day to View / Edit:
          </span>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs">
            {DAYS.map((day) => {
              const count = (schedule[day] || []).length;
              const isSelected = activeDayMobile === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setActiveDayMobile(day)}
                  className={`flex flex-col items-center py-2 px-3.5 rounded-xl font-bold transition flex-1 min-w-[50px] ${
                    isSelected
                      ? 'bg-[var(--color-brand-primary)] text-white shadow-xs'
                      : 'bg-gray-50 text-gray-700 hover:bg-gray-100 border border-gray-200/60'
                  }`}
                >
                  <span>{day}</span>
                  <span
                    className={`text-[10px] font-normal ${
                      isSelected ? 'text-amber-200' : 'text-gray-400'
                    }`}
                  >
                    {count} meal{count !== 1 ? 's' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Add Section for Active Day */}
        <div className="p-3 bg-amber-50/60 rounded-2xl border border-amber-200/70 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <select
            value={selectedRecipeToAdd}
            onChange={(e) => setSelectedRecipeToAdd(e.target.value)}
            className="w-full sm:flex-1 p-2.5 rounded-xl text-xs bg-white border border-gray-200 focus:outline-none"
          >
            {AVAILABLE_RECIPES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.flag} {r.name} ({r.cuisine})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleMobileAdd}
            className="w-full sm:w-auto min-h-[42px] px-4 sm:px-5 py-2.5 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs whitespace-normal sm:whitespace-nowrap text-center"
          >
            <Plus size={14} className="flex-shrink-0" />
            <span>{t('planner.addMeal')} ({activeDayMobile})</span>
          </button>
        </div>

        {/* Active Day Meals */}
        <div className="space-y-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
            {activeDayMobile} Meals:
          </h4>
          {(schedule[activeDayMobile] || []).length === 0 ? (
            <p className="text-xs text-gray-400 p-4 bg-gray-50 rounded-2xl text-center">
              No recipes scheduled for {activeDayMobile}. Select a recipe above to add.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {(schedule[activeDayMobile] || []).map((recipe, idx) => (
                <div
                  key={idx}
                  className="p-3 bg-white rounded-xl border border-gray-100 shadow-2xs flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-lg flex-shrink-0">{recipe.flag}</span>
                    <div className="min-w-0">
                      <h5 className="text-xs font-bold text-gray-900 truncate">{recipe.name}</h5>
                      <p className="text-[10px] text-gray-500 truncate">
                        {recipe.cuisine} • {recipe.calories}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeRecipeFromDay(activeDayMobile, idx)}
                    className="p-1.5 text-gray-400 hover:text-red-500 rounded-lg hover:bg-gray-50 transition flex-shrink-0"
                    title="Remove from schedule"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <PremiumModal
        isOpen={showPremiumModal}
        onClose={() => setShowPremiumModal(false)}
        featureName="Meal Planner"
        onUpgraded={() => {
          loadSubscription();
        }}
      />
    </div>
  );
}
