import crypto from 'crypto';
import { and, asc, desc, eq, inArray, lt, ne, sql } from 'drizzle-orm';
import { pgDb, isCloudSqlConfigured } from '../src/db/index.ts';
import * as schema from '../src/db/schema.ts';
import {
  db,
  getDateStringInTimeZone,
  NotificationItem,
  PointTransaction,
  User,
} from './store.ts';
import { POINTS_TO_YEN_RATE } from './pricing.ts';
import { emitSocialEvent } from './realtime.ts';
import { isGeminiAvailable, sanitizeAdminDiagnosticText } from './aiDiagnostics.ts';
import {
  AI_QUIZ_DIFFICULTIES,
  AI_QUIZ_TOPICS,
  AiQuizGeneratorFn,
  AiQuizVerifierFn,
  generateSingleAiQuiz,
  getAiQuizSettings,
  getClockInTimeZone,
  QuizDifficulty,
  runAiQuizAutoReplenishTick,
} from './aiQuizGenerator.ts';

export const DAILY_QUIZ_CATEGORIES = Array.from(
  new Set([
    ...AI_QUIZ_TOPICS,
    'Japanese Food',
    'Nepali Food',
    'Indian Food',
    'Korean Food',
    'Chinese Food',
    'Italian Food',
    'Thai Food',
    'Mexican Food',
    'French Food',
    'Global Food Culture',
    'International Cuisine',
  ])
);

export type QuizStatus = 'draft' | 'scheduled' | 'published' | 'completed';

export interface QuizQuestionInput {
  id?: string;
  questionOrder?: number;
  category?: string;
  difficulty?: QuizDifficulty | string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  imageUrl?: string | null;
}

export interface QuizSaveInput {
  title: string;
  scheduledDate?: string | null;
  category?: string;
  status?: 'draft' | 'scheduled';
  questions: QuizQuestionInput[];
  allowDuplicate?: boolean;
  correctionReason?: string;
}

export class QuizServiceError extends Error {
  public statusCode: number;
  public code: string;
  public details?: any;

  constructor(statusCode: number, code: string, message: string, details?: any) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function normalizeQuestionPrompt(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isValidDateString(value?: string | null): value is string {
  if (!value || typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function getTodayContext() {
  const settings = db.getSettings();
  const timezone = settings.appTimezone || 'Asia/Tokyo';
  const todayDate = getDateStringInTimeZone(timezone);
  return { timezone, todayDate };
}

function assertCloudSqlReady() {
  if (!isCloudSqlConfigured()) {
    throw new QuizServiceError(
      503,
      'DATABASE_UNAVAILABLE',
      'Persistent Cloud SQL database is required for Daily Food Quiz.'
    );
  }
}

function sanitizeImageUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  throw new QuizServiceError(
    400,
    'INVALID_IMAGE_URL',
    'Question image URL must be an uploaded media path or valid http/https image URL.'
  );
}

interface ValidatedQuestion {
  id: string;
  questionOrder: number;
  category: string;
  difficulty: QuizDifficulty;
  prompt: string;
  normalizedPrompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  imageUrl: string | null;
}

function normalizeDifficulty(raw?: string | null): QuizDifficulty {
  const lower = String(raw || '').trim().toLowerCase();
  return AI_QUIZ_DIFFICULTIES.includes(lower as QuizDifficulty)
    ? (lower as QuizDifficulty)
    : 'medium';
}

function validateAndNormalizeQuestions(
  rawQuestions: QuizQuestionInput[],
  defaultCategory: string,
  requireComplete: boolean
): ValidatedQuestion[] {
  if (!Array.isArray(rawQuestions)) {
    throw new QuizServiceError(400, 'INVALID_QUESTIONS', 'Questions must be an array.');
  }

  if (requireComplete && rawQuestions.length !== 5) {
    throw new QuizServiceError(
      400,
      'EXACT_FIVE_QUESTIONS_REQUIRED',
      `A scheduled or published Daily Food Quiz must contain exactly 5 questions (received ${rawQuestions.length}).`
    );
  }

  if (rawQuestions.length === 0 || rawQuestions.length > 5) {
    throw new QuizServiceError(
      400,
      'INVALID_QUESTION_COUNT',
      'A quiz must have between 1 and 5 questions.'
    );
  }

  const normalizedList: ValidatedQuestion[] = [];
  const seenPromptsInQuiz = new Set<string>();

  for (let i = 0; i < rawQuestions.length; i++) {
    const q = rawQuestions[i] || ({} as QuizQuestionInput);
    const order = i + 1;
    const prompt = String(q.prompt || '').trim();
    const normPrompt = normalizeQuestionPrompt(prompt);
    const category = String(q.category || defaultCategory || 'Global Food Culture').trim() || 'Global Food Culture';
    const difficulty = normalizeDifficulty(q.difficulty);
    const explanation = String(q.explanation || '').trim();
    const imageUrl = sanitizeImageUrl(q.imageUrl);

    const rawOpts = Array.isArray(q.options) ? q.options : [];
    const options = [0, 1, 2, 3].map((idx) => String(rawOpts[idx] ?? '').trim());
    const correctIndex = Number.isInteger(Number(q.correctIndex)) ? Number(q.correctIndex) : 0;

    if (requireComplete) {
      if (!prompt) {
        throw new QuizServiceError(
          400,
          'INCOMPLETE_QUESTION',
          `Question ${order} must include a question prompt.`
        );
      }
      if (rawOpts.length !== 4 || options.some((opt) => !opt)) {
        throw new QuizServiceError(
          400,
          'INVALID_OPTIONS',
          `Question ${order} must have exactly 4 non-empty multiple-choice options.`
        );
      }
      const uniqueOptSet = new Set(options.map((o) => o.toLowerCase()));
      if (uniqueOptSet.size < 4) {
        throw new QuizServiceError(
          400,
          'DUPLICATE_OPTIONS',
          `Question ${order} must have 4 distinct options.`
        );
      }
      if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
        throw new QuizServiceError(
          400,
          'INVALID_CORRECT_INDEX',
          `Question ${order} must specify a valid correct option (1-4).`
        );
      }
      if (!explanation) {
        throw new QuizServiceError(
          400,
          'MISSING_EXPLANATION',
          `Question ${order} must include a short educational explanation.`
        );
      }
    } else {
      if (correctIndex < 0 || correctIndex > 3) {
        throw new QuizServiceError(
          400,
          'INVALID_CORRECT_INDEX',
          `Question ${order} has an invalid correct option index.`
        );
      }
    }

    if (normPrompt) {
      if (seenPromptsInQuiz.has(normPrompt)) {
        throw new QuizServiceError(
          409,
          'DUPLICATE_QUESTION_IN_QUIZ',
          `Question ${order} duplicates another question inside this same quiz.`
        );
      }
      seenPromptsInQuiz.add(normPrompt);
    }

    normalizedList.push({
      id:
        typeof q.id === 'string' && q.id.trim()
          ? q.id.trim()
          : `qq-${Date.now()}-${order}-${crypto.randomBytes(3).toString('hex')}`,
      questionOrder: order,
      category,
      difficulty,
      prompt,
      normalizedPrompt: normPrompt,
      options,
      correctIndex,
      explanation,
      imageUrl,
    });
  }

  return normalizedList;
}

export interface DuplicateMatch {
  questionOrder: number;
  prompt: string;
  matchedQuizId: string;
  matchedQuizTitle: string;
  matchedScheduledDate: string | null;
  matchedStatus: string;
  matchedQuestionOrder: number;
}

export async function findDuplicateQuestions(
  prompts: string[],
  excludeQuizId?: string
): Promise<{ hasDuplicates: boolean; matches: DuplicateMatch[] }> {
  assertCloudSqlReady();
  const normalizedInputs = prompts.map((p, idx) => ({
    order: idx + 1,
    raw: String(p || '').trim(),
    norm: normalizeQuestionPrompt(p),
  }));
  const nonEmptyNorms = Array.from(new Set(normalizedInputs.map((x) => x.norm).filter(Boolean)));
  if (nonEmptyNorms.length === 0) {
    return { hasDuplicates: false, matches: [] };
  }

  const rows = await pgDb
    .select({
      questionId: schema.dailyQuizQuestions.id,
      quizId: schema.dailyQuizQuestions.quizId,
      questionOrder: schema.dailyQuizQuestions.questionOrder,
      prompt: schema.dailyQuizQuestions.prompt,
      normalizedPrompt: schema.dailyQuizQuestions.normalizedPrompt,
      quizTitle: schema.dailyQuizzes.title,
      scheduledDate: schema.dailyQuizzes.scheduledDate,
      quizStatus: schema.dailyQuizzes.status,
    })
    .from(schema.dailyQuizQuestions)
    .innerJoin(schema.dailyQuizzes, eq(schema.dailyQuizQuestions.quizId, schema.dailyQuizzes.id))
    .where(
      and(
        inArray(schema.dailyQuizQuestions.normalizedPrompt, nonEmptyNorms),
        inArray(schema.dailyQuizzes.status, ['scheduled', 'published', 'completed']),
        excludeQuizId ? ne(schema.dailyQuizQuestions.quizId, excludeQuizId) : sql`true`
      )
    );

  const matches: DuplicateMatch[] = [];
  for (const input of normalizedInputs) {
    if (!input.norm) continue;
    for (const r of rows) {
      if (r.normalizedPrompt === input.norm) {
        matches.push({
          questionOrder: input.order,
          prompt: input.raw,
          matchedQuizId: r.quizId,
          matchedQuizTitle: r.quizTitle,
          matchedScheduledDate: r.scheduledDate,
          matchedStatus: r.quizStatus,
          matchedQuestionOrder: r.questionOrder,
        });
      }
    }
  }

  return {
    hasDuplicates: matches.length > 0,
    matches,
  };
}

// Per-user lock prevents concurrent answer submission race conditions
const userQuizLocks = new Map<string, Promise<void>>();

async function withUserQuizLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = userQuizLocks.get(userId) || Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => next);
  userQuizLocks.set(userId, chained);

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (userQuizLocks.get(userId) === chained) {
      userQuizLocks.delete(userId);
    }
  }
}

// ==========================================
// AUTOMATED SCHEDULER & MIDNIGHT SYNC
// ==========================================
let reconcilePromise: Promise<void> | null = null;
let schedulerInterval: ReturnType<typeof setInterval> | null = null;
let replenishInterval: ReturnType<typeof setInterval> | null = null;
let startupReplenishTimer: ReturnType<typeof setTimeout> | null = null;

export async function reconcileDailyQuizSchedule(options?: {
  now?: Date;
  allowLiveAiFallback?: boolean;
  generatorFn?: AiQuizGeneratorFn;
  verifierFn?: AiQuizVerifierFn;
}): Promise<void> {
  if (!isCloudSqlConfigured()) return;
  if (reconcilePromise) {
    await reconcilePromise;
    return;
  }

  reconcilePromise = (async () => {
    await db.ensureLoaded();
    const aiSettings = await getAiQuizSettings();
    const appSettings = db.getSettings();
    const timezone = aiSettings.timezone || appSettings.appTimezone || 'Asia/Tokyo';
    const clock = getClockInTimeZone(timezone, options?.now);
    const todayDate = clock.dateStr;
    const currentHhmm = clock.hhmm;
    const nowIso = (options?.now || new Date()).toISOString();

    type PublishedSummary = {
      id: string;
      title: string;
      scheduledDate: string;
      mode: 'scheduled' | 'ai_live' | 'fallback_reserve';
    };

    let completedCount = 0;

    const tryPublishFromDb = async (
      preferFallbackReserve: boolean
    ): Promise<PublishedSummary | null> => {
      return pgDb.transaction(async (tx): Promise<PublishedSummary | null> => {
        // Advisory transaction lock prevents race conditions across concurrent ticks/requests
        await tx.execute(sql`SELECT pg_advisory_xact_lock(948271)`);

        // 1. Transition any past-date published quizzes to completed (preserving all history/attempts)
        const stalePublished = await tx
          .select({ id: schema.dailyQuizzes.id })
          .from(schema.dailyQuizzes)
          .where(
            and(
              eq(schema.dailyQuizzes.status, 'published'),
              lt(schema.dailyQuizzes.scheduledDate, todayDate)
            )
          );

        if (stalePublished.length > 0) {
          completedCount += stalePublished.length;
          await tx
            .update(schema.dailyQuizzes)
            .set({
              status: 'completed',
              completedAt: nowIso,
              updatedAt: nowIso,
            })
            .where(
              inArray(
                schema.dailyQuizzes.id,
                stalePublished.map((s) => s.id)
              )
            );
        }

        // 2. Check if today already has a published quiz
        const existingTodayPublished = await tx
          .select({ id: schema.dailyQuizzes.id })
          .from(schema.dailyQuizzes)
          .where(
            and(
              eq(schema.dailyQuizzes.scheduledDate, todayDate),
              eq(schema.dailyQuizzes.status, 'published')
            )
          )
          .limit(1);

        if (existingTodayPublished.length > 0) {
          return null;
        }

        // 3. Respect configured Asia/Tokyo publication time
        if (currentHhmm < aiSettings.publishTimeJst) {
          return null;
        }

        // 4. Look for a valid scheduled quiz assigned to todayDate
        const scheduledForToday = await tx
          .select()
          .from(schema.dailyQuizzes)
          .where(
            and(
              eq(schema.dailyQuizzes.scheduledDate, todayDate),
              eq(schema.dailyQuizzes.status, 'scheduled')
            )
          )
          .orderBy(asc(schema.dailyQuizzes.createdAt));

        for (const candidate of scheduledForToday) {
          if (
            candidate.validationStatus === 'invalid' ||
            candidate.validationStatus === 'rejected'
          ) {
            continue;
          }
          if (
            candidate.source === 'ai' &&
            !aiSettings.autoPublish &&
            candidate.validationStatus !== 'approved'
          ) {
            continue;
          }

          const questions = await tx
            .select()
            .from(schema.dailyQuizQuestions)
            .where(eq(schema.dailyQuizQuestions.quizId, candidate.id))
            .orderBy(asc(schema.dailyQuizQuestions.questionOrder));

          try {
            validateAndNormalizeQuestions(
              questions.map((q) => ({
                id: q.id,
                questionOrder: q.questionOrder,
                category: q.category,
                difficulty: q.difficulty,
                prompt: q.prompt,
                options: Array.isArray(q.options) ? q.options : [],
                correctIndex: q.correctIndex,
                explanation: q.explanation,
                imageUrl: q.imageUrl,
              })),
              candidate.category,
              true
            );
          } catch (err: any) {
            console.warn(
              `[DailyQuiz Scheduler] Skipping incomplete scheduled quiz ${candidate.id} for ${todayDate}:`,
              err?.message
            );
            continue;
          }

          await tx
            .update(schema.dailyQuizzes)
            .set({
              status: 'published',
              publishedAt: candidate.publishedAt || nowIso,
              updatedAt: nowIso,
            })
            .where(eq(schema.dailyQuizzes.id, candidate.id));

          return {
            id: candidate.id,
            title: candidate.title,
            scheduledDate: todayDate,
            mode: 'scheduled',
          };
        }

        // 5. Fallback Reserve Promotion (only if no scheduled quiz for today AND autoPublish allowed)
        if (preferFallbackReserve && aiSettings.enabled && aiSettings.autoPublish) {
          const reserveCandidates = await tx
            .select()
            .from(schema.dailyQuizzes)
            .where(
              and(
                eq(schema.dailyQuizzes.status, 'draft'),
                sql`${schema.dailyQuizzes.scheduledDate} IS NULL`,
                inArray(schema.dailyQuizzes.validationStatus, ['valid', 'approved'])
              )
            )
            .orderBy(desc(schema.dailyQuizzes.isFallbackReserve), asc(schema.dailyQuizzes.createdAt));

          for (const reserve of reserveCandidates) {
            const questions = await tx
              .select()
              .from(schema.dailyQuizQuestions)
              .where(eq(schema.dailyQuizQuestions.quizId, reserve.id))
              .orderBy(asc(schema.dailyQuizQuestions.questionOrder));

            try {
              validateAndNormalizeQuestions(
                questions.map((q) => ({
                  id: q.id,
                  questionOrder: q.questionOrder,
                  category: q.category,
                  difficulty: q.difficulty,
                  prompt: q.prompt,
                  options: Array.isArray(q.options) ? q.options : [],
                  correctIndex: q.correctIndex,
                  explanation: q.explanation,
                  imageUrl: q.imageUrl,
                })),
                reserve.category,
                true
              );
            } catch {
              continue;
            }

            await tx
              .update(schema.dailyQuizzes)
              .set({
                scheduledDate: todayDate,
                isFallbackReserve: false,
                status: 'published',
                publishedAt: nowIso,
                updatedAt: nowIso,
              })
              .where(eq(schema.dailyQuizzes.id, reserve.id));

            return {
              id: reserve.id,
              title: reserve.title,
              scheduledDate: todayDate,
              mode: 'fallback_reserve',
            };
          }
        }

        return null;
      });
    };

    // First pass: rollover + publish any already-scheduled valid quiz for today
    let newlyPublishedQuiz = await tryPublishFromDb(false);

    // If still unpublished AND past publishTimeJst AND AI auto-publish is active:
    if (!newlyPublishedQuiz && currentHhmm >= aiSettings.publishTimeJst && aiSettings.enabled && aiSettings.autoPublish) {
      const checkToday = await pgDb
        .select({ id: schema.dailyQuizzes.id })
        .from(schema.dailyQuizzes)
        .where(
          and(
            eq(schema.dailyQuizzes.scheduledDate, todayDate),
            eq(schema.dailyQuizzes.status, 'published')
          )
        )
        .limit(1);

      if (checkToday.length === 0) {
        if (
          options?.allowLiveAiFallback &&
          (options?.generatorFn || isGeminiAvailable())
        ) {
          try {
            const genRes = await generateSingleAiQuiz({
              targetDate: todayDate,
              triggerType: 'cron',
              createdBy: 'ai-scheduler',
              generatorFn: options.generatorFn,
              verifierFn: options.verifierFn,
            });
            if (genRes.allValid) {
              const livePublished = await tryPublishFromDb(false);
              if (livePublished) {
                newlyPublishedQuiz = {
                  ...livePublished,
                  mode: 'ai_live',
                };
              }
            }
          } catch (err: any) {
            console.warn(
              `[DailyQuiz Scheduler] Live AI generation failed for ${todayDate}, attempting validated fallback reserve:`,
              sanitizeAdminDiagnosticText(err?.message || 'Unknown error')
            );
          }
        }

        // If live AI didn't run or failed, immediately fall back to a validated unpublished reserve quiz!
        if (!newlyPublishedQuiz) {
          newlyPublishedQuiz = await tryPublishFromDb(true);
        }
      }
    }

    if (newlyPublishedQuiz) {
      const pub = newlyPublishedQuiz;

      await pgDb
        .update(schema.dailyQuizAiSettings)
        .set({
          lastPublishedDate: pub.scheduledDate,
          updatedAt: nowIso,
        })
        .where(eq(schema.dailyQuizAiSettings.id, 'default'))
        .catch(() => {});

      db.addAuditLog({
        adminId: 'system-scheduler',
        adminUsername: 'scheduler',
        action:
          pub.mode === 'fallback_reserve'
            ? 'DAILY_QUIZ_FALLBACK_PUBLISHED'
            : 'DAILY_QUIZ_AUTO_PUBLISHED',
        targetType: 'quiz',
        targetId: pub.id,
        details: `Automatically published Daily Food Quiz "${pub.title}" for ${pub.scheduledDate} (${pub.mode}, JST ${aiSettings.publishTimeJst}).`,
      });
      await db.flush();
      emitSocialEvent('quiz:updated', {
        type: 'published',
        date: pub.scheduledDate,
        quizId: pub.id,
      });
    } else if (completedCount > 0) {
      emitSocialEvent('quiz:updated', { type: 'rollover', date: todayDate });
    }
  })()
    .catch((err) => {
      console.error('[DailyQuiz Scheduler] Schedule reconciliation error:', err);
    })
    .finally(() => {
      reconcilePromise = null;
    });

  await reconcilePromise;
}

export function startDailyQuizScheduler(): void {
  if (schedulerInterval) return;
  reconcileDailyQuizSchedule({ allowLiveAiFallback: true }).catch(() => {});
  schedulerInterval = setInterval(() => {
    reconcileDailyQuizSchedule({ allowLiveAiFallback: true }).catch(() => {});
  }, 30_000);

  // Stagger initial background AI ahead-of-time replenishment so boot stays fast
  startupReplenishTimer = setTimeout(() => {
    runAiQuizAutoReplenishTick({ maxGeneratePerTick: 2 }).catch(() => {});
  }, 8_000);

  replenishInterval = setInterval(() => {
    runAiQuizAutoReplenishTick({ maxGeneratePerTick: 2 }).catch(() => {});
  }, 120_000);
}

export function stopDailyQuizScheduler(): void {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
  if (replenishInterval) {
    clearInterval(replenishInterval);
    replenishInterval = null;
  }
  if (startupReplenishTimer) {
    clearTimeout(startupReplenishTimer);
    startupReplenishTimer = null;
  }
}

// ==========================================
// USER DAILY FOOD QUIZ ENDPOINTS LOGIC
// ==========================================
export async function getTodayQuizPayload(userId?: string | null) {
  assertCloudSqlReady();
  await reconcileDailyQuizSchedule();
  const { timezone, todayDate } = getTodayContext();

  const publishedRows = await pgDb
    .select()
    .from(schema.dailyQuizzes)
    .where(
      and(
        eq(schema.dailyQuizzes.scheduledDate, todayDate),
        eq(schema.dailyQuizzes.status, 'published')
      )
    )
    .limit(1);

  const quiz = publishedRows[0];
  if (!quiz) {
    return {
      available: false,
      date: todayDate,
      timezone,
      message: "Today's Food Quiz is coming soon!",
    };
  }

  const questions = await pgDb
    .select()
    .from(schema.dailyQuizQuestions)
    .where(eq(schema.dailyQuizQuestions.quizId, quiz.id))
    .orderBy(asc(schema.dailyQuizQuestions.questionOrder));

  if (questions.length !== 5) {
    return {
      available: false,
      date: todayDate,
      timezone,
      message: "Today's Food Quiz is coming soon!",
    };
  }

  // Unauthenticated feed preview: return only metadata, NEVER questions or answers
  if (!userId) {
    return {
      available: true,
      requiresAuth: true,
      date: todayDate,
      timezone,
      rewardPointsPerPerfect: 1,
      quiz: {
        id: quiz.id,
        title: quiz.title,
        category: quiz.category,
        scheduledDate: quiz.scheduledDate,
        totalQuestions: 5,
      },
      attempt: null,
    };
  }

  const [attemptRows, answerRows] = await Promise.all([
    pgDb
      .select()
      .from(schema.dailyQuizAttempts)
      .where(
        and(
          eq(schema.dailyQuizAttempts.userId, userId),
          eq(schema.dailyQuizAttempts.quizId, quiz.id)
        )
      )
      .limit(1),
    pgDb
      .select()
      .from(schema.dailyQuizAnswers)
      .where(
        and(
          eq(schema.dailyQuizAnswers.userId, userId),
          eq(schema.dailyQuizAnswers.quizId, quiz.id)
        )
      )
      .orderBy(asc(schema.dailyQuizAnswers.questionOrder)),
  ]);

  const attempt = attemptRows[0] || null;
  const answerByQuestionId = new Map(answerRows.map((a) => [a.questionId, a]));
  const answeredCount = answerRows.length;
  const isCompleted = attempt?.status === 'completed' || answeredCount >= 5;
  const currentOrder = isCompleted ? 5 : answeredCount + 1;
  const score = answerRows.filter((a) => a.isCorrect).length;

  const steps = questions.map((q) => {
    const ans = answerByQuestionId.get(q.id);
    if (ans) {
      return {
        questionOrder: q.questionOrder,
        status: 'answered' as const,
        isCorrect: ans.isCorrect,
      };
    }
    if (!isCompleted && q.questionOrder === currentOrder) {
      return {
        questionOrder: q.questionOrder,
        status: 'current' as const,
      };
    }
    return {
      questionOrder: q.questionOrder,
      status: 'locked' as const,
    };
  });

  // Anti-cheat: only include questions that have ALREADY been answered, plus current question WITHOUT answer/explanation
  const answeredQuestions = questions
    .filter((q) => answerByQuestionId.has(q.id))
    .map((q) => {
      const ans = answerByQuestionId.get(q.id)!;
      return {
        id: q.id,
        questionOrder: q.questionOrder,
        category: q.category,
        prompt: q.prompt,
        options: q.options,
        imageUrl: q.imageUrl || null,
        selectedIndex: ans.selectedIndex,
        isCorrect: ans.isCorrect,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        answeredAt: ans.answeredAt,
      };
    });

  let currentQuestion: {
    id: string;
    questionOrder: number;
    category: string;
    prompt: string;
    options: string[];
    imageUrl: string | null;
  } | null = null;

  if (!isCompleted) {
    const activeQ = questions.find((q) => q.questionOrder === currentOrder);
    if (activeQ) {
      currentQuestion = {
        id: activeQ.id,
        questionOrder: activeQ.questionOrder,
        category: activeQ.category,
        prompt: activeQ.prompt,
        options: activeQ.options,
        imageUrl: activeQ.imageUrl || null,
      };
    }
  }

  const subStatus = db.getUserSubscriptionStatus(userId);

  const resultSummary = isCompleted
    ? score === 5
      ? {
          isPerfect: true,
          score,
          totalQuestions: 5,
          title: 'Perfect Score! 5/5',
          message: 'You earned +1 SAVORU Point!',
          subtext: 'Your +1 SAVORU Point has been credited to your account.',
        }
      : {
          isPerfect: false,
          score,
          totalQuestions: 5,
          title: 'Quiz Completed!',
          message: `Your Score: ${score}/5`,
          subtext: 'Try again tomorrow for another Daily Food Quiz!',
        }
    : null;

  return {
    available: true,
    requiresAuth: false,
    date: todayDate,
    timezone,
    rewardPointsPerPerfect: 1,
    quiz: {
      id: quiz.id,
      title: quiz.title,
      category: quiz.category,
      scheduledDate: quiz.scheduledDate,
      totalQuestions: 5,
    },
    attempt: attempt
      ? {
          id: attempt.id,
          status: isCompleted ? 'completed' : attempt.status,
          currentStep: currentOrder,
          answeredCount,
          score,
          pointAwarded: Boolean(attempt.pointAwarded),
          startedAt: attempt.startedAt,
          completedAt: attempt.completedAt || null,
        }
      : {
          id: null,
          status: 'not_started',
          currentStep: 1,
          answeredCount: 0,
          score: 0,
          pointAwarded: false,
          startedAt: null,
          completedAt: null,
        },
    steps,
    answeredQuestions,
    currentQuestion,
    resultSummary,
    userPoints: {
      rewardPoints: subStatus.rewardPoints,
      availablePoints: subStatus.availablePoints,
    },
  };
}

export async function submitTodayQuizAnswer(params: {
  userId: string;
  questionId: string;
  selectedIndex: number;
  clientDate?: string;
}) {
  assertCloudSqlReady();
  const { userId, questionId, selectedIndex, clientDate } = params;

  if (!questionId || typeof questionId !== 'string') {
    throw new QuizServiceError(400, 'INVALID_QUESTION_ID', 'Valid questionId is required.');
  }
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
    throw new QuizServiceError(
      400,
      'INVALID_SELECTED_INDEX',
      'selectedIndex must be an integer between 0 and 3.'
    );
  }

  return withUserQuizLock(userId, async () => {
    await reconcileDailyQuizSchedule();
    const { timezone, todayDate } = getTodayContext();

    if (clientDate && clientDate !== todayDate) {
      throw new QuizServiceError(
        409,
        'QUIZ_DATE_MISMATCH',
        "The calendar day has changed. Loading today's Daily Food Quiz."
      );
    }

    const publishedRows = await pgDb
      .select()
      .from(schema.dailyQuizzes)
      .where(
        and(
          eq(schema.dailyQuizzes.scheduledDate, todayDate),
          eq(schema.dailyQuizzes.status, 'published')
        )
      )
      .limit(1);

    const quiz = publishedRows[0];
    if (!quiz) {
      throw new QuizServiceError(
        404,
        'NO_ACTIVE_QUIZ',
        "Today's Food Quiz is coming soon!"
      );
    }

    let createdPointTx: PointTransaction | null = null;
    let createdNotif: NotificationItem | null = null;
    let updatedRewardPoints = Math.max(0, Math.floor(db.getUserById(userId)?.rewardPoints || 0));

    const txResult = await pgDb.transaction(async (tx) => {
      const questions = await tx
        .select()
        .from(schema.dailyQuizQuestions)
        .where(eq(schema.dailyQuizQuestions.quizId, quiz.id))
        .orderBy(asc(schema.dailyQuizQuestions.questionOrder));

      if (questions.length !== 5) {
        throw new QuizServiceError(
          503,
          'QUIZ_INCOMPLETE',
          'Today quiz configuration is incomplete.'
        );
      }

      const targetQuestion = questions.find((q) => q.id === questionId);
      if (!targetQuestion) {
        throw new QuizServiceError(
          409,
          'QUESTION_NOT_IN_TODAY_QUIZ',
          'You can only answer questions from today’s active Daily Food Quiz.'
        );
      }

      const nowIso = new Date().toISOString();

      // Fetch or create attempt atomically
      const existingAttemptRes = await tx.execute(
        sql`SELECT * FROM daily_quiz_attempts WHERE user_id = ${userId} AND quiz_id = ${quiz.id} FOR UPDATE`
      );
      let attemptRow = existingAttemptRes.rows[0] as any;

      if (!attemptRow) {
        // Also verify no attempt already exists for this user + calendar date
        const sameDateRes = await tx.execute(
          sql`SELECT id, quiz_id FROM daily_quiz_attempts WHERE user_id = ${userId} AND quiz_date = ${todayDate} LIMIT 1`
        );
        if (sameDateRes.rows.length > 0) {
          throw new QuizServiceError(
            409,
            'DAILY_LIMIT_REACHED',
            'You have already participated in today’s Daily Food Quiz.'
          );
        }

        const newAttemptId = `dqa-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
        await tx.insert(schema.dailyQuizAttempts).values({
          id: newAttemptId,
          quizId: quiz.id,
          userId,
          quizDate: todayDate,
          currentStep: 1,
          status: 'in_progress',
          score: 0,
          pointAwarded: false,
          pointTransactionId: null,
          startedAt: nowIso,
          completedAt: null,
          updatedAt: nowIso,
        });
        attemptRow = {
          id: newAttemptId,
          quiz_id: quiz.id,
          user_id: userId,
          quiz_date: todayDate,
          current_step: 1,
          status: 'in_progress',
          score: 0,
          point_awarded: false,
          point_transaction_id: null,
          started_at: nowIso,
          completed_at: null,
        };
      }

      if (attemptRow.status === 'completed') {
        throw new QuizServiceError(
          409,
          'QUIZ_ALREADY_COMPLETED',
          'You have already completed today’s Daily Food Quiz.'
        );
      }

      const existingAnswers = await tx
        .select()
        .from(schema.dailyQuizAnswers)
        .where(eq(schema.dailyQuizAnswers.attemptId, attemptRow.id))
        .orderBy(asc(schema.dailyQuizAnswers.questionOrder));

      if (existingAnswers.length >= 5) {
        throw new QuizServiceError(
          409,
          'QUIZ_ALREADY_COMPLETED',
          'All 5 questions for today’s quiz have already been answered.'
        );
      }

      const expectedOrder = existingAnswers.length + 1;
      if (
        existingAnswers.some((a) => a.questionId === questionId) ||
        targetQuestion.questionOrder < expectedOrder
      ) {
        throw new QuizServiceError(
          409,
          'QUESTION_ALREADY_ANSWERED',
          'This question has already been answered and cannot be changed.'
        );
      }
      if (targetQuestion.questionOrder > expectedOrder) {
        throw new QuizServiceError(
          400,
          'SEQUENTIAL_ORDER_REQUIRED',
          `Please answer Question ${expectedOrder} before moving to Question ${targetQuestion.questionOrder}.`
        );
      }

      const isCorrect = selectedIndex === targetQuestion.correctIndex;
      const answerId = `dqans-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

      await tx.insert(schema.dailyQuizAnswers).values({
        id: answerId,
        attemptId: attemptRow.id,
        quizId: quiz.id,
        questionId: targetQuestion.id,
        userId,
        questionOrder: targetQuestion.questionOrder,
        selectedIndex,
        isCorrect,
        answeredAt: nowIso,
      });

      const newScore =
        existingAnswers.filter((a) => a.isCorrect).length + (isCorrect ? 1 : 0);
      const isFinal = expectedOrder === 5;
      const nextStatus = isFinal ? 'completed' : 'in_progress';
      const nextStep = isFinal ? 5 : expectedOrder + 1;

      let pointAwarded = Boolean(attemptRow.point_awarded);
      let pointTransactionId: string | null = attemptRow.point_transaction_id || null;
      let justAwardedPoint = false;

      if (isFinal && newScore === 5 && !pointAwarded) {
        const userLockRes = await tx.execute(
          sql`SELECT id, reward_points, reserved_points FROM users WHERE id = ${userId} FOR UPDATE`
        );
        const userRow = userLockRes.rows[0] as any;
        if (!userRow) {
          throw new QuizServiceError(404, 'USER_NOT_FOUND', 'User account not found.');
        }

        // Double-check idempotency in point_transactions table
        const existingTxCheck = await tx
          .select({ id: schema.pointTransactions.id })
          .from(schema.pointTransactions)
          .where(
            and(
              eq(schema.pointTransactions.userId, userId),
              eq(schema.pointTransactions.type, 'earn_quiz'),
              eq(schema.pointTransactions.referenceId, attemptRow.id)
            )
          )
          .limit(1);

        if (existingTxCheck.length === 0) {
          const currentBalance = Math.max(0, Math.floor(Number(userRow.reward_points || 0)));
          const reserved = Math.max(0, Math.floor(Number(userRow.reserved_points || 0)));
          const nextBalance = currentBalance + 1;
          updatedRewardPoints = nextBalance;

          await tx
            .update(schema.users)
            .set({ rewardPoints: nextBalance })
            .where(eq(schema.users.id, userId));

          const txId = `ptx-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
          const pointTx: PointTransaction = {
            id: txId,
            userId,
            type: 'earn_quiz',
            amount: 1,
            yenValue: 1 * POINTS_TO_YEN_RATE,
            balanceAfter: nextBalance,
            reservedAfter: reserved,
            referenceId: attemptRow.id,
            description: `Daily Food Quiz Perfect Score (5/5) — ${todayDate} (${quiz.title})`,
            createdAt: nowIso,
          };

          await tx.insert(schema.pointTransactions).values(pointTx);
          createdPointTx = pointTx;

          const notifId = `notif-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
          const notif: NotificationItem = {
            id: notifId,
            userId,
            type: 'points',
            title: 'Perfect Score! +1 SAVORU Point',
            targetId: attemptRow.id,
            referenceId: attemptRow.id,
            message: `You scored 5/5 on "${quiz.title}" (${todayDate}) and earned +1 SAVORU Point!`,
            read: false,
            createdAt: nowIso,
          };
          await tx.insert(schema.notifications).values({
            id: notif.id,
            userId: notif.userId,
            actorId: null,
            actorUsername: null,
            actorAvatar: null,
            type: notif.type,
            title: notif.title ?? null,
            targetId: notif.targetId ?? null,
            referenceId: notif.referenceId ?? null,
            message: notif.message,
            read: false,
            createdAt: notif.createdAt,
          });
          createdNotif = notif;

          pointAwarded = true;
          pointTransactionId = txId;
          justAwardedPoint = true;
        }
      }

      await tx
        .update(schema.dailyQuizAttempts)
        .set({
          currentStep: nextStep,
          status: nextStatus,
          score: newScore,
          pointAwarded,
          pointTransactionId,
          completedAt: isFinal ? nowIso : null,
          updatedAt: nowIso,
        })
        .where(eq(schema.dailyQuizAttempts.id, attemptRow.id));

      return {
        attemptId: attemptRow.id,
        questionId: targetQuestion.id,
        questionOrder: targetQuestion.questionOrder,
        selectedIndex,
        isCorrect,
        correctIndex: targetQuestion.correctIndex,
        explanation: targetQuestion.explanation,
        isFinal,
        status: nextStatus,
        currentStep: nextStep,
        answeredCount: expectedOrder,
        score: newScore,
        pointAwarded,
        justAwardedPoint,
        completedAt: isFinal ? nowIso : null,
      };
    });

    if (createdPointTx) {
      db.applyQuizRewardSync({
        userId,
        newRewardPoints: updatedRewardPoints,
        transaction: createdPointTx,
        notification: createdNotif || undefined,
      });
      const subStatus = db.getUserSubscriptionStatus(userId);
      emitSocialEvent(
        'points:updated',
        {
          userId,
          rewardPoints: subStatus.rewardPoints,
          availablePoints: subStatus.availablePoints,
          delta: 1,
          source: 'daily_quiz',
        },
        { userIds: [userId] }
      );
      if (createdNotif) {
        emitSocialEvent(
          'notification:created',
          { notification: createdNotif },
          { userIds: [userId] }
        );
      }
    }

    if (txResult.isFinal) {
      emitSocialEvent(
        'quiz:completed',
        {
          quizId: quiz.id,
          quizDate: todayDate,
          userId,
          score: txResult.score,
          pointAwarded: txResult.pointAwarded,
        },
        { adminOnly: true }
      );
    }

    const subStatus = db.getUserSubscriptionStatus(userId);
    const resultSummary = txResult.isFinal
      ? txResult.score === 5
        ? {
            isPerfect: true,
            score: 5,
            totalQuestions: 5,
            title: 'Perfect Score! 5/5',
            message: 'You earned +1 SAVORU Point!',
            subtext: 'Your +1 SAVORU Point has been credited to your account.',
          }
        : {
            isPerfect: false,
            score: txResult.score,
            totalQuestions: 5,
            title: 'Quiz Completed!',
            message: `Your Score: ${txResult.score}/5`,
            subtext: 'Try again tomorrow for another Daily Food Quiz!',
          }
      : null;

    return {
      date: todayDate,
      timezone,
      questionId: txResult.questionId,
      questionOrder: txResult.questionOrder,
      selectedIndex: txResult.selectedIndex,
      isCorrect: txResult.isCorrect,
      correctIndex: txResult.correctIndex,
      explanation: txResult.explanation,
      attempt: {
        id: txResult.attemptId,
        status: txResult.status,
        currentStep: txResult.currentStep,
        answeredCount: txResult.answeredCount,
        score: txResult.score,
        pointAwarded: txResult.pointAwarded,
        completedAt: txResult.completedAt,
      },
      justAwardedPoint: txResult.justAwardedPoint,
      resultSummary,
      userPoints: {
        rewardPoints: subStatus.rewardPoints,
        availablePoints: subStatus.availablePoints,
      },
    };
  });
}

export async function getUserQuizHistory(userId: string) {
  assertCloudSqlReady();
  await reconcileDailyQuizSchedule();
  const { timezone, todayDate } = getTodayContext();

  const rows = await pgDb
    .select({
      attemptId: schema.dailyQuizAttempts.id,
      quizId: schema.dailyQuizAttempts.quizId,
      quizDate: schema.dailyQuizAttempts.quizDate,
      status: schema.dailyQuizAttempts.status,
      score: schema.dailyQuizAttempts.score,
      pointAwarded: schema.dailyQuizAttempts.pointAwarded,
      startedAt: schema.dailyQuizAttempts.startedAt,
      completedAt: schema.dailyQuizAttempts.completedAt,
      quizTitle: schema.dailyQuizzes.title,
      quizCategory: schema.dailyQuizzes.category,
    })
    .from(schema.dailyQuizAttempts)
    .innerJoin(schema.dailyQuizzes, eq(schema.dailyQuizAttempts.quizId, schema.dailyQuizzes.id))
    .where(eq(schema.dailyQuizAttempts.userId, userId))
    .orderBy(desc(schema.dailyQuizAttempts.quizDate))
    .limit(60);

  return {
    todayDate,
    timezone,
    history: rows,
  };
}

// ==========================================
// ADMIN PANEL QUIZ MANAGEMENT & ANALYTICS
// ==========================================
async function hydrateQuizzesWithQuestionsAndStats(quizzes: (typeof schema.dailyQuizzes.$inferSelect)[]) {
  if (quizzes.length === 0) return [];
  const quizIds = quizzes.map((q) => q.id);

  const [questionRows, attemptRows, answerRows] = await Promise.all([
    pgDb
      .select()
      .from(schema.dailyQuizQuestions)
      .where(inArray(schema.dailyQuizQuestions.quizId, quizIds))
      .orderBy(asc(schema.dailyQuizQuestions.questionOrder)),
    pgDb
      .select()
      .from(schema.dailyQuizAttempts)
      .where(inArray(schema.dailyQuizAttempts.quizId, quizIds)),
    pgDb
      .select()
      .from(schema.dailyQuizAnswers)
      .where(inArray(schema.dailyQuizAnswers.quizId, quizIds)),
  ]);

  const qMap = new Map<string, (typeof schema.dailyQuizQuestions.$inferSelect)[]>();
  for (const q of questionRows) {
    const arr = qMap.get(q.quizId) || [];
    arr.push(q);
    qMap.set(q.quizId, arr);
  }

  const aMap = new Map<string, (typeof schema.dailyQuizAttempts.$inferSelect)[]>();
  for (const a of attemptRows) {
    const arr = aMap.get(a.quizId) || [];
    arr.push(a);
    aMap.set(a.quizId, arr);
  }

  const ansByQuestion = new Map<string, { total: number; correct: number }>();
  for (const ans of answerRows) {
    const cur = ansByQuestion.get(ans.questionId) || { total: 0, correct: 0 };
    cur.total += 1;
    if (ans.isCorrect) cur.correct += 1;
    ansByQuestion.set(ans.questionId, cur);
  }

  return quizzes.map((quiz) => {
    const qs = qMap.get(quiz.id) || [];
    const attempts = aMap.get(quiz.id) || [];
    const completed = attempts.filter((a) => a.status === 'completed');
    const perfectCount = completed.filter((a) => a.score === 5).length;
    const pointsAwarded = completed.filter((a) => a.pointAwarded).length;
    const avgScore =
      completed.length > 0
        ? Number((completed.reduce((s, a) => s + a.score, 0) / completed.length).toFixed(2))
        : 0;

    return {
      ...quiz,
      questionCount: qs.length,
      isCompleteReady:
        qs.length === 5 &&
        qs.every(
          (q) =>
            q.prompt.trim().length > 0 &&
            Array.isArray(q.options) &&
            q.options.length === 4 &&
            q.options.every((o) => String(o || '').trim().length > 0) &&
            q.explanation.trim().length > 0
        ),
      questions: qs.map((q) => {
        const qStat = ansByQuestion.get(q.id) || { total: 0, correct: 0 };
        return {
          ...q,
          stats: {
            totalAnswers: qStat.total,
            correctCount: qStat.correct,
            incorrectCount: qStat.total - qStat.correct,
            accuracyPct: qStat.total > 0 ? Math.round((qStat.correct / qStat.total) * 100) : 0,
          },
        };
      }),
      stats: {
        totalAttempts: attempts.length,
        completedAttempts: completed.length,
        inProgressAttempts: attempts.length - completed.length,
        perfectScores: perfectCount,
        pointsAwarded,
        averageScore: avgScore,
      },
    };
  });
}

export async function listAdminQuizzes(filters?: {
  status?: string;
  category?: string;
  source?: string;
  validationStatus?: string;
  month?: string;
  from?: string;
  to?: string;
  q?: string;
}) {
  assertCloudSqlReady();
  await reconcileDailyQuizSchedule();
  const { timezone, todayDate } = getTodayContext();

  const allQuizzes = await pgDb
    .select()
    .from(schema.dailyQuizzes)
    .orderBy(desc(schema.dailyQuizzes.scheduledDate), desc(schema.dailyQuizzes.updatedAt));

  let filtered = allQuizzes;
  if (filters?.status && filters.status !== 'all') {
    filtered = filtered.filter((quiz) => quiz.status === filters.status);
  }
  if (filters?.source && filters.source !== 'all') {
    filtered = filtered.filter((quiz) => quiz.source === filters.source);
  }
  if (filters?.validationStatus && filters.validationStatus !== 'all') {
    filtered = filtered.filter((quiz) => quiz.validationStatus === filters.validationStatus);
  }
  if (filters?.category && filters.category !== 'all') {
    filtered = filtered.filter(
      (quiz) => quiz.category.toLowerCase() === filters.category!.toLowerCase()
    );
  }
  if (filters?.month && /^\d{4}-\d{2}$/.test(filters.month)) {
    filtered = filtered.filter(
      (quiz) => quiz.scheduledDate && quiz.scheduledDate.startsWith(filters.month!)
    );
  }
  if (filters?.from && isValidDateString(filters.from)) {
    filtered = filtered.filter(
      (quiz) => quiz.scheduledDate && quiz.scheduledDate >= filters.from!
    );
  }
  if (filters?.to && isValidDateString(filters.to)) {
    filtered = filtered.filter(
      (quiz) => quiz.scheduledDate && quiz.scheduledDate <= filters.to!
    );
  }
  if (filters?.q && filters.q.trim()) {
    const qLower = filters.q.trim().toLowerCase();
    filtered = filtered.filter(
      (quiz) =>
        quiz.title.toLowerCase().includes(qLower) ||
        quiz.category.toLowerCase().includes(qLower) ||
        (quiz.scheduledDate || '').includes(qLower)
    );
  }

  const hydrated = await hydrateQuizzesWithQuestionsAndStats(filtered);
  return {
    todayDate,
    timezone,
    categories: DAILY_QUIZ_CATEGORIES,
    quizzes: hydrated,
  };
}

export async function getAdminQuizById(quizId: string) {
  assertCloudSqlReady();
  await reconcileDailyQuizSchedule();
  const rows = await pgDb
    .select()
    .from(schema.dailyQuizzes)
    .where(eq(schema.dailyQuizzes.id, quizId))
    .limit(1);
  if (!rows[0]) return null;
  const hydrated = await hydrateQuizzesWithQuestionsAndStats(rows);
  return hydrated[0] || null;
}

export async function createAdminQuiz(input: QuizSaveInput, admin: User) {
  assertCloudSqlReady();
  await reconcileDailyQuizSchedule();
  const { todayDate } = getTodayContext();

  const title = String(input.title || '').trim();
  if (!title) {
    throw new QuizServiceError(400, 'MISSING_TITLE', 'Quiz title is required.');
  }

  const targetStatus: 'draft' | 'scheduled' = input.status === 'scheduled' ? 'scheduled' : 'draft';
  const scheduledDate = input.scheduledDate ? String(input.scheduledDate).trim() : null;
  const category = String(input.category || 'Global Food Culture').trim() || 'Global Food Culture';

  if (scheduledDate && !isValidDateString(scheduledDate)) {
    throw new QuizServiceError(400, 'INVALID_DATE', 'Scheduled date must be a valid YYYY-MM-DD date.');
  }

  if (targetStatus === 'scheduled') {
    if (!scheduledDate) {
      throw new QuizServiceError(
        400,
        'DATE_REQUIRED_FOR_SCHEDULE',
        'A scheduled date (YYYY-MM-DD) is required when scheduling a quiz.'
      );
    }
    if (scheduledDate < todayDate) {
      throw new QuizServiceError(
        400,
        'PAST_DATE_NOT_ALLOWED',
        `Cannot schedule a quiz for a past date (${scheduledDate}). Today is ${todayDate}.`
      );
    }
  }

  const validatedQuestions = validateAndNormalizeQuestions(
    input.questions,
    category,
    targetStatus === 'scheduled'
  );

  // Check duplicate questions across previously published/scheduled/completed quizzes
  const dupCheck = await findDuplicateQuestions(validatedQuestions.map((q) => q.prompt));
  if (dupCheck.hasDuplicates && !input.allowDuplicate) {
    throw new QuizServiceError(
      409,
      'DUPLICATE_QUESTION_DETECTED',
      `Duplicate question detected from "${dupCheck.matches[0].matchedQuizTitle}" (${dupCheck.matches[0].matchedScheduledDate || dupCheck.matches[0].matchedStatus}). Please edit or replace the duplicated question.`,
      { duplicates: dupCheck.matches }
    );
  }

  const quizId = `dqz-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const nowIso = new Date().toISOString();

  await pgDb.transaction(async (tx) => {
    if (scheduledDate && targetStatus === 'scheduled') {
      const conflict = await tx
        .select({ id: schema.dailyQuizzes.id, title: schema.dailyQuizzes.title, status: schema.dailyQuizzes.status })
        .from(schema.dailyQuizzes)
        .where(
          and(
            eq(schema.dailyQuizzes.scheduledDate, scheduledDate),
            inArray(schema.dailyQuizzes.status, ['scheduled', 'published', 'completed'])
          )
        )
        .limit(1);

      if (conflict[0]) {
        throw new QuizServiceError(
          409,
          'DATE_SLOT_OCCUPIED',
          `A quiz ("${conflict[0].title}") is already ${conflict[0].status} for ${scheduledDate}. Only one quiz can be scheduled per calendar date.`
        );
      }
    }

    await tx.insert(schema.dailyQuizzes).values({
      id: quizId,
      title,
      scheduledDate,
      category,
      status: targetStatus,
      publishedAt: null,
      completedAt: null,
      createdBy: admin.username,
      updatedBy: admin.username,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    for (const q of validatedQuestions) {
      await tx.insert(schema.dailyQuizQuestions).values({
        id: q.id,
        quizId,
        questionOrder: q.questionOrder,
        category: q.category,
        difficulty: q.difficulty,
        prompt: q.prompt,
        normalizedPrompt: q.normalizedPrompt,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        imageUrl: q.imageUrl,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  });

  // If scheduled for today, immediately auto-publish if today has no published quiz yet
  if (targetStatus === 'scheduled' && scheduledDate === todayDate) {
    await reconcileDailyQuizSchedule();
  }

  db.addAuditLog({
    adminId: admin.id,
    adminUsername: admin.username,
    action: targetStatus === 'scheduled' ? 'DAILY_QUIZ_SCHEDULED' : 'DAILY_QUIZ_DRAFT_CREATED',
    targetType: 'quiz',
    targetId: quizId,
    details: `${targetStatus === 'scheduled' ? 'Scheduled' : 'Created draft'} Daily Food Quiz "${title}"${scheduledDate ? ` for ${scheduledDate}` : ''}.`,
  });
  await db.flush();

  emitSocialEvent('quiz:updated', { type: 'created', quizId, scheduledDate }, { adminOnly: true });
  return getAdminQuizById(quizId);
}

export async function updateAdminQuiz(quizId: string, input: Partial<QuizSaveInput>, admin: User) {
  assertCloudSqlReady();
  await reconcileDailyQuizSchedule();
  const { todayDate } = getTodayContext();

  const existing = await getAdminQuizById(quizId);
  if (!existing) {
    throw new QuizServiceError(404, 'QUIZ_NOT_FOUND', 'Quiz not found.');
  }

  const attemptsCount = existing.stats.totalAttempts;
  const isLockedPublishedOrCompleted =
    existing.status === 'completed' || (existing.status === 'published' && attemptsCount > 0);

  if (existing.status === 'completed') {
    throw new QuizServiceError(
      409,
      'QUIZ_COMPLETED_LOCKED',
      'Completed historical quizzes are archived and cannot be edited.'
    );
  }

  const nextTitle = input.title !== undefined ? String(input.title).trim() : existing.title;
  if (!nextTitle) {
    throw new QuizServiceError(400, 'MISSING_TITLE', 'Quiz title cannot be empty.');
  }

  const nextCategory =
    input.category !== undefined
      ? String(input.category).trim() || existing.category
      : existing.category;

  const nextScheduledDate =
    input.scheduledDate !== undefined
      ? input.scheduledDate
        ? String(input.scheduledDate).trim()
        : null
      : existing.scheduledDate;

  if (nextScheduledDate && !isValidDateString(nextScheduledDate)) {
    throw new QuizServiceError(400, 'INVALID_DATE', 'Scheduled date must be a valid YYYY-MM-DD date.');
  }

  let nextStatus: QuizStatus = existing.status as QuizStatus;
  if (input.status && (existing.status === 'draft' || existing.status === 'scheduled')) {
    nextStatus = input.status;
  }

  if (isLockedPublishedOrCompleted) {
    // Published quiz with active user attempts: protect options, correctIndex, date, status, and question count
    if (nextScheduledDate !== existing.scheduledDate) {
      throw new QuizServiceError(
        409,
        'PUBLISHED_QUIZ_DATE_LOCKED',
        'Cannot change the publication date once users have started answering this quiz.'
      );
    }
    if (input.status && input.status !== existing.status) {
      throw new QuizServiceError(
        409,
        'PUBLISHED_QUIZ_STATUS_LOCKED',
        'Cannot revert a published quiz with user attempts back to draft.'
      );
    }
    if (input.questions) {
      if (input.questions.length !== existing.questions.length) {
        throw new QuizServiceError(
          409,
          'PUBLISHED_QUIZ_QUESTIONS_LOCKED',
          'Cannot add or remove questions after users have started this quiz.'
        );
      }
      for (let i = 0; i < existing.questions.length; i++) {
        const prevQ = existing.questions[i];
        const nextQ = input.questions[i];
        const prevOpts = prevQ.options.map((o) => String(o).trim());
        const nextOpts = (nextQ.options || []).map((o) => String(o).trim());
        if (
          Number(nextQ.correctIndex) !== prevQ.correctIndex ||
          nextOpts.length !== prevOpts.length ||
          nextOpts.some((o, idx) => o !== prevOpts[idx])
        ) {
          throw new QuizServiceError(
            409,
            'PUBLISHED_QUIZ_ANSWERS_LOCKED',
            `Question ${i + 1} options and correct answer are locked because ${attemptsCount} user attempt(s) already exist. Only safe typo fixes to prompt, explanation, or image are permitted.`
          );
        }
      }
    }
  }

  if (nextStatus === 'scheduled') {
    if (!nextScheduledDate) {
      throw new QuizServiceError(
        400,
        'DATE_REQUIRED_FOR_SCHEDULE',
        'A scheduled date (YYYY-MM-DD) is required to schedule a quiz.'
      );
    }
    if (nextScheduledDate < todayDate) {
      throw new QuizServiceError(
        400,
        'PAST_DATE_NOT_ALLOWED',
        `Cannot schedule a quiz for a past date (${nextScheduledDate}). Today is ${todayDate}.`
      );
    }
  }

  const incomingQuestions: QuizQuestionInput[] = input.questions
    ? input.questions
    : existing.questions.map((q) => ({
        id: q.id,
        questionOrder: q.questionOrder,
        category: q.category,
        difficulty: q.difficulty,
        prompt: q.prompt,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        imageUrl: q.imageUrl,
      }));

  const requireComplete = nextStatus === 'scheduled' || nextStatus === 'published';
  const validatedQuestions = validateAndNormalizeQuestions(
    incomingQuestions,
    nextCategory,
    requireComplete
  );

  const dupCheck = await findDuplicateQuestions(
    validatedQuestions.map((q) => q.prompt),
    quizId
  );
  if (dupCheck.hasDuplicates && !input.allowDuplicate) {
    throw new QuizServiceError(
      409,
      'DUPLICATE_QUESTION_DETECTED',
      `Duplicate question detected from "${dupCheck.matches[0].matchedQuizTitle}" (${dupCheck.matches[0].matchedScheduledDate || dupCheck.matches[0].matchedStatus}). Please replace the duplicated question.`,
      { duplicates: dupCheck.matches }
    );
  }

  const nowIso = new Date().toISOString();

  await pgDb.transaction(async (tx) => {
    if (
      nextScheduledDate &&
      (nextStatus === 'scheduled' || nextStatus === 'published')
    ) {
      const conflict = await tx
        .select({ id: schema.dailyQuizzes.id, title: schema.dailyQuizzes.title, status: schema.dailyQuizzes.status })
        .from(schema.dailyQuizzes)
        .where(
          and(
            eq(schema.dailyQuizzes.scheduledDate, nextScheduledDate),
            inArray(schema.dailyQuizzes.status, ['scheduled', 'published', 'completed']),
            ne(schema.dailyQuizzes.id, quizId)
          )
        )
        .limit(1);

      if (conflict[0]) {
        throw new QuizServiceError(
          409,
          'DATE_SLOT_OCCUPIED',
          `A quiz ("${conflict[0].title}") is already ${conflict[0].status} for ${nextScheduledDate}.`
        );
      }
    }

    await tx
      .update(schema.dailyQuizzes)
      .set({
        title: nextTitle,
        scheduledDate: nextScheduledDate,
        category: nextCategory,
        status: nextStatus,
        isFallbackReserve: nextScheduledDate ? false : existing.isFallbackReserve,
        validationStatus: requireComplete ? 'valid' : existing.validationStatus,
        validationErrors: requireComplete ? [] : existing.validationErrors,
        rejectedReason: requireComplete ? null : existing.rejectedReason,
        updatedBy: admin.username,
        updatedAt: nowIso,
      })
      .where(eq(schema.dailyQuizzes.id, quizId));

    if (isLockedPublishedOrCompleted) {
      // Safe in-place update preserving question IDs referenced by daily_quiz_answers
      for (let i = 0; i < existing.questions.length; i++) {
        const oldQ = existing.questions[i];
        const newQ = validatedQuestions[i];
        await tx
          .update(schema.dailyQuizQuestions)
          .set({
            category: newQ.category,
            difficulty: newQ.difficulty,
            prompt: newQ.prompt,
            normalizedPrompt: newQ.normalizedPrompt,
            explanation: newQ.explanation,
            imageUrl: newQ.imageUrl,
            updatedAt: nowIso,
          })
          .where(eq(schema.dailyQuizQuestions.id, oldQ.id));
      }
    } else {
      await tx
        .delete(schema.dailyQuizQuestions)
        .where(eq(schema.dailyQuizQuestions.quizId, quizId));

      for (const q of validatedQuestions) {
        await tx.insert(schema.dailyQuizQuestions).values({
          id: q.id,
          quizId,
          questionOrder: q.questionOrder,
          category: q.category,
          difficulty: q.difficulty,
          prompt: q.prompt,
          normalizedPrompt: q.normalizedPrompt,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          imageUrl: q.imageUrl,
          validationStatus: 'valid',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }
  });

  if (nextStatus === 'scheduled' && nextScheduledDate === todayDate) {
    await reconcileDailyQuizSchedule();
  }

  db.addAuditLog({
    adminId: admin.id,
    adminUsername: admin.username,
    action: isLockedPublishedOrCompleted ? 'DAILY_QUIZ_SAFE_CORRECTION' : 'DAILY_QUIZ_UPDATED',
    targetType: 'quiz',
    targetId: quizId,
    details: `${isLockedPublishedOrCompleted ? 'Applied safe text/media correction to' : 'Updated'} quiz "${nextTitle}" (status=${nextStatus}, date=${nextScheduledDate || 'unscheduled'}).${input.correctionReason ? ` Reason: ${input.correctionReason}` : ''}`,
  });
  await db.flush();

  emitSocialEvent('quiz:updated', { type: 'updated', quizId, scheduledDate: nextScheduledDate });
  return getAdminQuizById(quizId);
}

export async function publishAdminQuizNow(quizId: string, admin: User) {
  assertCloudSqlReady();
  await reconcileDailyQuizSchedule();
  const { todayDate } = getTodayContext();

  const existing = await getAdminQuizById(quizId);
  if (!existing) {
    throw new QuizServiceError(404, 'QUIZ_NOT_FOUND', 'Quiz not found.');
  }
  if (existing.status === 'published') {
    return existing;
  }
  if (existing.status === 'completed') {
    throw new QuizServiceError(
      409,
      'QUIZ_COMPLETED_LOCKED',
      'Completed historical quizzes cannot be re-published.'
    );
  }
  if (existing.validationStatus === 'rejected') {
    throw new QuizServiceError(
      409,
      'QUIZ_REJECTED',
      'Rejected quizzes cannot be published. Edit or approve the quiz first.'
    );
  }

  // Validate 5 complete questions
  const validatedQuestions = validateAndNormalizeQuestions(
    existing.questions.map((q) => ({
      id: q.id,
      questionOrder: q.questionOrder,
      category: q.category,
      difficulty: q.difficulty,
      prompt: q.prompt,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      imageUrl: q.imageUrl,
    })),
    existing.category,
    true
  );

  const dupCheck = await findDuplicateQuestions(
    validatedQuestions.map((q) => q.prompt),
    quizId
  );
  if (dupCheck.hasDuplicates) {
    throw new QuizServiceError(
      409,
      'DUPLICATE_QUESTION_DETECTED',
      `Duplicate question detected from "${dupCheck.matches[0].matchedQuizTitle}" (${dupCheck.matches[0].matchedScheduledDate || dupCheck.matches[0].matchedStatus}).`,
      { duplicates: dupCheck.matches }
    );
  }

  const targetDate = todayDate;
  const nowIso = new Date().toISOString();

  await pgDb.transaction(async (tx) => {
    const existingForToday = await tx
      .select({ id: schema.dailyQuizzes.id, title: schema.dailyQuizzes.title, status: schema.dailyQuizzes.status })
      .from(schema.dailyQuizzes)
      .where(
        and(
          eq(schema.dailyQuizzes.scheduledDate, targetDate),
          inArray(schema.dailyQuizzes.status, ['scheduled', 'published', 'completed']),
          ne(schema.dailyQuizzes.id, quizId)
        )
      )
      .limit(1);

    if (existingForToday[0]) {
      throw new QuizServiceError(
        409,
        'TODAY_SLOT_OCCUPIED',
        `Today (${targetDate}) already has a ${existingForToday[0].status} quiz ("${existingForToday[0].title}").`
      );
    }

    await tx
      .update(schema.dailyQuizzes)
      .set({
        scheduledDate: targetDate,
        status: 'published',
        isFallbackReserve: false,
        publishedAt: nowIso,
        updatedBy: admin.username,
        updatedAt: nowIso,
      })
      .where(eq(schema.dailyQuizzes.id, quizId));
  });

  db.addAuditLog({
    adminId: admin.id,
    adminUsername: admin.username,
    action: 'DAILY_QUIZ_PUBLISHED_MANUALLY',
    targetType: 'quiz',
    targetId: quizId,
    details: `Manually published Daily Food Quiz "${existing.title}" for ${targetDate}.`,
  });
  await db.flush();

  emitSocialEvent('quiz:updated', { type: 'published', quizId, date: targetDate });
  return getAdminQuizById(quizId);
}

export async function deleteAdminQuiz(quizId: string, admin: User) {
  assertCloudSqlReady();
  const existing = await getAdminQuizById(quizId);
  if (!existing) {
    throw new QuizServiceError(404, 'QUIZ_NOT_FOUND', 'Quiz not found.');
  }

  if (existing.status === 'published' || existing.status === 'completed' || existing.stats.totalAttempts > 0) {
    throw new QuizServiceError(
      409,
      'QUIZ_HISTORY_PROTECTED',
      'Published, completed, or attempted quizzes cannot be deleted because their history and user scores must be preserved.'
    );
  }

  await pgDb.transaction(async (tx) => {
    await tx
      .delete(schema.dailyQuizQuestions)
      .where(eq(schema.dailyQuizQuestions.quizId, quizId));
    await tx.delete(schema.dailyQuizzes).where(eq(schema.dailyQuizzes.id, quizId));
  });

  db.addAuditLog({
    adminId: admin.id,
    adminUsername: admin.username,
    action: 'DAILY_QUIZ_DELETED',
    targetType: 'quiz',
    targetId: quizId,
    details: `Deleted ${existing.status} Daily Food Quiz "${existing.title}" (${existing.scheduledDate || 'unscheduled'}).`,
  });
  await db.flush();

  emitSocialEvent('quiz:updated', { type: 'deleted', quizId }, { adminOnly: true });
  return { deleted: true, id: quizId };
}

export async function getAdminQuizHistory(filters?: { from?: string; to?: string; category?: string; q?: string }) {
  assertCloudSqlReady();
  await reconcileDailyQuizSchedule();

  const rows = await pgDb
    .select()
    .from(schema.dailyQuizzes)
    .where(inArray(schema.dailyQuizzes.status, ['published', 'completed']))
    .orderBy(desc(schema.dailyQuizzes.scheduledDate), desc(schema.dailyQuizzes.publishedAt));

  let filtered = rows;
  if (filters?.from && isValidDateString(filters.from)) {
    filtered = filtered.filter((r) => r.scheduledDate && r.scheduledDate >= filters.from!);
  }
  if (filters?.to && isValidDateString(filters.to)) {
    filtered = filtered.filter((r) => r.scheduledDate && r.scheduledDate <= filters.to!);
  }
  if (filters?.category && filters.category !== 'all') {
    filtered = filtered.filter((r) => r.category.toLowerCase() === filters.category!.toLowerCase());
  }
  if (filters?.q && filters.q.trim()) {
    const qLower = filters.q.trim().toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.title.toLowerCase().includes(qLower) ||
        r.category.toLowerCase().includes(qLower) ||
        (r.scheduledDate || '').includes(qLower)
    );
  }

  const hydrated = await hydrateQuizzesWithQuestionsAndStats(filtered);
  return { quizzes: hydrated };
}

export async function getAdminQuizAnalytics(filters?: { date?: string; from?: string; to?: string }) {
  assertCloudSqlReady();
  await reconcileDailyQuizSchedule();
  const { timezone, todayDate } = getTodayContext();

  const [allQuizzes, allQuestions, allAttempts, allAnswers] = await Promise.all([
    pgDb
      .select()
      .from(schema.dailyQuizzes)
      .orderBy(desc(schema.dailyQuizzes.scheduledDate)),
    pgDb
      .select()
      .from(schema.dailyQuizQuestions)
      .orderBy(asc(schema.dailyQuizQuestions.questionOrder)),
    pgDb.select().from(schema.dailyQuizAttempts),
    pgDb.select().from(schema.dailyQuizAnswers),
  ]);

  let filteredAttempts = allAttempts;
  if (filters?.date && isValidDateString(filters.date)) {
    filteredAttempts = filteredAttempts.filter((a) => a.quizDate === filters.date);
  } else {
    if (filters?.from && isValidDateString(filters.from)) {
      filteredAttempts = filteredAttempts.filter((a) => a.quizDate >= filters.from!);
    }
    if (filters?.to && isValidDateString(filters.to)) {
      filteredAttempts = filteredAttempts.filter((a) => a.quizDate <= filters.to!);
    }
  }

  const filteredAttemptIds = new Set(filteredAttempts.map((a) => a.id));
  const filteredAnswers = allAnswers.filter((ans) => filteredAttemptIds.has(ans.attemptId));

  const uniqueUsers = new Set(filteredAttempts.map((a) => a.userId));
  const completedAttempts = filteredAttempts.filter((a) => a.status === 'completed');
  const perfectScores = completedAttempts.filter((a) => a.score === 5).length;
  const totalPointsAwarded = completedAttempts.filter((a) => a.pointAwarded).length;
  const averageScore =
    completedAttempts.length > 0
      ? Number(
          (
            completedAttempts.reduce((acc, a) => acc + a.score, 0) /
            completedAttempts.length
          ).toFixed(2)
        )
      : 0;

  // Daily breakdown
  const dailyMap = new Map<
    string,
    {
      date: string;
      quizId: string;
      quizTitle: string;
      status: string;
      participants: number;
      completedCount: number;
      perfectCount: number;
      pointsAwarded: number;
      totalScore: number;
    }
  >();

  const quizById = new Map(allQuizzes.map((q) => [q.id, q]));

  for (const quiz of allQuizzes) {
    if (!quiz.scheduledDate) continue;
    if (filters?.date && quiz.scheduledDate !== filters.date) continue;
    if (filters?.from && quiz.scheduledDate < filters.from) continue;
    if (filters?.to && quiz.scheduledDate > filters.to) continue;
    if (quiz.status === 'draft') continue;

    dailyMap.set(quiz.scheduledDate, {
      date: quiz.scheduledDate,
      quizId: quiz.id,
      quizTitle: quiz.title,
      status: quiz.status,
      participants: 0,
      completedCount: 0,
      perfectCount: 0,
      pointsAwarded: 0,
      totalScore: 0,
    });
  }

  for (const att of filteredAttempts) {
    const q = quizById.get(att.quizId);
    const existing = dailyMap.get(att.quizDate) || {
      date: att.quizDate,
      quizId: att.quizId,
      quizTitle: q?.title || 'Daily Food Quiz',
      status: q?.status || 'completed',
      participants: 0,
      completedCount: 0,
      perfectCount: 0,
      pointsAwarded: 0,
      totalScore: 0,
    };
    existing.participants += 1;
    if (att.status === 'completed') {
      existing.completedCount += 1;
      existing.totalScore += att.score;
      if (att.score === 5) existing.perfectCount += 1;
      if (att.pointAwarded) existing.pointsAwarded += 1;
    }
    dailyMap.set(att.quizDate, existing);
  }

  const dailyStats = Array.from(dailyMap.values())
    .map((d) => ({
      date: d.date,
      quizId: d.quizId,
      quizTitle: d.quizTitle,
      status: d.status,
      participants: d.participants,
      completedCount: d.completedCount,
      perfectCount: d.perfectCount,
      pointsAwarded: d.pointsAwarded,
      averageScore:
        d.completedCount > 0 ? Number((d.totalScore / d.completedCount).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  // Per-question accuracy breakdown (for filtered date/quizzes)
  const answerAgg = new Map<string, { total: number; correct: number }>();
  for (const ans of filteredAnswers) {
    const cur = answerAgg.get(ans.questionId) || { total: 0, correct: 0 };
    cur.total += 1;
    if (ans.isCorrect) cur.correct += 1;
    answerAgg.set(ans.questionId, cur);
  }

  const relevantQuizIds = new Set(dailyStats.map((d) => d.quizId));
  const questionStats = allQuestions
    .filter((q) => relevantQuizIds.has(q.quizId))
    .map((q) => {
      const parent = quizById.get(q.quizId);
      const agg = answerAgg.get(q.id) || { total: 0, correct: 0 };
      return {
        questionId: q.id,
        quizId: q.quizId,
        quizDate: parent?.scheduledDate || null,
        quizTitle: parent?.title || '',
        questionOrder: q.questionOrder,
        category: q.category,
        prompt: q.prompt,
        totalAnswers: agg.total,
        correctCount: agg.correct,
        incorrectCount: agg.total - agg.correct,
        accuracyPct: agg.total > 0 ? Math.round((agg.correct / agg.total) * 100) : 0,
      };
    });

  return {
    todayDate,
    timezone,
    summary: {
      totalParticipatingUsers: uniqueUsers.size,
      totalAttempts: filteredAttempts.length,
      totalCompletedQuizzes: completedAttempts.length,
      totalPerfectScores: perfectScores,
      totalPointsAwarded,
      averageScore,
      totalQuizzesCreated: allQuizzes.length,
      scheduledUpcomingCount: allQuizzes.filter(
        (q) => q.status === 'scheduled' && (q.scheduledDate || '') >= todayDate
      ).length,
      publishedCount: allQuizzes.filter((q) => q.status === 'published').length,
      completedHistoryCount: allQuizzes.filter((q) => q.status === 'completed').length,
    },
    dailyStats,
    questionStats,
  };
}
