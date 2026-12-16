import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  History,
  Lock,
  LogIn,
  RefreshCw,
  Sparkles,
  Trophy,
  UtensilsCrossed,
  XCircle,
  BookOpen,
} from 'lucide-react';
import {
  dailyQuizService,
  QuizAnswerSubmitResponseDto,
  QuizQuestionPublicDto,
  TodayQuizPayloadDto,
  UserQuizHistoryItemDto,
} from '../services/api';
import { useAuth, useSocialEvent } from '../context/AuthContext';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export default function DailyQuizPage() {
  const { user, isAuthenticatedActive, refreshMe } = useAuth();
  const [payload, setPayload] = useState<TodayQuizPayloadDto | null>(null);
  const [history, setHistory] = useState<UserQuizHistoryItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingFeedback, setPendingFeedback] = useState<{
    question: QuizQuestionPublicDto;
    response: QuizAnswerSubmitResponseDto;
  } | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const loadQuiz = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await dailyQuizService.getToday();
      setPayload(res.data);
      setSelectedIndex(null);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || 'Could not load Daily Food Quiz.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    if (!isAuthenticatedActive) {
      setHistory([]);
      return;
    }
    try {
      const res = await dailyQuizService.getHistory();
      setHistory(res.data?.history || []);
    } catch {
      setHistory([]);
    }
  }, [isAuthenticatedActive]);

  useEffect(() => {
    loadQuiz();
    loadHistory();
  }, [loadQuiz, loadHistory, user?.id]);

  useSocialEvent('quiz:updated', () => {
    if (!pendingFeedback) {
      loadQuiz();
    }
  });

  const handleSubmitAnswer = async () => {
    if (!payload?.currentQuestion || selectedIndex === null || submitting) return;
    const activeQuestion = payload.currentQuestion;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await dailyQuizService.submitAnswer({
        questionId: activeQuestion.id,
        selectedIndex,
        date: payload.date,
      });
      setPendingFeedback({
        question: activeQuestion,
        response: res.data,
      });
      if (res.data.justAwardedPoint) {
        refreshMe().catch(() => {});
      }
      if (res.data.attempt.status === 'completed') {
        loadHistory();
      }
    } catch (err: any) {
      const code = err?.response?.data?.code;
      setErrorMsg(err?.response?.data?.error || 'Failed to submit your answer.');
      if (
        code === 'QUIZ_DATE_MISMATCH' ||
        code === 'QUESTION_ALREADY_ANSWERED' ||
        code === 'QUIZ_ALREADY_COMPLETED'
      ) {
        setPendingFeedback(null);
        loadQuiz();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdvanceAfterFeedback = async () => {
    setPendingFeedback(null);
    setSelectedIndex(null);
    await loadQuiz();
    if (isAuthenticatedActive) {
      await loadHistory();
    }
  };

  const currentQuestion = payload?.currentQuestion || null;
  const attempt = payload?.attempt || null;
  const isCompleted = !pendingFeedback && attempt?.status === 'completed';
  const liveScore = pendingFeedback
    ? pendingFeedback.response.attempt.score
    : attempt?.score ?? 0;
  const userPoints =
    pendingFeedback?.response.userPoints?.rewardPoints ??
    payload?.userPoints?.rewardPoints ??
    user?.rewardPoints ??
    0;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Top Header Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-[var(--color-brand-primary)] transition"
        >
          <ArrowLeft size={15} />
          <span>Back to Feed</span>
        </Link>

        <div className="flex items-center gap-2.5">
          {isAuthenticatedActive && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-extrabold text-amber-900 tabular-nums">
              <Award size={14} className="text-amber-600" />
              <span>{userPoints} SAVORU Points</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setPendingFeedback(null);
              loadQuiz();
              loadHistory();
            }}
            disabled={loading}
            className="p-2 rounded-xl bg-white border border-gray-200 text-gray-600 hover:text-gray-900 hover:bg-gray-50 transition"
            title="Refresh Quiz"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Hero Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#7c2214] via-[#a33e24] to-orange-600 text-white p-5 sm:p-7 shadow-md relative overflow-hidden">
        <div className="relative z-10 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/15 backdrop-blur-xs text-[11px] font-extrabold uppercase tracking-wide text-amber-200">
              <Flame size={14} className="text-amber-300" />
              <span>SAVORU DAILY FOOD QUIZ</span>
            </span>
            {payload?.date && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-100 tabular-nums">
                <Calendar size={13} />
                <span>{payload.date}</span>
              </span>
            )}
            {payload?.timezone && (
              <span className="text-[11px] text-orange-100/80">
                ({payload.timezone})
              </span>
            )}
          </div>

          <h1 className="text-xl sm:text-3xl font-black tracking-tight leading-tight">
            {payload?.available && payload.quiz
              ? payload.quiz.title
              : 'Daily Culinary Knowledge Challenge'}
          </h1>

          <p className="text-xs sm:text-sm text-orange-50/95 max-w-2xl">
            Answer 5 food questions one by one every day. Achieve a perfect 5/5 score to earn +1 SAVORU Point toward Premium membership!
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <XCircle size={16} className="flex-shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="bg-white rounded-3xl border border-orange-100 p-6 sm:p-8 space-y-4 animate-pulse">
          <div className="h-5 w-48 bg-orange-100 rounded" />
          <div className="h-7 w-3/4 bg-gray-100 rounded" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div className="h-14 bg-gray-100 rounded-2xl" />
            <div className="h-14 bg-gray-100 rounded-2xl" />
            <div className="h-14 bg-gray-100 rounded-2xl" />
            <div className="h-14 bg-gray-100 rounded-2xl" />
          </div>
        </div>
      )}

      {/* State 1: No Quiz Scheduled/Published Today */}
      {!loading && payload && !payload.available && (
        <div className="bg-white rounded-3xl border border-orange-200/80 p-8 sm:p-10 text-center space-y-4 shadow-xs">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-orange-50 border border-orange-200 flex items-center justify-center text-[#a33e24]">
            <Clock size={30} />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-xl font-black text-gray-900">
              {payload.message || "Today's Food Quiz is coming soon!"}
            </h2>
            <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
              Our culinary editors publish a fresh 5-question quiz every day. Please check back later today or explore dishes on the feed!
            </p>
          </div>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/"
              className="px-5 py-2.5 rounded-2xl bg-[var(--color-brand-primary)] text-white text-xs font-bold hover:bg-[#122a24] transition"
            >
              Explore Food Feed
            </Link>
            <Link
              to="/kuji"
              className="px-5 py-2.5 rounded-2xl bg-orange-50 border border-orange-200 text-[#a33e24] text-xs font-bold hover:bg-orange-100 transition"
            >
              Try Food Kuji
            </Link>
          </div>
        </div>
      )}

      {/* State 2: Quiz Available but User Not Signed In */}
      {!loading && payload?.available && (!isAuthenticatedActive || payload.requiresAuth) && (
        <div className="bg-white rounded-3xl border border-orange-200 p-6 sm:p-8 text-center space-y-4 shadow-xs">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-[#a33e24] to-orange-500 text-white flex items-center justify-center shadow-sm">
            <UtensilsCrossed size={26} />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <div className="text-xs font-bold uppercase tracking-wide text-[#a33e24]">
              {payload.quiz?.category} • 5 Questions
            </div>
            <h2 className="text-xl font-black text-gray-900">
              {payload.quiz?.title}
            </h2>
            <p className="text-xs sm:text-sm text-gray-600">
              Sign in to play today&apos;s Daily Food Quiz, track your daily streak, and earn +1 SAVORU Point when you score 5/5!
            </p>
          </div>
          <Link
            to="/auth?redirect=/quiz"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#a33e24] to-orange-600 text-white text-sm font-extrabold shadow-sm hover:from-[#8d331d] hover:to-orange-700 transition"
          >
            <LogIn size={16} />
            <span>Sign In to Start Quiz</span>
          </Link>
        </div>
      )}

      {/* State 3: Authenticated & Quiz Available */}
      {!loading && payload?.available && isAuthenticatedActive && !payload.requiresAuth && payload.quiz && (
        <div className="space-y-6">
          {/* 5-Step Progress Strip */}
          {payload.steps && (
            <div className="bg-white rounded-2xl border border-orange-100 p-4 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-gray-800">
                  <span>{payload.quiz.category}</span>
                  <span className="text-gray-300">•</span>
                  <span className="tabular-nums text-[#a33e24]">
                    Score: {liveScore}/5
                  </span>
                </div>
                <span className="text-xs font-semibold text-gray-500 tabular-nums">
                  {isCompleted
                    ? 'All 5 Questions Completed'
                    : `Question ${pendingFeedback ? pendingFeedback.response.questionOrder : attempt?.currentStep ?? 1} of 5`}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {payload.steps.map((step) => {
                  const isJustSubmitted =
                    pendingFeedback && pendingFeedback.response.questionOrder === step.questionOrder;
                  const answered =
                    step.status === 'answered' || Boolean(isJustSubmitted);
                  const stepCorrect = isJustSubmitted
                    ? pendingFeedback!.response.isCorrect
                    : step.isCorrect;
                  const isCurrent = !pendingFeedback && step.status === 'current';

                  return (
                    <div
                      key={step.questionOrder}
                      className={`rounded-xl border px-2 py-2 flex items-center justify-center gap-1.5 text-xs font-extrabold tabular-nums transition ${
                        answered
                          ? stepCorrect
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-rose-50 border-rose-200 text-rose-700'
                          : isCurrent
                          ? 'bg-orange-50 border-orange-400 text-[#a33e24] ring-2 ring-orange-200'
                          : 'bg-gray-50 border-gray-200 text-gray-400'
                      }`}
                    >
                      {answered ? (
                        stepCorrect ? (
                          <CheckCircle2 size={14} />
                        ) : (
                          <XCircle size={14} />
                        )
                      ) : !isCurrent ? (
                        <Lock size={12} />
                      ) : null}
                      <span>Q{step.questionOrder}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Active Question OR Immediate Post-Submit Feedback */}
          {(pendingFeedback || (!isCompleted && currentQuestion)) && (() => {
            const q = pendingFeedback ? pendingFeedback.question : currentQuestion!;
            const feedback = pendingFeedback ? pendingFeedback.response : null;
            const showImage = Boolean(q.imageUrl && !failedImages[q.id]);

            return (
              <div className="bg-white rounded-3xl border border-orange-200 overflow-hidden shadow-sm">
                {showImage && (
                  <div className="aspect-video max-h-72 w-full bg-orange-50 overflow-hidden">
                    <img
                      src={q.imageUrl!}
                      alt={`Question ${q.questionOrder}`}
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [q.id]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="p-5 sm:p-7 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-orange-50 border border-orange-200 text-xs font-extrabold text-[#a33e24] tabular-nums">
                      Question {q.questionOrder} / 5
                    </span>
                    <span className="text-xs font-bold text-gray-500">
                      {q.category}
                    </span>
                  </div>

                  <h2 className="text-lg sm:text-xl font-black text-gray-900 leading-snug break-words">
                    {q.prompt}
                  </h2>

                  {/* 4 Multiple-Choice Options */}
                  <div className="space-y-2.5">
                    {q.options.map((opt, idx) => {
                      const isSelected = feedback
                        ? feedback.selectedIndex === idx
                        : selectedIndex === idx;
                      const isCorrectOpt = feedback ? feedback.correctIndex === idx : false;

                      let btnStyle =
                        'border-gray-200 bg-white hover:border-orange-300 hover:bg-orange-50/40 text-gray-800';
                      if (feedback) {
                        if (isCorrectOpt) {
                          btnStyle =
                            'border-emerald-500 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-500';
                        } else if (isSelected && !feedback.isCorrect) {
                          btnStyle =
                            'border-rose-400 bg-rose-50 text-rose-950 ring-1 ring-rose-400';
                        } else {
                          btnStyle = 'border-gray-200 bg-gray-50/60 text-gray-500';
                        }
                      } else if (isSelected) {
                        btnStyle =
                          'border-[#a33e24] bg-orange-50/70 text-gray-950 ring-2 ring-orange-200';
                      }

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={Boolean(feedback) || submitting}
                          onClick={() => setSelectedIndex(idx)}
                          className={`w-full text-left p-3.5 sm:p-4 rounded-2xl border transition flex items-center justify-between gap-3 ${btnStyle}`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black flex-shrink-0 ${
                                feedback && isCorrectOpt
                                  ? 'bg-emerald-600 text-white'
                                  : feedback && isSelected && !feedback.isCorrect
                                  ? 'bg-rose-600 text-white'
                                  : isSelected
                                  ? 'bg-[#a33e24] text-white'
                                  : 'bg-gray-100 text-gray-700'
                              }`}
                            >
                              {OPTION_LETTERS[idx] || idx + 1}
                            </span>
                            <span className="text-sm font-bold break-words">
                              {opt}
                            </span>
                          </div>

                          {feedback && isCorrectOpt && (
                            <CheckCircle2
                              size={18}
                              className="text-emerald-600 flex-shrink-0"
                            />
                          )}
                          {feedback && isSelected && !feedback.isCorrect && (
                            <XCircle
                              size={18}
                              className="text-rose-600 flex-shrink-0"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Submit Button OR Immediate Explanation + Next Button */}
                  {!feedback ? (
                    <div className="pt-2 flex items-center justify-end">
                      <button
                        type="button"
                        disabled={selectedIndex === null || submitting}
                        onClick={handleSubmitAnswer}
                        className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-gradient-to-r from-[#a33e24] to-orange-600 hover:from-[#8d331d] hover:to-orange-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-extrabold shadow-sm transition"
                      >
                        {submitting ? 'Submitting...' : 'Submit Answer'}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4 pt-2">
                      <div
                        className={`rounded-2xl border p-4 space-y-2 ${
                          feedback.isCorrect
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                            : 'bg-rose-50 border-rose-200 text-rose-950'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-sm font-black">
                          {feedback.isCorrect ? (
                            <>
                              <CheckCircle2 size={18} className="text-emerald-600" />
                              <span>Correct!</span>
                            </>
                          ) : (
                            <>
                              <XCircle size={18} className="text-rose-600" />
                              <span>
                                Incorrect — Correct Answer: {q.options[feedback.correctIndex]}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm leading-relaxed opacity-90">
                          {feedback.explanation}
                        </p>
                      </div>

                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={handleAdvanceAfterFeedback}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-[var(--color-brand-primary)] hover:bg-[#122a24] text-white text-sm font-extrabold shadow-sm transition"
                        >
                          <span>
                            {feedback.questionOrder < 5
                              ? `Next Question (Q${feedback.questionOrder + 1}/5)`
                              : 'See Final Result'}
                          </span>
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Completed Summary Screen */}
          {isCompleted && payload.resultSummary && (
            <div className="space-y-6">
              <div
                className={`rounded-3xl border p-6 sm:p-8 text-center space-y-4 shadow-sm ${
                  payload.resultSummary.isPerfect
                    ? 'bg-gradient-to-br from-amber-50 via-white to-orange-50 border-amber-300'
                    : 'bg-white border-orange-200'
                }`}
              >
                <div
                  className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center shadow-sm ${
                    payload.resultSummary.isPerfect
                      ? 'bg-gradient-to-tr from-amber-500 to-orange-500 text-white'
                      : 'bg-orange-100 text-[#a33e24]'
                  }`}
                >
                  {payload.resultSummary.isPerfect ? (
                    <Trophy size={30} />
                  ) : (
                    <Sparkles size={28} />
                  )}
                </div>

                <div className="space-y-1.5">
                  <h2 className="text-2xl sm:text-3xl font-black text-gray-900">
                    {payload.resultSummary.title}
                  </h2>
                  <p
                    className={`text-base sm:text-lg font-extrabold ${
                      payload.resultSummary.isPerfect
                        ? 'text-emerald-700'
                        : 'text-[#a33e24]'
                    }`}
                  >
                    {payload.resultSummary.message}
                  </p>
                  <p className="text-xs sm:text-sm text-gray-600 max-w-md mx-auto">
                    {payload.resultSummary.subtext}
                  </p>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                  <Link
                    to="/profile"
                    className="px-5 py-2.5 rounded-2xl bg-[var(--color-brand-primary)] text-white text-xs font-bold hover:bg-[#122a24] transition"
                  >
                    View SAVORU Points ({userPoints} pts)
                  </Link>
                  <Link
                    to="/"
                    className="px-5 py-2.5 rounded-2xl bg-orange-50 border border-orange-200 text-[#a33e24] text-xs font-bold hover:bg-orange-100 transition"
                  >
                    Back to Food Feed
                  </Link>
                </div>
              </div>

              {/* Full Read-Only Answer & Explanation Review */}
              {payload.answeredQuestions && payload.answeredQuestions.length > 0 && (
                <div className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2">
                    <BookOpen size={18} className="text-[#a33e24]" />
                    <h3 className="text-base font-black text-gray-900">
                      Today&apos;s Questions &amp; Explanations
                    </h3>
                  </div>

                  <div className="space-y-3">
                    {payload.answeredQuestions.map((aq) => (
                      <div
                        key={aq.id}
                        className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-gray-700">
                            Q{aq.questionOrder}. {aq.category}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-bold ${
                              aq.isCorrect ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {aq.isCorrect ? (
                              <>
                                <CheckCircle2 size={14} /> Correct
                              </>
                            ) : (
                              <>
                                <XCircle size={14} /> Incorrect
                              </>
                            )}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-gray-900">{aq.prompt}</p>
                        <div className="text-xs space-y-1">
                          <p className="text-gray-600">
                            Your answer:{' '}
                            <strong className={aq.isCorrect ? 'text-emerald-700' : 'text-rose-700'}>
                              {aq.options[aq.selectedIndex]}
                            </strong>
                          </p>
                          {!aq.isCorrect && (
                            <p className="text-emerald-700">
                              Correct answer: <strong>{aq.options[aq.correctIndex]}</strong>
                            </p>
                          )}
                          <p className="text-gray-600 leading-relaxed pt-1">
                            {aq.explanation}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* User's Past Daily Quiz History (Read-Only) */}
      {isAuthenticatedActive && history.length > 0 && (
        <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-3 shadow-xs">
          <div className="flex items-center gap-2">
            <History size={18} className="text-[#a33e24]" />
            <h3 className="text-base font-black text-gray-900">Your Daily Quiz History</h3>
          </div>
          <div className="divide-y divide-gray-100">
            {history.slice(0, 14).map((item) => (
              <div
                key={item.attemptId}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-gray-900 truncate">
                    {item.quizTitle}
                  </div>
                  <div className="text-gray-500 tabular-nums">
                    {item.quizDate} • {item.quizCategory}
                  </div>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0 tabular-nums">
                  <span className="font-extrabold text-gray-800">
                    {item.status === 'completed' ? `${item.score}/5` : 'In Progress'}
                  </span>
                  {item.pointAwarded && (
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
                      +1 Pt
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
