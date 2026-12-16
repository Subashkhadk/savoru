import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import { dailyQuizService, TodayQuizPayloadDto } from '../services/api';
import { useAuth, useSocialEvent } from '../context/AuthContext';

export default function DailyQuizFeedCard() {
  const { user, isAuthenticatedActive } = useAuth();
  const [data, setData] = useState<TodayQuizPayloadDto | null>(null);
  const [loading, setLoading] = useState(true);

  const loadQuizSummary = useCallback(async () => {
    try {
      const res = await dailyQuizService.getToday();
      setData(res.data);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQuizSummary();
  }, [loadQuizSummary, user?.id, isAuthenticatedActive]);

  useSocialEvent('quiz:updated', () => {
    loadQuizSummary();
  });

  useSocialEvent('quiz:completed', () => {
    loadQuizSummary();
  });

  if (loading) {
    return (
      <div className="bg-white rounded-3xl border border-orange-200/80 p-5 shadow-xs animate-pulse">
        <div className="h-4 w-44 bg-orange-100 rounded mb-3" />
        <div className="h-6 w-2/3 bg-gray-100 rounded mb-2" />
        <div className="h-4 w-1/2 bg-gray-100 rounded" />
      </div>
    );
  }

  const isAvailable = Boolean(data?.available && data.quiz);
  const attempt = data?.attempt;
  const isCompleted = attempt?.status === 'completed';
  const isInProgress = attempt?.status === 'in_progress';
  const answeredCount = attempt?.answeredCount ?? 0;
  const currentStep = attempt?.currentStep ?? 1;

  let ctaLabel = 'Start Quiz';
  if (!isAuthenticatedActive) {
    ctaLabel = 'Sign In to Play';
  } else if (isCompleted) {
    ctaLabel = 'View Result';
  } else if (isInProgress && answeredCount > 0) {
    ctaLabel = `Continue Quiz (Q${currentStep}/5)`;
  }

  return (
    <section
      aria-label="SAVORU Daily Food Quiz"
      className="relative overflow-hidden rounded-3xl border border-orange-200 bg-gradient-to-br from-[#fffaf5] via-white to-[#fff2ea] shadow-xs"
    >
      <div className="h-1.5 w-full bg-gradient-to-r from-[#a33e24] via-orange-500 to-amber-400" />

      <div className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#a33e24] text-white text-[11px] font-extrabold uppercase tracking-wide">
              <Flame size={13} className="text-amber-300" />
              <span>SAVORU DAILY FOOD QUIZ</span>
            </span>
            {data?.date && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-gray-600 tabular-nums">
                <Clock size={13} className="text-orange-600" />
                <span>{data.date}</span>
              </span>
            )}
            {isAvailable && data?.quiz?.category && (
              <span className="text-xs font-bold text-[#a33e24] bg-orange-100/80 px-2.5 py-0.5 rounded-lg">
                {data.quiz.category}
              </span>
            )}
          </div>

          {isAvailable && data?.quiz ? (
            <>
              <h2 className="text-lg sm:text-xl font-black text-gray-900 leading-snug break-words">
                {data.quiz.title}
              </h2>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-700">
                <span className="inline-flex items-center gap-1.5 font-bold">
                  <UtensilsCrossed size={14} className="text-orange-600" />
                  <span>5 Questions</span>
                </span>

                {isAuthenticatedActive ? (
                  isCompleted ? (
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 tabular-nums">
                      <CheckCircle2 size={14} />
                      <span>
                        Completed • Score: {attempt?.score ?? 0}/5
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-gray-700 tabular-nums">
                      <span>
                        Question {currentStep} / 5 ({answeredCount} answered)
                      </span>
                    </span>
                  )
                ) : (
                  <span className="text-gray-600 font-medium">
                    Answer 5 sequential questions one-by-one
                  </span>
                )}

                <span className="inline-flex items-center gap-1.5 font-bold text-[#a33e24]">
                  <Award size={14} className="text-amber-600" />
                  {attempt?.pointAwarded ? (
                    <span className="text-emerald-700">Earned +1 SAVORU Point!</span>
                  ) : (
                    <span>Available reward: 1 Point (5/5 score)</span>
                  )}
                </span>
              </div>

              {/* 5-step compact progress bar */}
              {isAuthenticatedActive && data.steps && (
                <div className="flex items-center gap-1.5 pt-1 max-w-sm">
                  {data.steps.map((st) => (
                    <div
                      key={st.questionOrder}
                      className={`h-2 flex-1 rounded-full transition-colors ${
                        st.status === 'answered'
                          ? st.isCorrect
                            ? 'bg-emerald-500'
                            : 'bg-rose-400'
                          : st.status === 'current'
                          ? 'bg-orange-500'
                          : 'bg-gray-200'
                      }`}
                      title={`Question ${st.questionOrder}`}
                    />
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-1">
              <h2 className="text-base sm:text-lg font-extrabold text-gray-900">
                Today&apos;s Food Quiz is coming soon!
              </h2>
              <p className="text-xs text-gray-600">
                Check back soon for 5 new daily food culture questions and your chance to earn +1 SAVORU Point.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 flex-shrink-0">
          {isAvailable ? (
            <Link
              to={isAuthenticatedActive ? '/quiz' : '/auth?redirect=/quiz'}
              className={`inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-extrabold shadow-sm transition whitespace-nowrap ${
                isCompleted
                  ? 'bg-[var(--color-brand-primary)] hover:bg-[#122a24] text-white'
                  : 'bg-gradient-to-r from-[#a33e24] to-orange-600 hover:from-[#8d331d] hover:to-orange-700 text-white'
              }`}
            >
              <Sparkles size={16} />
              <span>{ctaLabel}</span>
              <ChevronRight size={16} />
            </Link>
          ) : (
            <Link
              to="/quiz"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white border border-orange-200 hover:bg-orange-50 text-xs font-bold text-[#a33e24] transition whitespace-nowrap"
            >
              <span>View Quiz Hub</span>
              <ChevronRight size={15} />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
