import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit2,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  Trophy,
  Upload,
  Users,
  X,
  AlertTriangle,
  Sparkles,
  Check,
  Ban,
  PauseCircle,
  Play,
  Layers,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';

const QUIZ_CATEGORIES = [
  'Japanese food culture',
  'Nepali food culture',
  'Indian cuisine',
  'Korean cuisine',
  'Chinese cuisine',
  'Italian cuisine',
  'Thai cuisine',
  'Mexican cuisine',
  'French cuisine',
  'International food culture',
  'Traditional dishes',
  'Ingredients and spices',
  'Cooking techniques',
  'Food history',
  'Regional specialties',
  'Food traditions and festivals',
];

const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard'] as const;
type QuizDifficulty = (typeof DIFFICULTY_LEVELS)[number];

type SubView = 'list' | 'ai-generator' | 'calendar' | 'history' | 'analytics';

interface QuestionDraft {
  id?: string;
  category: string;
  difficulty: QuizDifficulty;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  imageUrl: string;
}

interface QuizFormState {
  id?: string;
  status?: 'draft' | 'scheduled' | 'published' | 'completed';
  attemptsCount?: number;
  title: string;
  scheduledDate: string;
  category: string;
  questions: QuestionDraft[];
  correctionReason: string;
}

interface DuplicateMatch {
  questionOrder: number;
  prompt: string;
  matchedQuizId: string;
  matchedQuizTitle: string;
  matchedScheduledDate: string | null;
  matchedStatus: string;
  matchedQuestionOrder: number;
}

function addDaysYmd(baseYmd: string, offsetDays: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + offsetDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function createEmptyQuestion(category: string): QuestionDraft {
  return {
    category,
    difficulty: 'medium',
    prompt: '',
    options: ['', '', '', ''],
    correctIndex: 0,
    explanation: '',
    imageUrl: '',
  };
}

function createEmptyQuizForm(defaultDate: string): QuizFormState {
  const defaultCategory = 'International food culture';
  return {
    title: '',
    scheduledDate: defaultDate,
    category: defaultCategory,
    questions: [0, 1, 2, 3, 4].map(() => createEmptyQuestion(defaultCategory)),
    correctionReason: '',
  };
}

export default function AdminDailyQuizView() {
  const [subView, setSubView] = useState<SubView>('list');
  const [todayDate, setTodayDate] = useState<string>('');
  const [timezone, setTimezone] = useState<string>('Asia/Tokyo');
  const [quizzes, setQuizzes] = useState<any[]>([]);
  const [historyQuizzes, setHistoryQuizzes] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [horizonDays, setHorizonDays] = useState<7 | 15 | 30>(15);
  const [analyticsDateFilter, setAnalyticsDateFilter] = useState('');

  // AI Daily Quiz Generator state
  const [aiOverview, setAiOverview] = useState<any | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSettingsDraft, setAiSettingsDraft] = useState<{
    enabled: boolean;
    autoPublish: boolean;
    publishTimeJst: string;
    timezone: string;
    aheadDays: number;
    fallbackReserveTarget: number;
    selectedCategories: string[];
    difficultyLevels: QuizDifficulty[];
  } | null>(null);
  const [savingAiSettings, setSavingAiSettings] = useState(false);
  const [generatingAiAction, setGeneratingAiAction] = useState<string | null>(null);
  const [regeneratingKey, setRegeneratingKey] = useState<string | null>(null);
  const [aiQueueFilter, setAiQueueFilter] = useState<'upcoming' | 'pending' | 'reserves' | 'errors'>('upcoming');
  const [expandedAiQuizId, setExpandedAiQuizId] = useState<string | null>(null);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [generateTargetDate, setGenerateTargetDate] = useState<string>('');
  const [generateAsReserve, setGenerateAsReserve] = useState(false);

  // Calendar month cursor
  const [calendarMonth, setCalendarMonth] = useState<string>('');

  // Modals
  const [formModal, setFormModal] = useState<QuizFormState | null>(null);
  const [isPreviewInModal, setIsPreviewInModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingQIndex, setUploadingQIndex] = useState<number | null>(null);
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatch[]>([]);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [previewQuiz, setPreviewQuiz] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 6000);
  };

  const fetchQuizzes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.getQuizzes({
        status: statusFilter !== 'all' ? statusFilter : undefined,
        source: sourceFilter !== 'all' ? sourceFilter : undefined,
        category: categoryFilter !== 'all' ? categoryFilter : undefined,
        q: searchQuery.trim() || undefined,
      });
      setQuizzes(res.data?.quizzes || []);
      const serverToday = res.data?.todayDate || '';
      setTodayDate(serverToday);
      setTimezone(res.data?.timezone || 'Asia/Tokyo');
      if (serverToday && !calendarMonth) {
        setCalendarMonth(serverToday.slice(0, 7));
      }
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || 'Failed to load daily quizzes.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, sourceFilter, categoryFilter, searchQuery, calendarMonth]);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await adminApi.getQuizHistory({
        category: categoryFilter !== 'all' ? categoryFilter : undefined,
        q: searchQuery.trim() || undefined,
      });
      setHistoryQuizzes(res.data?.quizzes || []);
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || 'Failed to load published quiz history.');
    }
  }, [categoryFilter, searchQuery]);

  const fetchAnalytics = useCallback(async () => {
    try {
      const res = await adminApi.getQuizAnalytics({
        date: analyticsDateFilter || undefined,
      });
      setAnalytics(res.data);
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || 'Failed to load quiz analytics.');
    }
  }, [analyticsDateFilter]);

  const fetchAiOverview = useCallback(async () => {
    setAiLoading(true);
    try {
      const res = await adminApi.getAiQuizOverview();
      const data = res.data;
      setAiOverview(data);
      if (data?.settings) {
        setAiSettingsDraft({
          enabled: Boolean(data.settings.enabled),
          autoPublish: Boolean(data.settings.autoPublish),
          publishTimeJst: data.settings.publishTimeJst || '09:00',
          timezone: data.settings.timezone || 'Asia/Tokyo',
          aheadDays: Number(data.settings.aheadDays || 30),
          fallbackReserveTarget: Number(data.settings.fallbackReserveTarget ?? 3),
          selectedCategories: Array.isArray(data.settings.selectedCategories)
            ? data.settings.selectedCategories
            : [...QUIZ_CATEGORIES],
          difficultyLevels: Array.isArray(data.settings.difficultyLevels)
            ? data.settings.difficultyLevels
            : ['easy', 'medium', 'hard'],
        });
      }
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || 'Failed to load AI quiz generator overview.');
    } finally {
      setAiLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchQuizzes();
  }, [fetchQuizzes]);

  useEffect(() => {
    if (subView === 'ai-generator') fetchAiOverview();
    if (subView === 'history') fetchHistory();
    if (subView === 'analytics') fetchAnalytics();
  }, [subView, fetchAiOverview, fetchHistory, fetchAnalytics]);

  // Debounced live duplicate check while editing questions
  useEffect(() => {
    if (!formModal) {
      setDuplicateMatches([]);
      return;
    }
    const prompts = formModal.questions.map((q) => q.prompt.trim());
    if (prompts.every((p) => p.length < 5)) {
      setDuplicateMatches([]);
      return;
    }

    const timer = setTimeout(async () => {
      setCheckingDuplicates(true);
      try {
        const res = await adminApi.checkQuizDuplicates(prompts, formModal.id);
        setDuplicateMatches(res.data?.matches || []);
      } catch {
        // ignore transient network check
      } finally {
        setCheckingDuplicates(false);
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [formModal]);

  const openCreateModal = (prefillDate?: string) => {
    const baseDate = prefillDate || todayDate || new Date().toISOString().slice(0, 10);
    setIsPreviewInModal(false);
    setDuplicateMatches([]);
    setFormModal(createEmptyQuizForm(baseDate));
  };

  const openEditModal = (quiz: any) => {
    const baseQuestions: QuestionDraft[] = [0, 1, 2, 3, 4].map((idx) => {
      const existingQ = quiz.questions?.[idx];
      if (!existingQ) return createEmptyQuestion(quiz.category || 'International food culture');
      const opts = Array.isArray(existingQ.options) ? existingQ.options : [];
      const diff = DIFFICULTY_LEVELS.includes(existingQ.difficulty)
        ? (existingQ.difficulty as QuizDifficulty)
        : 'medium';
      return {
        id: existingQ.id,
        category: existingQ.category || quiz.category || 'International food culture',
        difficulty: diff,
        prompt: existingQ.prompt || '',
        options: [opts[0] || '', opts[1] || '', opts[2] || '', opts[3] || ''],
        correctIndex: Number(existingQ.correctIndex || 0),
        explanation: existingQ.explanation || '',
        imageUrl: existingQ.imageUrl || '',
      };
    });

    setIsPreviewInModal(false);
    setDuplicateMatches([]);
    setFormModal({
      id: quiz.id,
      status: quiz.status,
      attemptsCount: quiz.stats?.totalAttempts || 0,
      title: quiz.title || '',
      scheduledDate: quiz.scheduledDate || '',
      category: quiz.category || 'International food culture',
      questions: baseQuestions,
      correctionReason: '',
    });
  };

  const handleUploadQuestionImage = async (qIdx: number, file: File) => {
    setUploadingQIndex(qIdx);
    try {
      const res = await adminApi.uploadMedia(file);
      const url = res.data?.url;
      if (url && formModal) {
        setFormModal((prev) => {
          if (!prev) return prev;
          const nextQuestions = [...prev.questions];
          nextQuestions[qIdx] = { ...nextQuestions[qIdx], imageUrl: url };
          return { ...prev, questions: nextQuestions };
        });
      }
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || 'Image upload failed.');
    } finally {
      setUploadingQIndex(null);
    }
  };

  const handleSaveQuiz = async (targetStatus: 'draft' | 'scheduled') => {
    if (!formModal) return;
    setSaving(true);
    try {
      const payload: any = {
        title: formModal.title.trim(),
        scheduledDate: formModal.scheduledDate.trim() || null,
        category: formModal.category,
        questions: formModal.questions.map((q, idx) => ({
          id: q.id,
          questionOrder: idx + 1,
          category: q.category || formModal.category,
          difficulty: q.difficulty || 'medium',
          prompt: q.prompt.trim(),
          options: q.options.map((o) => o.trim()),
          correctIndex: q.correctIndex,
          explanation: q.explanation.trim(),
          imageUrl: q.imageUrl.trim() || null,
        })),
      };

      const isLockedPublished =
        formModal.status === 'published' && (formModal.attemptsCount || 0) > 0;
      if (!isLockedPublished) {
        payload.status = targetStatus;
      } else if (formModal.correctionReason.trim()) {
        payload.correctionReason = formModal.correctionReason.trim();
      }

      if (formModal.id) {
        await adminApi.updateQuiz(formModal.id, payload);
        showBanner('success', 'Daily Food Quiz updated and saved.');
      } else {
        await adminApi.createQuiz(payload);
        showBanner(
          'success',
          targetStatus === 'scheduled'
            ? `Quiz scheduled for ${formModal.scheduledDate}.`
            : 'Quiz draft saved.'
        );
      }

      setFormModal(null);
      await fetchQuizzes();
      if (subView === 'history') await fetchHistory();
      if (subView === 'analytics') await fetchAnalytics();
    } catch (err: any) {
      if (err?.response?.data?.duplicates) {
        setDuplicateMatches(err.response.data.duplicates);
      }
      showBanner('error', err?.response?.data?.error || 'Failed to save Daily Food Quiz.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublishNow = async (quiz: any) => {
    try {
      await adminApi.publishQuizNow(quiz.id);
      showBanner('success', `"${quiz.title}" is now live for today (${todayDate})!`);
      await fetchQuizzes();
      if (subView === 'ai-generator') await fetchAiOverview();
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || 'Could not publish quiz.');
    }
  };

  const handleDeleteQuiz = async () => {
    if (!deleteTarget) return;
    try {
      await adminApi.deleteQuiz(deleteTarget.id);
      showBanner('success', `Deleted "${deleteTarget.title}".`);
      setDeleteTarget(null);
      await fetchQuizzes();
      if (subView === 'ai-generator') await fetchAiOverview();
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || 'Could not delete quiz.');
      setDeleteTarget(null);
    }
  };

  const handleSaveAiSettings = async () => {
    if (!aiSettingsDraft) return;
    setSavingAiSettings(true);
    try {
      await adminApi.updateAiQuizSettings(aiSettingsDraft);
      showBanner('success', 'AI Daily Quiz Generator settings saved.');
      await Promise.all([fetchAiOverview(), fetchQuizzes()]);
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || 'Could not save AI settings.');
    } finally {
      setSavingAiSettings(false);
    }
  };

  const handleGenerateAiNow = async () => {
    setGeneratingAiAction('single');
    try {
      const payload = generateAsReserve
        ? { saveAsFallbackReserve: true }
        : {
            targetDate: generateTargetDate.trim() || null,
            saveAsFallbackReserve: !generateTargetDate.trim(),
          };
      const res = await adminApi.generateAiQuizNow(payload);
      const r = res.data?.result;
      if (r?.allValid) {
        showBanner(
          'success',
          `Generated & verified 5-question AI quiz (${r.status}${payload.targetDate ? ` for ${payload.targetDate}` : ' in reserve pool'}).`
        );
      } else {
        showBanner(
          'error',
          `Generated quiz saved as draft with validation issues: ${(r?.validationErrors || []).join('; ')}`
        );
      }
      await Promise.all([fetchAiOverview(), fetchQuizzes()]);
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || 'AI quiz generation failed.');
    } finally {
      setGeneratingAiAction(null);
    }
  };

  const handleGenerateAiBatch = async (days: 7 | 15 | 30) => {
    setGeneratingAiAction(`batch-${days}`);
    try {
      const res = await adminApi.generateAiQuizBatch({
        days,
        startDate: todayDate || undefined,
        includeFallbackReserve: true,
      });
      const r = res.data?.result;
      showBanner(
        r?.rejectedCount > 0 && r?.validatedCount === 0 ? 'error' : 'success',
        `AI ${days}-Day Generation complete: ${r?.validatedCount || 0} validated, ${r?.skippedExistingCount || 0} already covered, ${r?.rejectedCount || 0} rejected.`
      );
      await Promise.all([fetchAiOverview(), fetchQuizzes()]);
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || `Failed to generate ${days}-day quizzes.`);
    } finally {
      setGeneratingAiAction(null);
    }
  };

  const handleRunSchedulerTick = async () => {
    setGeneratingAiAction('scheduler');
    try {
      await adminApi.triggerAiQuizSchedulerTick();
      showBanner('success', 'Scheduler check executed (Asia/Tokyo time enforced).');
      await Promise.all([fetchAiOverview(), fetchQuizzes()]);
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || 'Scheduler check failed.');
    } finally {
      setGeneratingAiAction(null);
    }
  };

  const handleRegenerateQuestion = async (quizId: string, questionOrder: number) => {
    const key = `${quizId}:${questionOrder}`;
    setRegeneratingKey(key);
    try {
      const res = await adminApi.regenerateQuizQuestion(quizId, questionOrder);
      showBanner('success', `Question ${questionOrder} regenerated and factually verified.`);
      if (previewQuiz && previewQuiz.id === quizId && res.data?.quiz) {
        setPreviewQuiz(res.data.quiz);
      }
      await Promise.all([fetchAiOverview(), fetchQuizzes()]);
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || `Failed to regenerate Q${questionOrder}.`);
    } finally {
      setRegeneratingKey(null);
    }
  };

  const handleReviewAiQuiz = async (
    quizId: string,
    action: 'approve' | 'reject' | 'pause',
    scheduledDate?: string | null
  ) => {
    try {
      await adminApi.reviewAiQuiz(quizId, { action, scheduledDate });
      showBanner(
        'success',
        action === 'approve'
          ? 'Quiz approved and ready for schedule.'
          : action === 'reject'
          ? 'Quiz rejected and removed from schedule.'
          : 'Quiz paused to draft.'
      );
      await Promise.all([fetchAiOverview(), fetchQuizzes()]);
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || `Failed to ${action} quiz.`);
    }
  };

  const quizzesByDate = useMemo(() => {
    const map = new Map<string, any>();
    for (const q of quizzes) {
      if (q.scheduledDate && q.status !== 'draft') {
        map.set(q.scheduledDate, q);
      }
    }
    return map;
  }, [quizzes]);

  // Horizon strip for upcoming 7 / 15 / 30 days
  const upcomingHorizonSlots = useMemo(() => {
    if (!todayDate) return [];
    const list: Array<{ date: string; quiz: any | null }> = [];
    for (let i = 0; i < horizonDays; i++) {
      const d = addDaysYmd(todayDate, i);
      list.push({ date: d, quiz: quizzesByDate.get(d) || null });
    }
    return list;
  }, [todayDate, horizonDays, quizzesByDate]);

  // Monthly calendar grid
  const calendarDays = useMemo(() => {
    const activeYm = calendarMonth || (todayDate ? todayDate.slice(0, 7) : '2026-01');
    const [y, m] = activeYm.split('-').map(Number);
    const firstDay = new Date(Date.UTC(y, m - 1, 1));
    const startWeekday = (firstDay.getUTCDay() + 6) % 7; // Mon = 0 .. Sun = 6
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: Array<{ date: string | null; dayNum?: number; quiz?: any }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ date: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ date: ymd, dayNum: d, quiz: quizzesByDate.get(ymd) || null });
    }
    return cells;
  }, [calendarMonth, todayDate, quizzesByDate]);

  const shiftMonth = (delta: number) => {
    const activeYm = calendarMonth || (todayDate ? todayDate.slice(0, 7) : '2026-01');
    const [y, m] = activeYm.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    setCalendarMonth(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`);
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case 'published':
        return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
      case 'scheduled':
        return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
      case 'completed':
        return 'bg-sky-500/20 text-sky-300 border-sky-500/30';
      default:
        return 'bg-slate-700/60 text-slate-300 border-slate-600';
    }
  };

  const isLockedPublishedInModal =
    formModal?.status === 'published' && (formModal?.attemptsCount || 0) > 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2.5">
            <Trophy className="w-6 h-6 text-amber-400" />
            <span>Daily Food Quiz Management</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            Schedule 5-question daily food quizzes, prevent duplicate questions, and monitor points &amp; scores. Active date: <strong className="text-slate-200">{todayDate || '—'}</strong> ({timezone})
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-shrink-0">
          <button
            type="button"
            onClick={() => {
              fetchQuizzes();
              if (subView === 'ai-generator') fetchAiOverview();
              if (subView === 'history') fetchHistory();
              if (subView === 'analytics') fetchAnalytics();
            }}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading || aiLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-sm transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Daily Quiz</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-700 text-emerald-200'
              : 'bg-rose-950/70 border-rose-700 text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-2 flex-wrap border-b border-slate-800 pb-3">
        {[
          { key: 'list' as SubView, label: 'Quizzes & Advance Queue', icon: FileText },
          { key: 'ai-generator' as SubView, label: 'AI Daily Quiz Generator', icon: Sparkles },
          { key: 'calendar' as SubView, label: 'Quiz Calendar', icon: Calendar },
          { key: 'history' as SubView, label: 'Published History', icon: History },
          { key: 'analytics' as SubView, label: 'Quiz Analytics', icon: BarChart3 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subView === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubView(tab.key)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                active
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Filters (List & History) */}
      {(subView === 'list' || subView === 'history') && (
        <div className="flex flex-wrap items-center gap-3 bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-500 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search quiz title, category, or YYYY-MM-DD..."
              className="w-full ps-9 pe-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-red-500"
            />
          </div>

          {subView === 'list' && (
            <>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="all">All Statuses</option>
                <option value="published">Published (Live Today)</option>
                <option value="scheduled">Scheduled (Upcoming)</option>
                <option value="draft">Drafts &amp; Reserves</option>
                <option value="completed">Completed (Past)</option>
              </select>

              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="all">All Sources</option>
                <option value="ai">AI Generated</option>
                <option value="manual">Manual</option>
              </select>
            </>
          )}

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
          >
            <option value="all">All Food Categories</option>
            {QUIZ_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* VIEW 1: QUIZZES LIST + UPCOMING 7/15/30-DAY SCHEDULE STRIP */}
      {subView === 'list' && (
        <div className="space-y-6">
          {/* Quick 7 / 15 / 30 Day Advance Scheduling Strip */}
          {todayDate && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-400" />
                    <span>Advance Schedule Coverage ({horizonDays} Days)</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Click any open date slot to immediately create and schedule a 5-question quiz.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {([7, 15, 30] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setHorizonDays(days)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums transition ${
                        horizonDays === days
                          ? 'bg-red-600 text-white'
                          : 'bg-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {days}d
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7 gap-2">
                {upcomingHorizonSlots.map((slot) => (
                  <button
                    key={slot.date}
                    type="button"
                    onClick={() =>
                      slot.quiz
                        ? setPreviewQuiz(slot.quiz)
                        : openCreateModal(slot.date)
                    }
                    className={`p-2.5 rounded-xl border text-left transition ${
                      slot.quiz
                        ? slot.quiz.status === 'published'
                          ? 'bg-emerald-950/40 border-emerald-700/60 hover:border-emerald-500'
                          : 'bg-amber-950/30 border-amber-700/50 hover:border-amber-500'
                        : 'bg-slate-950/70 border-slate-800 hover:border-red-500/60'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-300">
                      <span>{slot.date.slice(5)}</span>
                      {slot.date === todayDate && (
                        <span className="text-[9px] font-bold px-1 rounded bg-red-600 text-white">
                          TODAY
                        </span>
                      )}
                    </div>
                    {slot.quiz ? (
                      <div className="mt-1 text-[11px] font-bold text-white truncate">
                        {slot.quiz.title}
                      </div>
                    ) : (
                      <div className="mt-1 text-[11px] text-slate-500 flex items-center gap-1">
                        <Plus className="w-3 h-3" /> Schedule
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quizzes Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading quizzes...</div>
            ) : quizzes.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-bold text-slate-200">No Daily Food Quizzes found</p>
                <p className="text-xs text-slate-400">
                  Create your first 5-question quiz and schedule it for today or upcoming dates.
                </p>
                <button
                  type="button"
                  onClick={() => openCreateModal()}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition"
                >
                  Create Daily Quiz
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px] tracking-wider">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Quiz Title</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4 text-right">Questions</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Attempts / 5-5</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {quizzes.map((quiz) => (
                      <tr key={quiz.id} className="hover:bg-slate-800/30 transition">
                        <td className="py-3 px-4 font-mono text-slate-300 whitespace-nowrap">
                          {quiz.scheduledDate || (quiz.isFallbackReserve ? 'Reserve Pool' : 'Unscheduled')}
                        </td>
                        <td className="py-3 px-4 max-w-[280px]">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white truncate">{quiz.title}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase flex-shrink-0 ${
                                quiz.source === 'ai'
                                  ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                                  : 'bg-slate-800 text-slate-400 border border-slate-700'
                              }`}
                            >
                              {quiz.source === 'ai' ? 'AI' : 'Manual'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                          {quiz.category}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <span
                            className={
                              quiz.questionCount === 5 && quiz.isCompleteReady
                                ? 'text-emerald-400 font-bold'
                                : 'text-amber-400 font-bold'
                            }
                          >
                            {quiz.questionCount}/5
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${statusBadge(
                                quiz.status
                              )}`}
                            >
                              {quiz.status}
                            </span>
                            {quiz.validationStatus && quiz.validationStatus !== 'valid' && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                                  quiz.validationStatus === 'approved'
                                    ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50'
                                    : 'bg-rose-950/60 text-rose-300 border-rose-700/50'
                                }`}
                              >
                                {quiz.validationStatus}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                          {quiz.stats?.totalAttempts || 0} / {quiz.stats?.perfectScores || 0}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewQuiz(quiz)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                              title="Preview Questions"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>

                            {quiz.status !== 'completed' && (
                              <button
                                type="button"
                                onClick={() => openEditModal(quiz)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                                title={
                                  quiz.status === 'published' && quiz.stats?.totalAttempts > 0
                                    ? 'Safe Correction (Answers Locked)'
                                    : 'Edit Quiz'
                                }
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {(quiz.status === 'draft' || quiz.status === 'scheduled') &&
                              quiz.isCompleteReady && (
                                <button
                                  type="button"
                                  onClick={() => handlePublishNow(quiz)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-600/40 text-[10px] font-bold"
                                  title="Publish for Today"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>Publish Today</span>
                                </button>
                              )}

                            {(quiz.status === 'draft' || quiz.status === 'scheduled') &&
                              (quiz.stats?.totalAttempts || 0) === 0 && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(quiz)}
                                  className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 text-rose-400"
                                  title="Delete Quiz"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 1B: AI DAILY QUIZ GENERATOR DASHBOARD */}
      {subView === 'ai-generator' && (
        <div className="space-y-6">
          {/* KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                label: 'Schedule Coverage',
                value: `${aiOverview?.stats?.coverageDaysAhead ?? 0} / ${aiSettingsDraft?.aheadDays ?? 30}d`,
                sub: aiOverview?.clock
                  ? `JST Clock: ${aiOverview.clock.dateStr} ${aiOverview.clock.hhmm}`
                  : 'Asia/Tokyo',
                icon: Calendar,
              },
              {
                label: 'Upcoming AI & Scheduled',
                value: aiOverview?.stats?.upcomingScheduledCount ?? 0,
                sub: `Auto-publish at ${aiSettingsDraft?.publishTimeJst || '09:00'} JST`,
                icon: Clock,
              },
              {
                label: 'Fallback Reserves Ready',
                value: `${aiOverview?.stats?.fallbackReserveCount ?? 0} / ${aiSettingsDraft?.fallbackReserveTarget ?? 3}`,
                sub: 'Validated unpublished backups',
                icon: Layers,
              },
              {
                label: 'Review & Errors',
                value: `${aiOverview?.stats?.pendingReviewCount ?? 0} / ${aiOverview?.stats?.validationErrorCount ?? 0}`,
                sub: 'Pending review / Validation issues',
                icon: ShieldCheck,
              },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div
                  key={kpi.label}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>{kpi.label}</span>
                    <Icon className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="text-xl font-black text-white font-mono tabular-nums">
                    {kpi.value}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                    {kpi.sub}
                  </div>
                </div>
              );
            })}
          </div>

          {aiOverview?.settings?.lastErrorMessage && (
            <div className="rounded-2xl border border-amber-600/40 bg-amber-950/30 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold">
                  Last AI Generation Notice ({aiOverview.settings.lastErrorAt?.slice(0, 19).replace('T', ' ')} UTC)
                </div>
                <div className="text-amber-200/80">{aiOverview.settings.lastErrorMessage}</div>
              </div>
            </div>
          )}

          {/* Generation Triggers + Configuration Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Instant & Batch Triggers */}
            <div className="xl:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <span>Automatic AI Quiz Generation</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Generates 5 unique food questions with 4 options, explanation, and 2-pass factual &amp; duplicate verification.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 space-y-3">
                <div className="text-xs font-bold text-slate-200">
                  Instant 5-Question Generation
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    disabled={generateAsReserve}
                    value={generateTargetDate}
                    onChange={(e) => setGenerateTargetDate(e.target.value)}
                    className="flex-1 min-w-[150px] px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white disabled:opacity-50"
                  />
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generateAsReserve}
                      onChange={(e) => setGenerateAsReserve(e.target.checked)}
                      className="accent-red-500"
                    />
                    <span>Save as Fallback Reserve</span>
                  </label>
                </div>
                <button
                  type="button"
                  disabled={generatingAiAction !== null}
                  onClick={handleGenerateAiNow}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold transition"
                >
                  <Sparkles className={`w-4 h-4 ${generatingAiAction === 'single' ? 'animate-spin' : ''}`} />
                  <span>
                    {generatingAiAction === 'single'
                      ? 'Generating & Fact-Checking 5 Questions...'
                      : 'Generate 5 Questions Now'}
                  </span>
                </button>
              </div>

              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-slate-200">
                  Ahead-of-Time Batch Scheduling
                </div>
                <p className="text-[11px] text-slate-400">
                  Automatically fills open calendar days from today ({todayDate || 'today'}) and tops up validated fallback reserves.
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {([7, 15, 30] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      disabled={generatingAiAction !== null}
                      onClick={() => handleGenerateAiBatch(days)}
                      className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 text-xs font-bold text-white transition tabular-nums"
                    >
                      {generatingAiAction === `batch-${days}` ? 'Running...' : `Generate ${days} Days`}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={generatingAiAction !== null}
                onClick={handleRunSchedulerTick}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 disabled:opacity-50 transition"
              >
                <Play className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  {generatingAiAction === 'scheduler'
                    ? 'Running Scheduler Check...'
                    : 'Run Daily Scheduler Check Now'}
                </span>
              </button>
            </div>

            {/* Settings Panel */}
            <div className="xl:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-white">
                    Automation, Schedule &amp; Content Controls
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Configure daily publishing time in Asia/Tokyo, category rotation, and difficulty mix.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingAiSettings || !aiSettingsDraft}
                  onClick={handleSaveAiSettings}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-xs font-bold text-white transition"
                >
                  {savingAiSettings ? 'Saving...' : 'Save Configuration'}
                </button>
              </div>

              {aiSettingsDraft && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-center justify-between gap-3 rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 cursor-pointer">
                      <div>
                        <div className="text-xs font-bold text-white">Enable AI Generation</div>
                        <div className="text-[10px] text-slate-400">
                          Background replenishment up to {aiSettingsDraft.aheadDays} days ahead
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={aiSettingsDraft.enabled}
                        onChange={(e) =>
                          setAiSettingsDraft({ ...aiSettingsDraft, enabled: e.target.checked })
                        }
                        className="w-4 h-4 accent-red-500"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-3 rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 cursor-pointer">
                      <div>
                        <div className="text-xs font-bold text-white">Auto-Publish After Validation</div>
                        <div className="text-[10px] text-slate-400">
                          Off = require Admin approval before publishing
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={aiSettingsDraft.autoPublish}
                        onChange={(e) =>
                          setAiSettingsDraft({ ...aiSettingsDraft, autoPublish: e.target.checked })
                        }
                        className="w-4 h-4 accent-emerald-500"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-300">
                        Daily Publish Time (JST)
                      </label>
                      <input
                        type="time"
                        value={aiSettingsDraft.publishTimeJst}
                        onChange={(e) =>
                          setAiSettingsDraft({ ...aiSettingsDraft, publishTimeJst: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-300">
                        Horizon Days Ahead
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={aiSettingsDraft.aheadDays}
                        onChange={(e) =>
                          setAiSettingsDraft({
                            ...aiSettingsDraft,
                            aheadDays: Math.max(1, Math.min(60, Number(e.target.value) || 30)),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono tabular-nums"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-300">
                        Fallback Reserve Pool Target
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={15}
                        value={aiSettingsDraft.fallbackReserveTarget}
                        onChange={(e) =>
                          setAiSettingsDraft({
                            ...aiSettingsDraft,
                            fallbackReserveTarget: Math.max(
                              0,
                              Math.min(15, Number(e.target.value) || 0)
                            ),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Difficulty Selection */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-300">
                      Difficulty Levels
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {DIFFICULTY_LEVELS.map((diff) => {
                        const selected = aiSettingsDraft.difficultyLevels.includes(diff);
                        return (
                          <button
                            key={diff}
                            type="button"
                            onClick={() => {
                              const next = selected
                                ? aiSettingsDraft.difficultyLevels.filter((d) => d !== diff)
                                : [...aiSettingsDraft.difficultyLevels, diff];
                              if (next.length > 0) {
                                setAiSettingsDraft({ ...aiSettingsDraft, difficultyLevels: next });
                              }
                            }}
                            className={`px-3 py-1.5 rounded-xl border text-xs font-bold capitalize transition ${
                              selected
                                ? 'bg-amber-500/20 border-amber-500/60 text-amber-200'
                                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            {diff}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Category Multi-Select */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-300">
                        Culinary Topics ({aiSettingsDraft.selectedCategories.length}/{QUIZ_CATEGORIES.length} active)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAiSettingsDraft({
                            ...aiSettingsDraft,
                            selectedCategories: [...QUIZ_CATEGORIES],
                          })
                        }
                        className="text-[11px] font-bold text-amber-400 hover:underline"
                      >
                        Select All Topics
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUIZ_CATEGORIES.map((topic) => {
                        const active = aiSettingsDraft.selectedCategories.includes(topic);
                        return (
                          <button
                            key={topic}
                            type="button"
                            onClick={() => {
                              const next = active
                                ? aiSettingsDraft.selectedCategories.filter((c) => c !== topic)
                                : [...aiSettingsDraft.selectedCategories, topic];
                              if (next.length > 0) {
                                setAiSettingsDraft({
                                  ...aiSettingsDraft,
                                  selectedCategories: next,
                                });
                              }
                            }}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${
                              active
                                ? 'bg-red-600/20 border-red-500/60 text-red-200'
                                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {topic}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Upcoming / Pending / Reserve / Validation Error Queue */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-black text-white">
                Generated Quiz Queue &amp; Quality Review
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  {
                    key: 'upcoming' as const,
                    label: `Upcoming (${aiOverview?.upcomingQuizzes?.length ?? 0})`,
                  },
                  {
                    key: 'pending' as const,
                    label: `Pending Review (${aiOverview?.pendingReview?.length ?? 0})`,
                  },
                  {
                    key: 'reserves' as const,
                    label: `Fallback Reserves (${aiOverview?.fallbackReserves?.length ?? 0})`,
                  },
                  {
                    key: 'errors' as const,
                    label: `Validation Issues (${aiOverview?.validationIssues?.length ?? 0})`,
                  },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setAiQueueFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                      aiQueueFilter === tab.key
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const activeList: any[] =
                aiQueueFilter === 'upcoming'
                  ? aiOverview?.upcomingQuizzes || []
                  : aiQueueFilter === 'pending'
                  ? aiOverview?.pendingReview || []
                  : aiQueueFilter === 'reserves'
                  ? aiOverview?.fallbackReserves || []
                  : aiOverview?.validationIssues || [];

              if (activeList.length === 0) {
                return (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-8 text-center text-xs text-slate-400">
                    No quizzes in this queue right now.
                  </div>
                );
              }

              return (
                <div className="space-y-3">
                  {activeList.map((quiz) => {
                    const isExpanded = expandedAiQuizId === quiz.id;
                    const isMutable = quiz.status !== 'published' && quiz.status !== 'completed';
                    return (
                      <div
                        key={quiz.id}
                        className="rounded-2xl border border-slate-800 bg-slate-950/70 overflow-hidden"
                      >
                        <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="font-mono font-bold text-amber-300">
                                {quiz.scheduledDate || (quiz.isFallbackReserve ? 'Reserve Pool' : 'Draft')}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${statusBadge(
                                  quiz.status
                                )}`}
                              >
                                {quiz.status}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                                  quiz.validationStatus === 'approved' || quiz.validationStatus === 'valid'
                                    ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
                                    : 'bg-rose-950/60 border-rose-700/60 text-rose-300'
                                }`}
                              >
                                {quiz.validationStatus || 'valid'}
                              </span>
                              <span className="text-slate-400">{quiz.category}</span>
                              {quiz.difficultyMix && (
                                <span className="text-slate-500 capitalize">
                                  • {quiz.difficultyMix}
                                </span>
                              )}
                            </div>
                            <div className="text-sm font-black text-white truncate">
                              {quiz.title}
                            </div>
                            {Array.isArray(quiz.validationErrors) &&
                              quiz.validationErrors.length > 0 && (
                                <div className="text-[11px] text-rose-300">
                                  {quiz.validationErrors.join(' | ')}
                                </div>
                              )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedAiQuizId(isExpanded ? null : quiz.id)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                              <span>{quiz.questions?.length || 0}/5 Questions</span>
                            </button>

                            {isMutable && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(quiz)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleReviewAiQuiz(quiz.id, 'approve', quiz.scheduledDate)
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-600/40 text-xs font-bold text-emerald-300"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Approve</span>
                                </button>
                                {quiz.status === 'scheduled' && (
                                  <button
                                    type="button"
                                    onClick={() => handleReviewAiQuiz(quiz.id, 'pause')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 border border-amber-600/40 text-xs font-bold text-amber-300"
                                  >
                                    <PauseCircle className="w-3.5 h-3.5" />
                                    <span>Pause</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleReviewAiQuiz(quiz.id, 'reject')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 border border-rose-700/40 text-xs font-bold text-rose-300"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>Reject</span>
                                </button>
                                {quiz.validationStatus !== 'rejected' &&
                                  (quiz.questions?.length || 0) === 5 && (
                                    <button
                                      type="button"
                                      onClick={() => handlePublishNow(quiz)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-bold text-white"
                                    >
                                      <Send className="w-3 h-3" />
                                      <span>Publish Today</span>
                                    </button>
                                  )}
                              </>
                            )}
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="border-t border-slate-800 p-4 space-y-3 bg-slate-900/50">
                            {(quiz.questions || []).map((q: any) => {
                              const rKey = `${quiz.id}:${q.questionOrder}`;
                              const isRegening = regeneratingKey === rKey;
                              return (
                                <div
                                  key={q.id || q.questionOrder}
                                  className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 space-y-2 text-xs"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-bold text-amber-300">
                                        Q{q.questionOrder} • {q.category}
                                      </span>
                                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold capitalize">
                                        {q.difficulty || 'medium'}
                                      </span>
                                      {q.factVerified && (
                                        <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-700/50 text-emerald-300 text-[10px] font-bold">
                                          Fact-Verified
                                        </span>
                                      )}
                                    </div>
                                    {isMutable && (
                                      <button
                                        type="button"
                                        disabled={isRegening}
                                        onClick={() =>
                                          handleRegenerateQuestion(quiz.id, q.questionOrder)
                                        }
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-200 disabled:opacity-50"
                                      >
                                        <RefreshCw
                                          className={`w-3 h-3 ${isRegening ? 'animate-spin' : ''}`}
                                        />
                                        <span>
                                          {isRegening
                                            ? 'Regenerating...'
                                            : `Regenerate Q${q.questionOrder}`}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                  <p className="font-bold text-white text-sm">{q.prompt}</p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {(q.options || []).map((opt: string, idx: number) => (
                                      <div
                                        key={idx}
                                        className={`px-2.5 py-1.5 rounded-lg border ${
                                          idx === q.correctIndex
                                            ? 'bg-emerald-950/50 border-emerald-700 text-emerald-200 font-bold'
                                            : 'bg-slate-900 border-slate-800 text-slate-400'
                                        }`}
                                      >
                                        {idx + 1}. {opt}
                                      </div>
                                    ))}
                                  </div>
                                  <p className="text-slate-400">
                                    <strong className="text-slate-200">Explanation:</strong>{' '}
                                    {q.explanation}
                                  </p>
                                  {q.validationNote && (
                                    <p className="text-rose-300 text-[11px]">
                                      Validation Note: {q.validationNote}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Generation History & Validation Error Logs */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-white">
                AI Generation History &amp; Validation Logs
              </span>
              <span className="text-[11px] text-slate-400">Last 30 runs</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                    <th className="py-2.5 px-4">Started</th>
                    <th className="py-2.5 px-4">Trigger</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Generated / Valid / Rejected</th>
                    <th className="py-2.5 px-4 text-right">Q Retries</th>
                    <th className="py-2.5 px-4">By</th>
                    <th className="py-2.5 px-4 text-right">Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {(aiOverview?.logs || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No AI quiz generation runs logged yet.
                      </td>
                    </tr>
                  ) : (
                    (aiOverview.logs as any[]).map((log) => {
                      const errCount = Array.isArray(log.errors) ? log.errors.length : 0;
                      const expanded = expandedLogId === log.id;
                      return (
                        <React.Fragment key={log.id}>
                          <tr className="hover:bg-slate-800/30">
                            <td className="py-2.5 px-4 font-mono text-slate-300 whitespace-nowrap">
                              {String(log.startedAt || '').slice(0, 19).replace('T', ' ')}
                            </td>
                            <td className="py-2.5 px-4 text-slate-200">{log.triggerType}</td>
                            <td className="py-2.5 px-4">
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                                  log.status === 'completed'
                                    ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                                    : log.status === 'partial'
                                    ? 'bg-amber-950/60 border-amber-700 text-amber-300'
                                    : log.status === 'running'
                                    ? 'bg-sky-950/60 border-sky-700 text-sky-300'
                                    : 'bg-rose-950/60 border-rose-700 text-rose-300'
                                }`}
                              >
                                {log.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-200">
                              {log.generatedCount} / {log.validatedCount} / {log.rejectedCount}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-300">
                              {log.retriedQuestionsCount}
                            </td>
                            <td className="py-2.5 px-4 text-slate-400">{log.createdBy || 'system'}</td>
                            <td className="py-2.5 px-4 text-right">
                              {errCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => setExpandedLogId(expanded ? null : log.id)}
                                  className="px-2 py-0.5 rounded bg-rose-950/70 border border-rose-700/60 text-[10px] font-bold text-rose-300 hover:bg-rose-900/70"
                                >
                                  {expanded ? 'Hide' : `${errCount} Details`}
                                </button>
                              ) : (
                                <span className="text-slate-500">0</span>
                              )}
                            </td>
                          </tr>
                          {expanded && errCount > 0 && (
                            <tr className="bg-slate-950/90">
                              <td colSpan={7} className="px-4 py-3 space-y-1.5">
                                {log.errors.map((e: any, idx: number) => (
                                  <div
                                    key={idx}
                                    className="text-[11px] text-rose-200 font-mono break-words"
                                  >
                                    [{e.date || 'run'}
                                    {e.questionOrder ? ` Q${e.questionOrder}` : ''} • {e.code}]{' '}
                                    {e.message}
                                  </div>
                                ))}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: QUIZ CALENDAR */}
      {subView === 'calendar' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-black text-white font-mono">
              {calendarMonth || todayDate.slice(0, 7)}
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => todayDate && setCalendarMonth(todayDate.slice(0, 7))}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
              >
                Current Month
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center text-[10px] font-bold uppercase text-slate-400">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {calendarDays.map((cell, idx) => {
              if (!cell.date) {
                return <div key={`empty-${idx}`} className="min-h-[86px] rounded-xl bg-slate-950/30" />;
              }
              const isPast = todayDate ? cell.date < todayDate : false;
              const isToday = cell.date === todayDate;
              const q = cell.quiz;

              return (
                <div
                  key={cell.date}
                  className={`min-h-[92px] rounded-xl border p-2 flex flex-col justify-between transition ${
                    isToday
                      ? 'border-red-500 bg-red-950/20'
                      : q
                      ? 'border-slate-700 bg-slate-800/50'
                      : 'border-slate-800 bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className={isToday ? 'text-red-400 font-bold' : 'text-slate-400'}>
                      {cell.dayNum}
                    </span>
                    {q && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${statusBadge(
                          q.status
                        )}`}
                      >
                        {q.status.slice(0, 4)}
                      </span>
                    )}
                  </div>

                  {q ? (
                    <button
                      type="button"
                      onClick={() => setPreviewQuiz(q)}
                      className="text-left text-[11px] font-bold text-white hover:text-amber-300 line-clamp-2 mt-1"
                    >
                      {q.title}
                    </button>
                  ) : !isPast ? (
                    <button
                      type="button"
                      onClick={() => openCreateModal(cell.date!)}
                      className="mt-2 py-1 rounded-lg bg-slate-800/80 hover:bg-red-600 text-slate-400 hover:text-white text-[10px] font-bold flex items-center justify-center gap-1 transition"
                    >
                      <Plus className="w-3 h-3" /> Add
                    </button>
                  ) : (
                    <span className="text-[10px] text-slate-600">—</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 3: PUBLISHED QUIZ HISTORY */}
      {subView === 'history' && (
        <div className="space-y-3">
          {historyQuizzes.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400">
              No published or completed quiz history yet.
            </div>
          ) : (
            historyQuizzes.map((quiz) => {
              const expanded = expandedHistoryId === quiz.id;
              return (
                <div
                  key={quiz.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedHistoryId(expanded ? null : quiz.id)}
                    className="w-full p-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono text-amber-300 font-bold">
                          {quiz.scheduledDate}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${statusBadge(
                            quiz.status
                          )}`}
                        >
                          {quiz.status}
                        </span>
                        <span className="text-slate-400">{quiz.category}</span>
                      </div>
                      <div className="text-sm font-black text-white">{quiz.title}</div>
                    </div>

                    <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-300">
                      <span>Attempts: {quiz.stats?.totalAttempts || 0}</span>
                      <span>5/5: {quiz.stats?.perfectScores || 0}</span>
                      <span>Avg: {quiz.stats?.averageScore || 0}/5</span>
                    </div>
                  </button>

                  {expanded && (
                    <div className="border-t border-slate-800 p-4 space-y-3 bg-slate-950/60">
                      {quiz.questions?.map((q: any) => (
                        <div
                          key={q.id}
                          className="rounded-xl border border-slate-800 bg-slate-900/90 p-3.5 space-y-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-amber-300">
                              Q{q.questionOrder} • {q.category}
                            </span>
                            <span className="font-mono text-slate-400 tabular-nums">
                              Correct: {q.stats?.correctCount || 0} / {q.stats?.totalAnswers || 0} ({q.stats?.accuracyPct || 0}%)
                            </span>
                          </div>
                          <p className="font-bold text-white text-sm">{q.prompt}</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {(q.options || []).map((opt: string, oIdx: number) => (
                              <div
                                key={oIdx}
                                className={`px-2.5 py-1.5 rounded-lg border ${
                                  oIdx === q.correctIndex
                                    ? 'bg-emerald-950/50 border-emerald-700 text-emerald-200 font-bold'
                                    : 'bg-slate-950 border-slate-800 text-slate-400'
                                }`}
                              >
                                {oIdx + 1}. {opt}
                              </div>
                            ))}
                          </div>
                          <p className="text-slate-400 leading-relaxed">
                            <strong className="text-slate-200">Explanation:</strong> {q.explanation}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* VIEW 4: QUIZ ANALYTICS */}
      {subView === 'analytics' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="text-xs font-bold text-slate-300">
              Filter Analytics by Quiz Date
            </div>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={analyticsDateFilter}
                onChange={(e) => setAnalyticsDateFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100"
              />
              {analyticsDateFilter && (
                <button
                  type="button"
                  onClick={() => setAnalyticsDateFilter('')}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 text-xs font-bold text-slate-300 hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {analytics?.summary && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                {
                  label: 'Participating Users',
                  value: analytics.summary.totalParticipatingUsers,
                  icon: Users,
                },
                {
                  label: 'Completed Quizzes',
                  value: analytics.summary.totalCompletedQuizzes,
                  icon: CheckCircle2,
                },
                {
                  label: 'Perfect Scores (5/5)',
                  value: analytics.summary.totalPerfectScores,
                  icon: Trophy,
                },
                {
                  label: 'Points Awarded',
                  value: analytics.summary.totalPointsAwarded,
                  icon: Award,
                },
                {
                  label: 'Average Score',
                  value: `${analytics.summary.averageScore} / 5`,
                  icon: BarChart3,
                },
              ].map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <div
                    key={kpi.label}
                    className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>{kpi.label}</span>
                      <Icon className="w-4 h-4 text-amber-400" />
                    </div>
                    <div className="text-xl font-black text-white font-mono tabular-nums">
                      {kpi.value}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Daily Participation Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 text-xs font-bold text-white">
              Daily Quiz Participation Breakdown
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Quiz Title</th>
                    <th className="py-2.5 px-4 text-right">Participants</th>
                    <th className="py-2.5 px-4 text-right">Completed</th>
                    <th className="py-2.5 px-4 text-right">Perfect (5/5)</th>
                    <th className="py-2.5 px-4 text-right">Points</th>
                    <th className="py-2.5 px-4 text-right">Avg Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                  {(analytics?.dailyStats || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 font-sans">
                        No quiz participation recorded for this filter.
                      </td>
                    </tr>
                  ) : (
                    analytics.dailyStats.map((d: any) => (
                      <tr key={d.quizId} className="hover:bg-slate-800/30">
                        <td className="py-2.5 px-4 text-amber-300">{d.date}</td>
                        <td className="py-2.5 px-4 font-sans font-bold text-white">
                          {d.quizTitle}
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-200">{d.participants}</td>
                        <td className="py-2.5 px-4 text-right text-slate-200">{d.completedCount}</td>
                        <td className="py-2.5 px-4 text-right text-emerald-400 font-bold">
                          {d.perfectCount}
                        </td>
                        <td className="py-2.5 px-4 text-right text-amber-300">{d.pointsAwarded}</td>
                        <td className="py-2.5 px-4 text-right text-slate-200">
                          {d.averageScore}/5
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Per-Question Correct/Incorrect Stats */}
          {(analytics?.questionStats || []).length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 text-xs font-bold text-white">
                Question-by-Question Correct / Incorrect Counts
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Q#</th>
                      <th className="py-2.5 px-4">Question</th>
                      <th className="py-2.5 px-4 text-right">Correct</th>
                      <th className="py-2.5 px-4 text-right">Incorrect</th>
                      <th className="py-2.5 px-4 text-right">Accuracy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {analytics.questionStats.map((qs: any) => (
                      <tr key={qs.questionId} className="hover:bg-slate-800/30">
                        <td className="py-2.5 px-4 font-mono text-slate-300 whitespace-nowrap">
                          {qs.quizDate}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-amber-300">
                          Q{qs.questionOrder}
                        </td>
                        <td className="py-2.5 px-4 text-slate-200 max-w-md truncate">
                          {qs.prompt}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-emerald-400 tabular-nums">
                          {qs.correctCount}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-rose-400 tabular-nums">
                          {qs.incorrectCount}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-white tabular-nums">
                          {qs.accuracyPct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* CREATE / EDIT 5-QUESTION QUIZ MODAL */}
      {formModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-4xl max-h-[92dvh] bg-slate-900 border border-slate-700 rounded-3xl flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-white">
                  {formModal.id ? 'Edit Daily Food Quiz' : 'Create Daily Food Quiz (5 Questions)'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Every scheduled or published quiz must have exactly 5 complete questions with 4 options and an explanation.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPreviewInModal(!isPreviewInModal)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isPreviewInModal ? 'Back to Editor' : 'Preview 5 Questions'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormModal(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {isLockedPublishedInModal && (
                <div className="rounded-xl border border-amber-600/50 bg-amber-950/40 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold">
                      Published Quiz Protection Active ({formModal.attemptsCount} user attempt(s) recorded)
                    </div>
                    <p className="text-amber-200/80">
                      To protect existing user scores and answers, the publication date, options, and correct answers are locked. You may apply safe typo corrections to titles, prompts, explanations, or images.
                    </p>
                  </div>
                </div>
              )}

              {/* Duplicate Warning Banner */}
              {duplicateMatches.length > 0 && (
                <div className="rounded-xl border border-rose-500/60 bg-rose-950/50 p-3.5 text-xs text-rose-200 space-y-1.5">
                  <div className="font-bold flex items-center gap-2 text-rose-300">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Duplicate Question Warning ({duplicateMatches.length} match)</span>
                  </div>
                  {duplicateMatches.map((m, idx) => (
                    <div key={idx} className="text-[11px] text-rose-200/90">
                      • <strong>Question {m.questionOrder}</strong> matches Q{m.matchedQuestionOrder} in{' '}
                      <strong>&quot;{m.matchedQuizTitle}&quot;</strong> ({m.matchedScheduledDate || m.matchedStatus})
                    </div>
                  ))}
                </div>
              )}

              {isPreviewInModal ? (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 space-y-1">
                    <div className="text-xs font-mono text-amber-300">
                      {formModal.scheduledDate || 'No date selected'} • {formModal.category}
                    </div>
                    <h4 className="text-lg font-black text-white">
                      {formModal.title || 'Untitled Quiz'}
                    </h4>
                  </div>

                  {formModal.questions.map((q, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 space-y-2.5"
                    >
                      <div className="text-xs font-bold text-amber-400">
                        Question {idx + 1} of 5 • {q.category}
                      </div>
                      {q.imageUrl && (
                        <img
                          src={q.imageUrl}
                          alt=""
                          className="w-full max-h-48 object-cover rounded-xl"
                        />
                      )}
                      <p className="text-sm font-bold text-white">{q.prompt || '(No prompt)'}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {q.options.map((opt, oIdx) => (
                          <div
                            key={oIdx}
                            className={`px-3 py-2 rounded-xl border ${
                              oIdx === q.correctIndex
                                ? 'border-emerald-600 bg-emerald-950/40 text-emerald-200 font-bold'
                                : 'border-slate-800 bg-slate-900 text-slate-300'
                            }`}
                          >
                            {oIdx + 1}. {opt || '(Empty)'}
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-slate-400">
                        <strong className="text-slate-200">Explanation:</strong>{' '}
                        {q.explanation || '(None)'}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  {/* Quiz Metadata */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/60 border border-slate-800 rounded-2xl p-4">
                    <div className="sm:col-span-3 md:col-span-1 space-y-1">
                      <label className="text-[11px] font-bold text-slate-300">Quiz Title</label>
                      <input
                        type="text"
                        value={formModal.title}
                        onChange={(e) =>
                          setFormModal({ ...formModal, title: e.target.value })
                        }
                        placeholder="e.g. Street Food Classics of Asia"
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-300">
                        Publication Date ({timezone})
                      </label>
                      <input
                        type="date"
                        disabled={isLockedPublishedInModal}
                        value={formModal.scheduledDate}
                        onChange={(e) =>
                          setFormModal({ ...formModal, scheduledDate: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white disabled:opacity-50"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-300">
                        Primary Food Category
                      </label>
                      <select
                        value={formModal.category}
                        onChange={(e) =>
                          setFormModal({ ...formModal, category: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                      >
                        {!QUIZ_CATEGORIES.includes(formModal.category) && formModal.category && (
                          <option value={formModal.category}>{formModal.category}</option>
                        )}
                        {QUIZ_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {isLockedPublishedInModal && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-300">
                        Correction Reason (Logged in Audit Trail)
                      </label>
                      <input
                        type="text"
                        value={formModal.correctionReason}
                        onChange={(e) =>
                          setFormModal({ ...formModal, correctionReason: e.target.value })
                        }
                        placeholder="e.g. Fixed spelling typo in explanation"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                    </div>
                  )}

                  {/* 5 Questions Builder */}
                  <div className="space-y-4">
                    {formModal.questions.map((q, qIdx) => {
                      const qDup = duplicateMatches.find((m) => m.questionOrder === qIdx + 1);
                      return (
                        <div
                          key={qIdx}
                          className={`rounded-2xl border p-4 space-y-3 ${
                            qDup
                              ? 'border-rose-500/70 bg-rose-950/15'
                              : 'border-slate-800 bg-slate-950/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-black text-amber-400">
                              Question {qIdx + 1} of 5
                            </span>

                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={q.difficulty}
                                onChange={(e) => {
                                  const next = [...formModal.questions];
                                  next[qIdx] = {
                                    ...next[qIdx],
                                    difficulty: e.target.value as QuizDifficulty,
                                  };
                                  setFormModal({ ...formModal, questions: next });
                                }}
                                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200 capitalize"
                              >
                                {DIFFICULTY_LEVELS.map((d) => (
                                  <option key={d} value={d}>
                                    {d}
                                  </option>
                                ))}
                              </select>

                              <select
                                value={q.category}
                                onChange={(e) => {
                                  const next = [...formModal.questions];
                                  next[qIdx] = { ...next[qIdx], category: e.target.value };
                                  setFormModal({ ...formModal, questions: next });
                                }}
                                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                              >
                                {!QUIZ_CATEGORIES.includes(q.category) && q.category && (
                                  <option value={q.category}>{q.category}</option>
                                )}
                                {QUIZ_CATEGORIES.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {qDup && (
                            <div className="text-[11px] text-rose-300 font-semibold flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>
                                Duplicate of &quot;{qDup.matchedQuizTitle}&quot; ({qDup.matchedScheduledDate || qDup.matchedStatus})
                              </span>
                            </div>
                          )}

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-400">
                              Question Prompt
                            </label>
                            <input
                              type="text"
                              value={q.prompt}
                              onChange={(e) => {
                                const next = [...formModal.questions];
                                next[qIdx] = { ...next[qIdx], prompt: e.target.value };
                                setFormModal({ ...formModal, questions: next });
                              }}
                              placeholder={`Enter food quiz question ${qIdx + 1}...`}
                              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {[0, 1, 2, 3].map((optIdx) => (
                              <div key={optIdx} className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name={`correct-${qIdx}`}
                                  disabled={isLockedPublishedInModal}
                                  checked={q.correctIndex === optIdx}
                                  onChange={() => {
                                    const next = [...formModal.questions];
                                    next[qIdx] = { ...next[qIdx], correctIndex: optIdx };
                                    setFormModal({ ...formModal, questions: next });
                                  }}
                                  title="Mark as correct option"
                                  className="accent-emerald-500"
                                />
                                <input
                                  type="text"
                                  disabled={isLockedPublishedInModal}
                                  value={q.options[optIdx]}
                                  onChange={(e) => {
                                    const next = [...formModal.questions];
                                    const opts = [...next[qIdx].options] as [
                                      string,
                                      string,
                                      string,
                                      string,
                                    ];
                                    opts[optIdx] = e.target.value;
                                    next[qIdx] = { ...next[qIdx], options: opts };
                                    setFormModal({ ...formModal, questions: next });
                                  }}
                                  placeholder={`Option ${optIdx + 1}${
                                    q.correctIndex === optIdx ? ' (Correct)' : ''
                                  }`}
                                  className={`flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border text-xs text-white disabled:opacity-50 ${
                                    q.correctIndex === optIdx
                                      ? 'border-emerald-600'
                                      : 'border-slate-700'
                                  }`}
                                />
                              </div>
                            ))}
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-400">
                              Educational Explanation (shown immediately after answer submission)
                            </label>
                            <textarea
                              rows={2}
                              value={q.explanation}
                              onChange={(e) => {
                                const next = [...formModal.questions];
                                next[qIdx] = { ...next[qIdx], explanation: e.target.value };
                                setFormModal({ ...formModal, questions: next });
                              }}
                              placeholder="Short explanation of why the correct answer is right..."
                              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                            />
                          </div>

                          {/* Optional Food Image */}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                            <input
                              type="text"
                              value={q.imageUrl}
                              onChange={(e) => {
                                const next = [...formModal.questions];
                                next[qIdx] = { ...next[qIdx], imageUrl: e.target.value };
                                setFormModal({ ...formModal, questions: next });
                              }}
                              placeholder="Optional food image URL (or upload)"
                              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                            />
                            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer">
                              <Upload className="w-3.5 h-3.5" />
                              <span>
                                {uploadingQIndex === qIdx ? 'Uploading...' : 'Upload Image'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleUploadQuestionImage(qIdx, f);
                                  e.currentTarget.value = '';
                                }}
                              />
                            </label>
                            {q.imageUrl && (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = [...formModal.questions];
                                  next[qIdx] = { ...next[qIdx], imageUrl: '' };
                                  setFormModal({ ...formModal, questions: next });
                                }}
                                className="text-xs text-rose-400 hover:underline"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-950/60">
              <div className="text-[11px] text-slate-400">
                {checkingDuplicates ? 'Checking duplicate questions...' : '5 questions × 4 options'}
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setFormModal(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300"
                >
                  Cancel
                </button>
                {!isLockedPublishedInModal && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveQuiz('draft')}
                    className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Save as Draft
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveQuiz('scheduled')}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-bold text-white disabled:opacity-50"
                >
                  {saving
                    ? 'Saving...'
                    : isLockedPublishedInModal
                    ? 'Save Safe Correction'
                    : 'Schedule Quiz'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STANDALONE PREVIEW MODAL */}
      {previewQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-3xl max-h-[90dvh] bg-slate-900 border border-slate-700 rounded-3xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono text-amber-300">
                    {previewQuiz.scheduledDate || 'Unscheduled'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${statusBadge(
                      previewQuiz.status
                    )}`}
                  >
                    {previewQuiz.status}
                  </span>
                </div>
                <h3 className="text-base font-black text-white mt-0.5">{previewQuiz.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewQuiz(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {(previewQuiz.questions || []).map((q: any) => {
                const rKey = `${previewQuiz.id}:${q.questionOrder}`;
                const isRegening = regeneratingKey === rKey;
                const canRegenerate =
                  previewQuiz.status !== 'published' && previewQuiz.status !== 'completed';
                return (
                  <div
                    key={q.id || q.questionOrder}
                    className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-amber-400">
                          Q{q.questionOrder}. {q.category}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold capitalize">
                          {q.difficulty || 'medium'}
                        </span>
                        {q.factVerified && (
                          <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-700/50 text-emerald-300 text-[10px] font-bold">
                            Fact-Verified
                          </span>
                        )}
                      </div>
                      {canRegenerate && (
                        <button
                          type="button"
                          disabled={isRegening}
                          onClick={() =>
                            handleRegenerateQuestion(previewQuiz.id, q.questionOrder)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${isRegening ? 'animate-spin' : ''}`} />
                          <span>{isRegening ? 'Regenerating...' : 'Regenerate'}</span>
                        </button>
                      )}
                    </div>
                    {q.imageUrl && (
                      <img
                        src={q.imageUrl}
                        alt=""
                        className="w-full max-h-44 object-cover rounded-xl"
                      />
                    )}
                    <p className="text-sm font-bold text-white">{q.prompt}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {(q.options || []).map((opt: string, idx: number) => (
                        <div
                          key={idx}
                          className={`px-3 py-1.5 rounded-xl border ${
                            idx === q.correctIndex
                              ? 'border-emerald-600 bg-emerald-950/40 text-emerald-200 font-bold'
                              : 'border-slate-800 bg-slate-900 text-slate-300'
                          }`}
                        >
                          {idx + 1}. {opt}
                        </div>
                      ))}
                    </div>
                    <p className="text-slate-400">
                      <strong className="text-slate-200">Explanation:</strong> {q.explanation}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white">Delete Quiz?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to delete <strong>&quot;{deleteTarget.title}&quot;</strong>? This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteQuiz}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white"
              >
                Delete Quiz
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
