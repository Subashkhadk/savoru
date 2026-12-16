import React, { useState, useEffect, useCallback } from 'react';
import {
  Calendar,
  Plus,
  Trash2,
  UtensilsCrossed,
  Sparkles,
  CheckCircle2,
  Search,
  Save,
  RefreshCw,
  ArrowLeftRight,
  MapPin,
  LogIn,
  AlertTriangle,
  X,
  Clock,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { subscriptionApi, SubscriptionStatus } from '../services/subscriptionApi';
import {
  mealPlannerService,
  MealPlanEntryDto,
  MealPlanRecommendationDto,
  MealPlanWeekPayload,
} from '../services/api';
import { useAuth, useSocialEvent } from '../context/AuthContext';
import PremiumModal from '../components/PremiumModal';
import { PremiumBanner } from '../components/PremiumBanner';

const DAYS: Array<'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun'> = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
];

function createEmptySchedule(): Record<string, MealPlanEntryDto[]> {
  return {
    Mon: [],
    Tue: [],
    Wed: [],
    Thu: [],
    Fri: [],
    Sat: [],
    Sun: [],
  };
}

function buildEntryFromRecommendation(rec: MealPlanRecommendationDto): MealPlanEntryDto {
  return {
    id: `mp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    postId: rec.postId,
    dish: rec.dish,
    image: rec.image || '',
    category: rec.category || 'Traditional',
    location: rec.location || '',
    description: rec.description || '',
    authorId: rec.author.id,
    authorUsername: rec.author.username,
    authorName: rec.author.name,
    authorAvatar: rec.author.avatar,
    addedAt: new Date().toISOString(),
  };
}

export default function MealPlannerPage() {
  const { t } = useTranslation();
  const { isAuthenticatedActive } = useAuth();

  const [schedule, setSchedule] = useState<Record<string, MealPlanEntryDto[]>>(createEmptySchedule());
  const [weekMeta, setWeekMeta] = useState<MealPlanWeekPayload | null>(null);
  const [activeDay, setActiveDay] = useState<'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun'>('Mon');
  const [planLoading, setPlanLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Dynamic recommendations from all active posts
  const [recommendations, setRecommendations] = useState<MealPlanRecommendationDto[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [recLoading, setRecLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedPostToAdd, setSelectedPostToAdd] = useState<string>('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Replace meal modal & Clear week confirmation
  const [replaceTarget, setReplaceTarget] = useState<{
    day: string;
    index: number;
    entry: MealPlanEntryDto;
  } | null>(null);
  const [replaceSearch, setReplaceSearch] = useState<string>('');
  const [confirmClearModal, setConfirmClearModal] = useState<boolean>(false);
  const [clearing, setClearing] = useState<boolean>(false);

  // Subscription state
  const [subStatus, setSubStatus] = useState<SubscriptionStatus | null>(null);
  const [showPremiumModal, setShowPremiumModal] = useState(false);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setStatusBanner({ type, text });
    setTimeout(() => {
      setStatusBanner((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const loadSubscription = useCallback(async () => {
    if (!isAuthenticatedActive) {
      setSubStatus(null);
      return;
    }
    try {
      const data = await subscriptionApi.getStatus();
      setSubStatus(data);
    } catch {
      // ignore
    }
  }, [isAuthenticatedActive]);

  const loadRecommendations = useCallback(async (q = searchQuery, cat = selectedCategory) => {
    setRecLoading(true);
    try {
      const res = await mealPlannerService.getRecommendations({
        q: q.trim() || undefined,
        category: cat !== 'all' ? cat : undefined,
      });
      const list = res.data.recommendations || [];
      setRecommendations(list);
      setCategories(res.data.categories || []);
      setSelectedPostToAdd((prev) => {
        if (prev && list.some((r) => r.postId === prev)) return prev;
        return list[0]?.postId || '';
      });
    } catch {
      showNotice('error', 'Failed to load dish recommendations.');
    } finally {
      setRecLoading(false);
    }
  }, [searchQuery, selectedCategory]);

  const loadCurrentPlan = useCallback(async () => {
    if (!isAuthenticatedActive) {
      setSchedule(createEmptySchedule());
      setWeekMeta(null);
      setIsDirty(false);
      return;
    }
    setPlanLoading(true);
    try {
      const res = await mealPlannerService.getCurrentWeekPlan();
      const data = res.data;
      setWeekMeta(data);
      setSchedule({ ...createEmptySchedule(), ...(data.schedule || {}) });
      if (data.todayDayKey && DAYS.includes(data.todayDayKey)) {
        setActiveDay(data.todayDayKey);
      }
      setIsDirty(false);
    } catch {
      showNotice('error', 'Could not load your saved weekly meal plan.');
    } finally {
      setPlanLoading(false);
    }
  }, [isAuthenticatedActive]);

  useEffect(() => {
    loadSubscription();
    loadCurrentPlan();
  }, [loadSubscription, loadCurrentPlan]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadRecommendations(searchQuery, selectedCategory);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery, selectedCategory, loadRecommendations]);

  // Real-time sync when community posts are created, edited, or deleted/restored
  useSocialEvent('post:created', () => {
    loadRecommendations(searchQuery, selectedCategory);
  });
  useSocialEvent('post:updated', () => {
    loadRecommendations(searchQuery, selectedCategory);
  });
  useSocialEvent('post:deleted', () => {
    loadRecommendations(searchQuery, selectedCategory);
  });

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const addRecommendationToDay = async (day: string, rec: MealPlanRecommendationDto) => {
    if (!isAuthenticatedActive) {
      showNotice('error', 'Please sign in to save dishes to your personal meal planner.');
      return;
    }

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

    const entry = buildEntryFromRecommendation(rec);
    setSchedule((prev) => ({
      ...prev,
      [day]: [...(prev[day] || []), entry],
    }));
    setIsDirty(true);
    showNotice('success', `Added "${rec.dish}" to ${day}. Click Save Plan to store changes.`);
  };

  const removeMealFromDay = (day: string, index: number) => {
    setSchedule((prev) => {
      const updated = [...(prev[day] || [])];
      updated.splice(index, 1);
      return {
        ...prev,
        [day]: updated,
      };
    });
    setIsDirty(true);
  };

  const replaceMealInDay = (day: string, index: number, newRec: MealPlanRecommendationDto) => {
    const replacement = buildEntryFromRecommendation(newRec);
    setSchedule((prev) => {
      const updated = [...(prev[day] || [])];
      updated[index] = replacement;
      return {
        ...prev,
        [day]: updated,
      };
    });
    setReplaceTarget(null);
    setReplaceSearch('');
    setIsDirty(true);
    showNotice('success', `Replaced meal on ${day} with "${newRec.dish}". Click Save Plan to persist.`);
  };

  const handleQuickDropdownAdd = () => {
    const target = recommendations.find((r) => r.postId === selectedPostToAdd);
    if (target) {
      addRecommendationToDay(activeDay, target);
    }
  };

  const handleSavePlan = async () => {
    if (!isAuthenticatedActive) {
      showNotice('error', 'Please sign in to save your meal plan.');
      return;
    }
    setSaving(true);
    try {
      const res = await mealPlannerService.saveCurrentWeekPlan(schedule);
      setWeekMeta(res.data);
      setSchedule({ ...createEmptySchedule(), ...(res.data.schedule || {}) });
      setIsDirty(false);
      showNotice('success', `Weekly meal plan (${res.data.weekStartDate} – ${res.data.weekEndDate}) saved!`);
    } catch (err: any) {
      showNotice('error', err.response?.data?.error || 'Failed to save weekly meal plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearWeek = async () => {
    if (!isAuthenticatedActive) return;
    setClearing(true);
    try {
      const res = await mealPlannerService.clearCurrentWeekPlan();
      setWeekMeta(res.data);
      setSchedule(createEmptySchedule());
      setIsDirty(false);
      setConfirmClearModal(false);
      showNotice('success', 'Current week meal plan cleared.');
    } catch (err: any) {
      showNotice('error', err.response?.data?.error || 'Failed to clear weekly meal plan.');
    } finally {
      setClearing(false);
    }
  };

  const totalWeeklyMeals = DAYS.reduce((sum, d) => sum + (schedule[d]?.length || 0), 0);

  const dayDateMap = (weekMeta?.days || []).reduce<Record<string, string>>((acc, item) => {
    acc[item.dayKey] = item.date;
    return acc;
  }, {});

  const filteredReplaceChoices = recommendations.filter((rec) => {
    const q = replaceSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      rec.dish.toLowerCase().includes(q) ||
      rec.category.toLowerCase().includes(q) ||
      rec.author.username.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl p-5 shadow-xs border border-gray-100 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="w-8 h-8 rounded-xl bg-[var(--color-brand-primary)] text-white flex items-center justify-center shadow-md shadow-[var(--color-brand-primary)]/20">
                <Calendar size={18} />
              </div>
              <h2 className="text-xl font-black text-gray-900 tracking-tight">
                {t('planner.title')}
              </h2>
              {weekMeta && (
                <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-800 tabular-nums">
                  {weekMeta.weekStartDate} – {weekMeta.weekEndDate}
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-1 flex flex-wrap items-center gap-2">
              <span>{t('planner.subtitle')}</span>
              {weekMeta?.timezone && (
                <span className="inline-flex items-center gap-1 text-[11px] text-gray-400">
                  <Clock size={11} />
                  <span>Week resets Mondays ({weekMeta.timezone})</span>
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAuthenticatedActive && (
              <>
                <button
                  type="button"
                  onClick={handleSavePlan}
                  disabled={saving || planLoading}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs ${
                    isDirty
                      ? 'bg-[var(--color-brand-primary)] hover:opacity-95 text-white ring-2 ring-amber-300'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  } disabled:opacity-50`}
                >
                  <Save size={14} />
                  <span>
                    {saving
                      ? 'Saving...'
                      : isDirty
                      ? 'Save Plan*'
                      : 'Save Plan'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setConfirmClearModal(true)}
                  disabled={saving || clearing || (totalWeeklyMeals === 0 && !weekMeta?.hasSavedPlan)}
                  className="px-3.5 py-2.5 rounded-xl bg-gray-100 hover:bg-red-50 text-gray-700 hover:text-red-600 text-xs font-bold transition flex items-center justify-center gap-1.5 disabled:opacity-40"
                >
                  <Trash2 size={13} />
                  <span>Clear Week</span>
                </button>
              </>
            )}

            <Link
              to="/ai?prompt=Generate a balanced 7-day world cuisine meal plan using fresh seasonal ingredients"
              className="px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition flex items-center justify-center gap-1.5 flex-shrink-0"
            >
              <Sparkles size={14} />
              <span>{t('planner.generatePlan')}</span>
            </Link>
          </div>
        </div>

        {statusBanner && (
          <div
            className={`p-3 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 ${
              statusBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusBanner.type === 'success' ? (
                <CheckCircle2 size={15} className="text-emerald-600 flex-shrink-0" />
              ) : (
                <AlertTriangle size={15} className="text-red-600 flex-shrink-0" />
              )}
              <span>{statusBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="opacity-60 hover:opacity-100"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {!isAuthenticatedActive ? (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-amber-900">
              <strong className="font-bold block">Sign in to save your weekly meal plan</strong>
              <span className="text-amber-800/80">
                You can browse all community dishes below. Sign in to create and save your personal Mon–Sun schedule.
              </span>
            </div>
            <Link
              to="/login"
              className="px-4 py-2 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 flex-shrink-0"
            >
              <LogIn size={14} />
              <span>Sign In</span>
            </Link>
          </div>
        ) : (
          <PremiumBanner
            remaining={subStatus?.remainingUses?.planner ?? 5}
            limit={5}
            featureName="Meal Planner"
            isPremium={subStatus?.isPremium ?? false}
            onUpgrade={() => setShowPremiumModal(true)}
          />
        )}
      </div>

      {/* Dynamic Dish Recommendations From All Active Food Posts */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-xs border border-gray-100 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-normal sm:tracking-wider text-gray-500 block">
              Community Dish Recommendations ({recommendations.length})
            </span>
            <p className="text-[11px] text-gray-400">
              Automatically collected from all active SAVORU food posts. Tap + to add to {activeDay}.
            </p>
          </div>

          <button
            type="button"
            onClick={() => loadRecommendations(searchQuery, selectedCategory)}
            className="px-3 py-1.5 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-xs font-semibold text-gray-600 inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw size={13} className={recLoading ? 'animate-spin' : ''} />
            <span>Refresh Dishes</span>
          </button>
        </div>

        {/* Search & Category Filters */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, creators (@username), location, or category..."
              className="w-full pl-9 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-[var(--color-brand-primary)]"
            />
          </div>
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium text-gray-700 focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {recLoading && recommendations.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-400 bg-gray-50 rounded-2xl">
            Loading community dishes...
          </div>
        ) : recommendations.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-500 bg-gray-50 rounded-2xl space-y-2">
            <UtensilsCrossed size={24} className="mx-auto text-gray-300" />
            <p className="font-semibold text-gray-600">No active dishes found</p>
            <p className="text-[11px] text-gray-400">
              Try clearing your search filter or publish a new food post in the community feed.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[420px] overflow-y-auto pr-1">
            {recommendations.map((rec) => {
              const imgFailed = brokenImages[rec.postId];
              return (
                <div
                  key={rec.postId}
                  className="min-w-0 p-3 bg-gray-50 hover:bg-amber-50/70 border border-gray-200/80 rounded-2xl shadow-2xs transition group flex flex-col justify-between gap-2.5"
                >
                  <div className="flex gap-3 min-w-0">
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-amber-100/70 border border-gray-200 flex-shrink-0 flex items-center justify-center">
                      {rec.image && !imgFailed ? (
                        <img
                          src={rec.image}
                          alt={rec.dish}
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [rec.postId]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <UtensilsCrossed size={20} className="text-amber-600/70" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h4 className="text-xs font-bold text-gray-900 group-hover:text-[var(--color-brand-primary)] line-clamp-1">
                        {rec.dish}
                      </h4>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-gray-500">
                        {rec.author.avatar && (
                          <img
                            src={rec.author.avatar}
                            alt={rec.author.username}
                            className="w-4 h-4 rounded-full object-cover flex-shrink-0"
                          />
                        )}
                        <span className="truncate font-medium text-gray-700">
                          @{rec.author.username}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-gray-500">
                        <span className="px-1.5 py-0.5 rounded bg-white border border-gray-200 font-semibold text-gray-600">
                          {rec.category}
                        </span>
                        {rec.location && (
                          <span className="inline-flex items-center gap-0.5 truncate max-w-[130px]">
                            <MapPin size={9} />
                            <span className="truncate">{rec.location}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {rec.description && (
                    <p className="text-[11px] text-gray-500 line-clamp-2 leading-relaxed">
                      {rec.description}
                    </p>
                  )}

                  <div className="pt-2 border-t border-gray-200/60 flex items-center justify-between gap-2">
                    <Link
                      to={`/post/${rec.postId}`}
                      className="text-[11px] font-semibold text-gray-500 hover:text-gray-800"
                    >
                      View Dish
                    </Link>
                    <button
                      type="button"
                      onClick={() => addRecommendationToDay(activeDay, rec)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-[var(--color-brand-primary)] text-amber-800 hover:text-white text-[11px] font-bold transition"
                      title={`Add to ${activeDay}`}
                    >
                      <Plus size={13} />
                      <span>Add ({activeDay})</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Weekly Schedule Section (Mon - Sun) */}
      <div className="bg-white rounded-3xl p-5 shadow-xs border border-gray-100 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400 block">
              Weekly Plan (Mon – Sun) • {totalWeeklyMeals} meal{totalWeeklyMeals !== 1 ? 's' : ''}
            </span>
            {weekMeta?.updatedAt && !isDirty && (
              <span className="text-[11px] text-emerald-600 font-medium">
                Last saved {new Date(weekMeta.updatedAt).toLocaleString()}
              </span>
            )}
            {isDirty && (
              <span className="text-[11px] text-amber-600 font-bold">
                Unsaved changes — click Save Plan to persist in database
              </span>
            )}
          </div>

          {isAuthenticatedActive && isDirty && (
            <button
              type="button"
              onClick={handleSavePlan}
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
            >
              <Save size={13} />
              <span>{saving ? 'Saving...' : 'Save Weekly Plan'}</span>
            </button>
          )}
        </div>

        {/* Day Selector Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs">
          {DAYS.map((day) => {
            const count = (schedule[day] || []).length;
            const isSelected = activeDay === day;
            const isToday = weekMeta?.todayDayKey === day;
            const dateStr = dayDateMap[day] ? dayDateMap[day].slice(5) : '';
            return (
              <button
                key={day}
                type="button"
                onClick={() => setActiveDay(day)}
                className={`flex flex-col items-center py-2 px-3 rounded-xl font-bold transition flex-1 min-w-[64px] ${
                  isSelected
                    ? 'bg-[var(--color-brand-primary)] text-white shadow-xs'
                    : 'bg-gray-50 text-gray-700 hover:bg-gray-100 border border-gray-200/60'
                }`}
              >
                <span className="flex items-center gap-1">
                  <span>{day}</span>
                  {isToday && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-amber-200' : 'bg-emerald-500'
                      }`}
                      title="Today"
                    />
                  )}
                </span>
                {dateStr && (
                  <span
                    className={`text-[10px] font-medium tabular-nums ${
                      isSelected ? 'text-amber-100' : 'text-gray-400'
                    }`}
                  >
                    {dateStr}
                  </span>
                )}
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

        {/* Quick Add Dropdown for Active Day */}
        {recommendations.length > 0 && (
          <div className="p-3 bg-amber-50/60 rounded-2xl border border-amber-200/70 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <select
              value={selectedPostToAdd}
              onChange={(e) => setSelectedPostToAdd(e.target.value)}
              className="w-full sm:flex-1 p-2.5 rounded-xl text-xs bg-white border border-gray-200 focus:outline-none"
            >
              {recommendations.map((r) => (
                <option key={r.postId} value={r.postId}>
                  {r.dish} — @{r.author.username} ({r.category})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleQuickDropdownAdd}
              className="w-full sm:w-auto min-h-[42px] px-4 sm:px-5 py-2.5 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs whitespace-normal sm:whitespace-nowrap text-center"
            >
              <Plus size={14} className="flex-shrink-0" />
              <span>{t('planner.addMeal')} ({activeDay})</span>
            </button>
          </div>
        )}

        {/* Active Day Scheduled Meals */}
        <div className="space-y-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
            {activeDay} {dayDateMap[activeDay] ? `(${dayDateMap[activeDay]})` : ''} Meals:
          </h4>

          {planLoading ? (
            <div className="p-6 text-center text-xs text-gray-400 bg-gray-50 rounded-2xl">
              Loading saved weekly meal plan...
            </div>
          ) : (schedule[activeDay] || []).length === 0 ? (
            <p className="text-xs text-gray-400 p-5 bg-gray-50 rounded-2xl text-center">
              No meals scheduled for {activeDay}. Pick a dish above to add.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {(schedule[activeDay] || []).map((meal, idx) => (
                <div
                  key={meal.id || `${activeDay}-${idx}`}
                  className="p-3 bg-white rounded-xl border border-gray-200/80 shadow-2xs flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl overflow-hidden bg-amber-50 border border-gray-200 flex-shrink-0 flex items-center justify-center">
                      {meal.image && !brokenImages[`plan-${meal.id}`] ? (
                        <img
                          src={meal.image}
                          alt={meal.dish}
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [`plan-${meal.id}`]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <UtensilsCrossed size={16} className="text-amber-600" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h5 className="text-xs font-bold text-gray-900 truncate">{meal.dish}</h5>
                      <p className="text-[10px] text-gray-500 truncate">
                        {meal.category || 'Dish'}
                        {meal.authorUsername ? ` • @${meal.authorUsername}` : ''}
                      </p>
                      {meal.location && (
                        <p className="text-[10px] text-gray-400 truncate">{meal.location}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setReplaceTarget({ day: activeDay, index: idx, entry: meal });
                        setReplaceSearch('');
                      }}
                      className="p-1.5 text-gray-400 hover:text-indigo-600 rounded-lg hover:bg-indigo-50 transition"
                      title="Replace meal"
                    >
                      <ArrowLeftRight size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeMealFromDay(activeDay, idx)}
                      className="p-1.5 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50 transition"
                      title="Remove from schedule"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Replace Meal Modal */}
      {replaceTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 max-w-lg w-full shadow-2xl border border-gray-100 space-y-4 max-h-[85dvh] flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-gray-900">
                  Replace "{replaceTarget.entry.dish}"
                </h3>
                <p className="text-[11px] text-gray-500">
                  Choose a dish for {replaceTarget.day}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplaceTarget(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"
              >
                <X size={16} />
              </button>
            </div>

            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={replaceSearch}
                onChange={(e) => setReplaceSearch(e.target.value)}
                placeholder="Search replacement dish..."
                className="w-full pl-9 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {filteredReplaceChoices.length === 0 ? (
                <p className="text-xs text-gray-400 py-8 text-center">No matching dishes found.</p>
              ) : (
                filteredReplaceChoices.map((rec) => (
                  <button
                    key={rec.postId}
                    type="button"
                    onClick={() =>
                      replaceMealInDay(replaceTarget.day, replaceTarget.index, rec)
                    }
                    className="w-full p-2.5 rounded-xl bg-gray-50 hover:bg-amber-50 border border-gray-200/80 flex items-center justify-between gap-3 text-left transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-lg overflow-hidden bg-amber-100 flex-shrink-0 flex items-center justify-center">
                        {rec.image ? (
                          <img src={rec.image} alt={rec.dish} className="w-full h-full object-cover" />
                        ) : (
                          <UtensilsCrossed size={14} className="text-amber-600" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-gray-900 truncate">{rec.dish}</p>
                        <p className="text-[10px] text-gray-500 truncate">
                          @{rec.author.username} • {rec.category}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-[var(--color-brand-primary)] flex-shrink-0">
                      Select
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Clear Week Confirmation Modal */}
      {confirmClearModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 space-y-4">
            <div className="flex items-center gap-2 text-red-600">
              <AlertTriangle size={18} />
              <h3 className="text-sm font-black">Clear Current Week Plan?</h3>
            </div>
            <p className="text-xs text-gray-600 leading-relaxed">
              This will permanently delete all scheduled meals for the current week
              {weekMeta ? ` (${weekMeta.weekStartDate} – ${weekMeta.weekEndDate})` : ''} from your saved meal plan.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearModal(false)}
                disabled={clearing}
                className="flex-1 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearWeek}
                disabled={clearing}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {clearing ? 'Clearing...' : 'Confirm Clear'}
              </button>
            </div>
          </div>
        </div>
      )}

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
