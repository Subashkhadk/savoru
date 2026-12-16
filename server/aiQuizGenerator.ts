import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { and, asc, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { pgDb, isCloudSqlConfigured } from '../src/db/index.ts';
import * as schema from '../src/db/schema.ts';
import {
  classifyGeminiFailure,
  isGeminiAvailable,
  recordAiFailure,
  recordAiRequestStart,
  recordAiSuccess,
  sanitizeAdminDiagnosticText,
} from './aiDiagnostics.ts';
import {
  db,
  getDateStringInTimeZone,
  isValidTimeZone,
  User,
} from './store.ts';
import { emitSocialEvent } from './realtime.ts';

export const AI_QUIZ_MODEL = 'gemini-4-hydrogen';

export const AI_QUIZ_TOPICS = [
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
] as const;

export const AI_QUIZ_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type QuizDifficulty = (typeof AI_QUIZ_DIFFICULTIES)[number];

export interface GeneratedQuestionDraft {
  category: string;
  difficulty: QuizDifficulty;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  imageUrl?: string | null;
}

export interface GeneratedQuizDraft {
  title: string;
  primaryCategory: string;
  questions: GeneratedQuestionDraft[];
}

export interface QuestionVerificationVerdict {
  questionOrder: number;
  isFactuallyAccurate: boolean;
  hasSingleUnambiguousCorrectAnswer: boolean;
  explanationMatchesCorrectIndex: boolean;
  verifiedCorrectIndex: number;
  issueReason?: string;
}

export type AiQuizGeneratorFn = (params: {
  targetDate: string | null;
  categories: string[];
  difficulties: QuizDifficulty[];
  existingPrompts: string[];
  singleQuestionSlot?: {
    questionOrder: number;
    category: string;
    difficulty: QuizDifficulty;
    avoidCategories: string[];
  };
}) => Promise<GeneratedQuizDraft | GeneratedQuestionDraft>;

export type AiQuizVerifierFn = (params: {
  questions: GeneratedQuestionDraft[];
}) => Promise<QuestionVerificationVerdict[]>;

export interface AiQuizSettingsRecord {
  id: string;
  enabled: boolean;
  autoPublish: boolean;
  publishTimeJst: string;
  timezone: string;
  aheadDays: number;
  fallbackReserveTarget: number;
  selectedCategories: string[];
  difficultyLevels: QuizDifficulty[];
  lastAutoRunAt: string | null;
  lastScheduledDateAttempted: string | null;
  lastPublishedDate: string | null;
  lastErrorAt: string | null;
  lastErrorMessage: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'in',
  'on',
  'at',
  'of',
  'for',
  'to',
  'from',
  'by',
  'with',
  'which',
  'what',
  'who',
  'where',
  'when',
  'why',
  'how',
  'does',
  'do',
  'did',
  'following',
  'traditionally',
  'typically',
  'commonly',
  'usually',
  'known',
  'called',
  'used',
  'made',
  'dish',
  'food',
  'cuisine',
]);

export function normalizePromptForComparison(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeSignificantWords(text: string): Set<string> {
  const norm = normalizePromptForComparison(text);
  const tokens = norm
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  return new Set(tokens);
}

export function computePromptSimilarity(a: string, b: string): number {
  const normA = normalizePromptForComparison(a);
  const normB = normalizePromptForComparison(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normA.length >= 24 && normB.length >= 24) {
    if (normA.includes(normB) || normB.includes(normA)) {
      return 0.92;
    }
  }
  const setA = tokenizeSignificantWords(normA);
  const setB = tokenizeSignificantWords(normB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

export function isValidYmd(value?: string | null): value is string {
  if (!value || typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addDaysYmd(baseYmd: string, offsetDays: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + offsetDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function getClockInTimeZone(timeZone = 'Asia/Tokyo', now = new Date()): {
  timezone: string;
  dateStr: string;
  hhmm: string;
} {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'Asia/Tokyo';
  const dateStr = getDateStringInTimeZone(safeTz, now);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  let hour = parts.find((p) => p.type === 'hour')?.value || '00';
  if (hour === '24') hour = '00';
  const minute = parts.find((p) => p.type === 'minute')?.value || '00';
  return {
    timezone: safeTz,
    dateStr,
    hhmm: `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`,
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const classified = classifyGeminiFailure({
      category: 'AI_NOT_CONFIGURED',
      code: 'AI_NOT_CONFIGURED',
    });
    recordAiFailure(classified);
    const err = new Error('AI service is not configured on the server.');
    (err as any).code = 'AI_NOT_CONFIGURED';
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('AI quiz generation request timed out.');
          (err as any).code = 'AI_TIMEOUT';
          (err as any).category = 'TIMEOUT';
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function extractJsonText(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

// ==========================================
// SETTINGS MANAGEMENT
// ==========================================
export async function getAiQuizSettings(): Promise<AiQuizSettingsRecord> {
  if (!isCloudSqlConfigured()) {
    const nowIso = new Date().toISOString();
    return {
      id: 'default',
      enabled: true,
      autoPublish: true,
      publishTimeJst: '09:00',
      timezone: 'Asia/Tokyo',
      aheadDays: 30,
      fallbackReserveTarget: 3,
      selectedCategories: [...AI_QUIZ_TOPICS],
      difficultyLevels: ['easy', 'medium', 'hard'],
      lastAutoRunAt: null,
      lastScheduledDateAttempted: null,
      lastPublishedDate: null,
      lastErrorAt: null,
      lastErrorMessage: null,
      updatedBy: null,
      updatedAt: nowIso,
    };
  }

  const rows = await pgDb
    .select()
    .from(schema.dailyQuizAiSettings)
    .where(eq(schema.dailyQuizAiSettings.id, 'default'))
    .limit(1);

  if (rows[0]) {
    const row = rows[0];
    const cats =
      Array.isArray(row.selectedCategories) && row.selectedCategories.length > 0
        ? row.selectedCategories
        : [...AI_QUIZ_TOPICS];
    const diffs =
      Array.isArray(row.difficultyLevels) && row.difficultyLevels.length > 0
        ? (row.difficultyLevels.filter((d) =>
            AI_QUIZ_DIFFICULTIES.includes(d as QuizDifficulty)
          ) as QuizDifficulty[])
        : (['easy', 'medium', 'hard'] as QuizDifficulty[]);

    return {
      id: row.id,
      enabled: row.enabled,
      autoPublish: row.autoPublish,
      publishTimeJst: row.publishTimeJst || '09:00',
      timezone: row.timezone || 'Asia/Tokyo',
      aheadDays: Math.max(1, Math.min(60, Number(row.aheadDays || 30))),
      fallbackReserveTarget: Math.max(0, Math.min(15, Number(row.fallbackReserveTarget ?? 3))),
      selectedCategories: cats,
      difficultyLevels: diffs.length > 0 ? diffs : ['easy', 'medium', 'hard'],
      lastAutoRunAt: row.lastAutoRunAt || null,
      lastScheduledDateAttempted: row.lastScheduledDateAttempted || null,
      lastPublishedDate: row.lastPublishedDate || null,
      lastErrorAt: row.lastErrorAt || null,
      lastErrorMessage: row.lastErrorMessage || null,
      updatedBy: row.updatedBy || null,
      updatedAt: row.updatedAt,
    };
  }

  const nowIso = new Date().toISOString();
  const initial: AiQuizSettingsRecord = {
    id: 'default',
    enabled: true,
    autoPublish: true,
    publishTimeJst: '09:00',
    timezone: 'Asia/Tokyo',
    aheadDays: 30,
    fallbackReserveTarget: 3,
    selectedCategories: [...AI_QUIZ_TOPICS],
    difficultyLevels: ['easy', 'medium', 'hard'],
    lastAutoRunAt: null,
    lastScheduledDateAttempted: null,
    lastPublishedDate: null,
    lastErrorAt: null,
    lastErrorMessage: null,
    updatedBy: 'system',
    updatedAt: nowIso,
  };

  await pgDb
    .insert(schema.dailyQuizAiSettings)
    .values({
      id: initial.id,
      enabled: initial.enabled,
      autoPublish: initial.autoPublish,
      publishTimeJst: initial.publishTimeJst,
      timezone: initial.timezone,
      aheadDays: initial.aheadDays,
      fallbackReserveTarget: initial.fallbackReserveTarget,
      selectedCategories: initial.selectedCategories,
      difficultyLevels: initial.difficultyLevels,
      lastAutoRunAt: null,
      lastScheduledDateAttempted: null,
      lastPublishedDate: null,
      lastErrorAt: null,
      lastErrorMessage: null,
      updatedBy: 'system',
      updatedAt: nowIso,
    })
    .onConflictDoNothing();

  return initial;
}

export async function updateAiQuizSettings(
  updates: Partial<{
    enabled: boolean;
    autoPublish: boolean;
    publishTimeJst: string;
    timezone: string;
    aheadDays: number;
    fallbackReserveTarget: number;
    selectedCategories: string[];
    difficultyLevels: string[];
  }>,
  admin?: Pick<User, 'id' | 'username'>
): Promise<AiQuizSettingsRecord> {
  const current = await getAiQuizSettings();
  const nowIso = new Date().toISOString();

  let nextPublishTime = current.publishTimeJst;
  if (typeof updates.publishTimeJst === 'string') {
    const trimmed = updates.publishTimeJst.trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed)) {
      const err = new Error('Publish time must be in 24-hour HH:mm format (e.g., 09:00).');
      (err as any).statusCode = 400;
      (err as any).code = 'INVALID_PUBLISH_TIME';
      throw err;
    }
    nextPublishTime = trimmed;
  }

  let nextTimezone = current.timezone || 'Asia/Tokyo';
  if (typeof updates.timezone === 'string' && updates.timezone.trim()) {
    if (!isValidTimeZone(updates.timezone.trim())) {
      const err = new Error('Invalid IANA timezone identifier.');
      (err as any).statusCode = 400;
      (err as any).code = 'INVALID_TIMEZONE';
      throw err;
    }
    nextTimezone = updates.timezone.trim();
  }

  let nextCategories = current.selectedCategories;
  if (Array.isArray(updates.selectedCategories)) {
    const cleaned = Array.from(
      new Set(updates.selectedCategories.map((c) => String(c || '').trim()).filter(Boolean))
    );
    if (cleaned.length === 0) {
      const err = new Error('Select at least one food category for AI quiz generation.');
      (err as any).statusCode = 400;
      (err as any).code = 'EMPTY_CATEGORIES';
      throw err;
    }
    nextCategories = cleaned;
  }

  let nextDifficulties = current.difficultyLevels;
  if (Array.isArray(updates.difficultyLevels)) {
    const cleaned = Array.from(
      new Set(
        updates.difficultyLevels
          .map((d) => String(d || '').trim().toLowerCase())
          .filter((d): d is QuizDifficulty =>
            AI_QUIZ_DIFFICULTIES.includes(d as QuizDifficulty)
          )
      )
    );
    if (cleaned.length === 0) {
      const err = new Error('Select at least one difficulty level (easy, medium, or hard).');
      (err as any).statusCode = 400;
      (err as any).code = 'EMPTY_DIFFICULTIES';
      throw err;
    }
    nextDifficulties = cleaned;
  }

  const nextAheadDays =
    typeof updates.aheadDays === 'number' && Number.isFinite(updates.aheadDays)
      ? Math.max(1, Math.min(60, Math.round(updates.aheadDays)))
      : current.aheadDays;

  const nextReserve =
    typeof updates.fallbackReserveTarget === 'number' &&
    Number.isFinite(updates.fallbackReserveTarget)
      ? Math.max(0, Math.min(15, Math.round(updates.fallbackReserveTarget)))
      : current.fallbackReserveTarget;

  const nextRecord: AiQuizSettingsRecord = {
    ...current,
    enabled: typeof updates.enabled === 'boolean' ? updates.enabled : current.enabled,
    autoPublish:
      typeof updates.autoPublish === 'boolean' ? updates.autoPublish : current.autoPublish,
    publishTimeJst: nextPublishTime,
    timezone: nextTimezone,
    aheadDays: nextAheadDays,
    fallbackReserveTarget: nextReserve,
    selectedCategories: nextCategories,
    difficultyLevels: nextDifficulties,
    updatedBy: admin?.username || current.updatedBy,
    updatedAt: nowIso,
  };

  if (isCloudSqlConfigured()) {
    await pgDb
      .update(schema.dailyQuizAiSettings)
      .set({
        enabled: nextRecord.enabled,
        autoPublish: nextRecord.autoPublish,
        publishTimeJst: nextRecord.publishTimeJst,
        timezone: nextRecord.timezone,
        aheadDays: nextRecord.aheadDays,
        fallbackReserveTarget: nextRecord.fallbackReserveTarget,
        selectedCategories: nextRecord.selectedCategories,
        difficultyLevels: nextRecord.difficultyLevels,
        updatedBy: nextRecord.updatedBy,
        updatedAt: nowIso,
      })
      .where(eq(schema.dailyQuizAiSettings.id, 'default'));
  }

  if (admin) {
    await db.ensureLoaded();
    db.addAuditLog({
      adminId: admin.id,
      adminUsername: admin.username,
      action: 'AI_QUIZ_SETTINGS_UPDATED',
      targetType: 'quiz',
      details: `Updated AI Daily Quiz settings: enabled=${nextRecord.enabled}, autoPublish=${nextRecord.autoPublish}, publishTime=${nextRecord.publishTimeJst} (${nextRecord.timezone}), aheadDays=${nextRecord.aheadDays}, categories=${nextRecord.selectedCategories.length}.`,
    });
    await db.flush();
  }

  emitSocialEvent('quiz:updated', { type: 'ai_settings_updated' }, { adminOnly: true });
  return nextRecord;
}

// ==========================================
// DEFAULT GEMINI INTERACTIONS API CALLERS
// ==========================================
function buildTopicRotationForQuiz(
  categories: string[],
  difficulties: QuizDifficulty[],
  seedStr: string
): Array<{ category: string; difficulty: QuizDifficulty }> {
  const pool = categories.length > 0 ? [...categories] : [...AI_QUIZ_TOPICS];
  const diffPool: QuizDifficulty[] =
    difficulties.length > 0 ? [...difficulties] : ['easy', 'medium', 'hard'];

  // Deterministic rotation seeded by date/id so each day explores fresh combinations
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }

  const rotatedCats: string[] = [];
  const used = new Set<string>();
  for (let i = 0; i < 5; i++) {
    const startIdx = (hash + i * 3) % pool.length;
    let chosen = pool[startIdx];
    if (pool.length >= 5 && used.has(chosen)) {
      for (let offset = 1; offset < pool.length; offset++) {
        const candidate = pool[(startIdx + offset) % pool.length];
        if (!used.has(candidate)) {
          chosen = candidate;
          break;
        }
      }
    }
    used.add(chosen);
    rotatedCats.push(chosen);
  }

  // Distribute requested difficulties across the 5 slots (e.g. easy, easy, medium, medium, hard)
  const slots: Array<{ category: string; difficulty: QuizDifficulty }> = [];
  for (let i = 0; i < 5; i++) {
    const diff = diffPool[(hash + i) % diffPool.length];
    slots.push({ category: rotatedCats[i], difficulty: diff });
  }
  return slots;
}

async function defaultGeminiQuizGenerator(params: {
  targetDate: string | null;
  categories: string[];
  difficulties: QuizDifficulty[];
  existingPrompts: string[];
  singleQuestionSlot?: {
    questionOrder: number;
    category: string;
    difficulty: QuizDifficulty;
    avoidCategories: string[];
  };
}): Promise<GeneratedQuizDraft | GeneratedQuestionDraft> {
  const ai = getGeminiClient();
  const recentSample = params.existingPrompts.slice(0, 60);
  const avoidText =
    recentSample.length > 0
      ? `Avoid repeating or paraphrasing ANY of these existing questions:\n- ${recentSample.join('\n- ')}`
      : 'Ensure every question is original and fresh.';

  if (params.singleQuestionSlot) {
    const slot = params.singleQuestionSlot;
    recordAiRequestStart(AI_QUIZ_MODEL);
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: AI_QUIZ_MODEL,
          system_instruction:
            'You are a world-renowned culinary historian and food trivia editor for SAVORU. Generate strictly factual, verifiable, unambiguous food culture trivia questions in clean English. Never invent facts. Ensure exactly 4 distinct answer options and 1 unambiguously correct answer whose explanation accurately describes that option.',
          input: `Generate 1 new food trivia question.
Required category: ${slot.category}
Required difficulty: ${slot.difficulty}
Try not to overlap with these other quiz categories: ${slot.avoidCategories.join(', ') || 'none'}.
${avoidText}

Return JSON matching the schema with:
- category (string)
- difficulty ("easy" | "medium" | "hard")
- prompt (clear single question, max 220 characters)
- options (array of exactly 4 concise, distinct options)
- correctIndex (integer 0, 1, 2, or 3)
- explanation (1-2 factual sentences confirming why options[correctIndex] is right)`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                category: { type: 'string' },
                difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
                prompt: { type: 'string' },
                options: {
                  type: 'array',
                  items: { type: 'string' },
                  minItems: 4,
                  maxItems: 4,
                },
                correctIndex: { type: 'integer', minimum: 0, maximum: 3 },
                explanation: { type: 'string' },
              },
              required: [
                'category',
                'difficulty',
                'prompt',
                'options',
                'correctIndex',
                'explanation',
              ],
            },
          },
          generation_config: { thinking_level: 'low' },
          store: false,
        }),
        25000
      );

      const raw = extractJsonText(interaction.output_text || '');
      if (!raw) {
        const emptyErr = new Error('Gemini returned an empty response for single question.');
        (emptyErr as any).category = 'EMPTY_RESPONSE';
        throw emptyErr;
      }
      const parsed = JSON.parse(raw);
      recordAiSuccess(AI_QUIZ_MODEL);
      return {
        category: String(parsed.category || slot.category).trim(),
        difficulty: AI_QUIZ_DIFFICULTIES.includes(parsed.difficulty)
          ? parsed.difficulty
          : slot.difficulty,
        prompt: String(parsed.prompt || '').trim(),
        options: [
          String(parsed.options?.[0] ?? '').trim(),
          String(parsed.options?.[1] ?? '').trim(),
          String(parsed.options?.[2] ?? '').trim(),
          String(parsed.options?.[3] ?? '').trim(),
        ],
        correctIndex: Number(parsed.correctIndex),
        explanation: String(parsed.explanation || '').trim(),
        imageUrl: null,
      };
    } catch (err: any) {
      recordAiFailure(classifyGeminiFailure(err));
      throw err;
    }
  }

  const slotPlan = buildTopicRotationForQuiz(
    params.categories,
    params.difficulties,
    params.targetDate || `${Date.now()}-${Math.random()}`
  );

  recordAiRequestStart(AI_QUIZ_MODEL);
  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: AI_QUIZ_MODEL,
        system_instruction:
          'You are the chief culinary trivia editor for SAVORU. Create engaging, strictly accurate, globally diverse Daily Food Quiz sets. Never generate trick, opinion-based, or ambiguous questions. Every answer and explanation must be 100% factually true and self-consistent.',
        input: `Create a 5-question Daily Food Quiz${params.targetDate ? ` for ${params.targetDate}` : ''}.
Follow this 5-question category and difficulty plan to ensure variety across cuisines and topics:
1. Category: ${slotPlan[0].category} | Difficulty: ${slotPlan[0].difficulty}
2. Category: ${slotPlan[1].category} | Difficulty: ${slotPlan[1].difficulty}
3. Category: ${slotPlan[2].category} | Difficulty: ${slotPlan[2].difficulty}
4. Category: ${slotPlan[3].category} | Difficulty: ${slotPlan[3].difficulty}
5. Category: ${slotPlan[4].category} | Difficulty: ${slotPlan[4].difficulty}

${avoidText}

Strict rules:
- Generate an appealing quiz title (5-10 words) and primaryCategory.
- Return EXACTLY 5 distinct questions.
- Each question must have EXACTLY 4 distinct answer options.
- Each question must have EXACTLY 1 unambiguously correct answer (correctIndex 0..3).
- Each explanation must be concise (1-2 sentences) and explicitly explain why options[correctIndex] is correct.`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              primaryCategory: { type: 'string' },
              questions: {
                type: 'array',
                minItems: 5,
                maxItems: 5,
                items: {
                  type: 'object',
                  properties: {
                    category: { type: 'string' },
                    difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
                    prompt: { type: 'string' },
                    options: {
                      type: 'array',
                      items: { type: 'string' },
                      minItems: 4,
                      maxItems: 4,
                    },
                    correctIndex: { type: 'integer', minimum: 0, maximum: 3 },
                    explanation: { type: 'string' },
                  },
                  required: [
                    'category',
                    'difficulty',
                    'prompt',
                    'options',
                    'correctIndex',
                    'explanation',
                  ],
                },
              },
            },
            required: ['title', 'primaryCategory', 'questions'],
          },
        },
        generation_config: { thinking_level: 'low' },
        store: false,
      }),
      35000
    );

    const raw = extractJsonText(interaction.output_text || '');
    if (!raw) {
      const emptyErr = new Error('Gemini returned an empty response for 5-question quiz.');
      (emptyErr as any).category = 'EMPTY_RESPONSE';
      throw emptyErr;
    }

    const parsed = JSON.parse(raw);
    const rawQuestions = Array.isArray(parsed?.questions) ? parsed.questions : [];
    recordAiSuccess(AI_QUIZ_MODEL);

    return {
      title: String(parsed?.title || 'Global Culinary Discovery Quiz').trim(),
      primaryCategory: String(
        parsed?.primaryCategory || slotPlan[0].category || 'Global Food Culture'
      ).trim(),
      questions: rawQuestions.map((q: any, idx: number) => ({
        category: String(q?.category || slotPlan[idx]?.category || 'Global Food Culture').trim(),
        difficulty: AI_QUIZ_DIFFICULTIES.includes(q?.difficulty)
          ? q.difficulty
          : slotPlan[idx]?.difficulty || 'medium',
        prompt: String(q?.prompt || '').trim(),
        options: [
          String(q?.options?.[0] ?? '').trim(),
          String(q?.options?.[1] ?? '').trim(),
          String(q?.options?.[2] ?? '').trim(),
          String(q?.options?.[3] ?? '').trim(),
        ],
        correctIndex: Number(q?.correctIndex),
        explanation: String(q?.explanation || '').trim(),
        imageUrl: null,
      })),
    };
  } catch (err: any) {
    recordAiFailure(classifyGeminiFailure(err));
    throw err;
  }
}

async function defaultGeminiQuestionVerifier(params: {
  questions: GeneratedQuestionDraft[];
}): Promise<QuestionVerificationVerdict[]> {
  const ai = getGeminiClient();
  const payloadText = params.questions
    .map((q, idx) => {
      const opts = q.options.map((o, i) => `  [${i}] ${o}`).join('\n');
      return `Question ${idx + 1} (${q.category} | ${q.difficulty}):
Prompt: ${q.prompt}
Options:
${opts}
Claimed correctIndex: ${q.correctIndex} ("${q.options[q.correctIndex] || ''}")
Claimed explanation: ${q.explanation}`;
    })
    .join('\n\n---\n\n');

  recordAiRequestStart(AI_QUIZ_MODEL);
  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: AI_QUIZ_MODEL,
        system_instruction:
          'You are a strict culinary fact-checker and quiz quality auditor. Independently verify each multiple-choice food question. Check: (1) is the factual claim accurate? (2) is there ONLY ONE unambiguously correct option among the 4 choices? (3) does the claimed explanation match and support options[claimedCorrectIndex]?',
        input: `Audit each of the following questions and return a verdict for every questionOrder:\n\n${payloadText}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              verdicts: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    questionOrder: { type: 'integer' },
                    isFactuallyAccurate: { type: 'boolean' },
                    hasSingleUnambiguousCorrectAnswer: { type: 'boolean' },
                    explanationMatchesCorrectIndex: { type: 'boolean' },
                    verifiedCorrectIndex: { type: 'integer', minimum: 0, maximum: 3 },
                    issueReason: { type: 'string' },
                  },
                  required: [
                    'questionOrder',
                    'isFactuallyAccurate',
                    'hasSingleUnambiguousCorrectAnswer',
                    'explanationMatchesCorrectIndex',
                    'verifiedCorrectIndex',
                  ],
                },
              },
            },
            required: ['verdicts'],
          },
        },
        generation_config: { thinking_level: 'low' },
        store: false,
      }),
      30000
    );

    const raw = extractJsonText(interaction.output_text || '');
    if (!raw) {
      throw new Error('Empty verification response from Gemini.');
    }
    const parsed = JSON.parse(raw);
    recordAiSuccess(AI_QUIZ_MODEL);
    const list = Array.isArray(parsed?.verdicts) ? parsed.verdicts : [];
    return list.map((v: any, idx: number) => ({
      questionOrder: Number.isInteger(Number(v?.questionOrder))
        ? Number(v.questionOrder)
        : idx + 1,
      isFactuallyAccurate: Boolean(v?.isFactuallyAccurate),
      hasSingleUnambiguousCorrectAnswer: Boolean(v?.hasSingleUnambiguousCorrectAnswer),
      explanationMatchesCorrectIndex: Boolean(v?.explanationMatchesCorrectIndex),
      verifiedCorrectIndex: Number(v?.verifiedCorrectIndex),
      issueReason: typeof v?.issueReason === 'string' ? v.issueReason.trim() : undefined,
    }));
  } catch (err: any) {
    recordAiFailure(classifyGeminiFailure(err));
    throw err;
  }
}

// ==========================================
// MULTI-LAYER VALIDATION & DUPLICATE GUARD
// ==========================================
export interface HistoricalQuestionEntry {
  quizId: string;
  quizTitle: string;
  scheduledDate: string | null;
  status: string;
  questionOrder: number;
  prompt: string;
  normalizedPrompt: string;
}

export async function loadHistoricalQuestions(excludeQuizId?: string): Promise<HistoricalQuestionEntry[]> {
  if (!isCloudSqlConfigured()) return [];
  const rows = await pgDb
    .select({
      quizId: schema.dailyQuizQuestions.quizId,
      questionOrder: schema.dailyQuizQuestions.questionOrder,
      prompt: schema.dailyQuizQuestions.prompt,
      normalizedPrompt: schema.dailyQuizQuestions.normalizedPrompt,
      quizTitle: schema.dailyQuizzes.title,
      scheduledDate: schema.dailyQuizzes.scheduledDate,
      status: schema.dailyQuizzes.status,
      validationStatus: schema.dailyQuizzes.validationStatus,
    })
    .from(schema.dailyQuizQuestions)
    .innerJoin(schema.dailyQuizzes, eq(schema.dailyQuizQuestions.quizId, schema.dailyQuizzes.id))
    .where(
      and(
        excludeQuizId ? ne(schema.dailyQuizQuestions.quizId, excludeQuizId) : sql`true`,
        ne(schema.dailyQuizzes.validationStatus, 'rejected')
      )
    );

  return rows.map((r) => ({
    quizId: r.quizId,
    quizTitle: r.quizTitle,
    scheduledDate: r.scheduledDate,
    status: r.status,
    questionOrder: r.questionOrder,
    prompt: r.prompt,
    normalizedPrompt: r.normalizedPrompt,
  }));
}

export interface QuestionValidationResult {
  valid: boolean;
  code?: string;
  reason?: string;
}

export function validateQuestionStructureAndUniqueness(params: {
  question: GeneratedQuestionDraft;
  questionOrder: number;
  historicalQuestions: HistoricalQuestionEntry[];
  siblingPrompts: string[];
}): QuestionValidationResult {
  const { question: q, questionOrder, historicalQuestions, siblingPrompts } = params;
  const prompt = String(q?.prompt || '').trim();
  if (prompt.length < 12) {
    return {
      valid: false,
      code: 'PROMPT_TOO_SHORT',
      reason: `Q${questionOrder}: Question prompt is missing or too short.`,
    };
  }
  if (prompt.length > 350) {
    return {
      valid: false,
      code: 'PROMPT_TOO_LONG',
      reason: `Q${questionOrder}: Question prompt exceeds 350 characters.`,
    };
  }

  if (!Array.isArray(q.options) || q.options.length !== 4) {
    return {
      valid: false,
      code: 'INVALID_OPTIONS_COUNT',
      reason: `Q${questionOrder}: Must contain exactly 4 options.`,
    };
  }

  const trimmedOpts = q.options.map((o) => String(o || '').trim());
  if (trimmedOpts.some((o) => !o)) {
    return {
      valid: false,
      code: 'EMPTY_OPTION',
      reason: `Q${questionOrder}: All 4 options must be non-empty.`,
    };
  }

  const distinctOpts = new Set(trimmedOpts.map((o) => normalizePromptForComparison(o)));
  if (distinctOpts.size < 4) {
    return {
      valid: false,
      code: 'DUPLICATE_OPTIONS',
      reason: `Q${questionOrder}: All 4 options must be distinct.`,
    };
  }

  if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 3) {
    return {
      valid: false,
      code: 'INVALID_CORRECT_INDEX',
      reason: `Q${questionOrder}: correctIndex must be 0, 1, 2, or 3.`,
    };
  }

  const explanation = String(q.explanation || '').trim();
  if (explanation.length < 15) {
    return {
      valid: false,
      code: 'MISSING_EXPLANATION',
      reason: `Q${questionOrder}: Educational explanation must be at least 15 characters.`,
    };
  }

  // Deterministic explanation-contradiction heuristic:
  // If explanation explicitly says "incorrect" for the chosen option or names another option as "correct answer is X", reject.
  const normExp = normalizePromptForComparison(explanation);
  const chosenNorm = normalizePromptForComparison(trimmedOpts[q.correctIndex]);
  for (let i = 0; i < 4; i++) {
    if (i === q.correctIndex) continue;
    const otherNorm = normalizePromptForComparison(trimmedOpts[i]);
    if (
      otherNorm.length >= 4 &&
      (normExp.includes(`correct answer is ${otherNorm}`) ||
        normExp.includes(`the right answer is ${otherNorm}`)) &&
      !normExp.includes(chosenNorm)
    ) {
      return {
        valid: false,
        code: 'EXPLANATION_MISMATCH',
        reason: `Q${questionOrder}: Explanation appears to support option ${i + 1} ("${trimmedOpts[i]}") instead of selected correctIndex ${q.correctIndex}.`,
      };
    }
  }

  const normPrompt = normalizePromptForComparison(prompt);

  // Check against sibling questions in the same 5-question batch
  for (const sib of siblingPrompts) {
    const sim = computePromptSimilarity(normPrompt, sib);
    if (sim >= 0.72) {
      return {
        valid: false,
        code: 'DUPLICATE_IN_QUIZ',
        reason: `Q${questionOrder}: Too similar to another question in the same quiz.`,
      };
    }
  }

  // Check against all historical questions in Cloud SQL
  for (const hist of historicalQuestions) {
    if (hist.normalizedPrompt === normPrompt) {
      return {
        valid: false,
        code: 'DUPLICATE_HISTORICAL_EXACT',
        reason: `Q${questionOrder}: Exact duplicate of Q${hist.questionOrder} in "${hist.quizTitle}" (${hist.scheduledDate || hist.status}).`,
      };
    }
    const sim = computePromptSimilarity(normPrompt, hist.normalizedPrompt);
    if (sim >= 0.75) {
      return {
        valid: false,
        code: 'DUPLICATE_HISTORICAL_SIMILAR',
        reason: `Q${questionOrder}: Near-duplicate (${Math.round(sim * 100)}% overlap) of "${hist.quizTitle}" (${hist.scheduledDate || hist.status}).`,
      };
    }
  }

  return { valid: true };
}

async function generateAndValidateFiveQuestions(params: {
  targetDate: string | null;
  categories: string[];
  difficulties: QuizDifficulty[];
  historicalQuestions: HistoricalQuestionEntry[];
  generatorFn: AiQuizGeneratorFn;
  verifierFn: AiQuizVerifierFn;
  errorsOut: Array<{
    date?: string;
    questionOrder?: number;
    code: string;
    message: string;
    promptSnippet?: string;
  }>;
}): Promise<{
  title: string;
  primaryCategory: string;
  questions: Array<
    GeneratedQuestionDraft & {
      validationStatus: 'valid' | 'invalid';
      validationNote: string | null;
      factVerified: boolean;
      verificationSource: string;
    }
  >;
  allValid: boolean;
  validationErrors: string[];
  retriedQuestionsCount: number;
}> {
  const existingPrompts = params.historicalQuestions.map((h) => h.prompt);
  const initialDraftRaw = (await params.generatorFn({
    targetDate: params.targetDate,
    categories: params.categories,
    difficulties: params.difficulties,
    existingPrompts,
  })) as GeneratedQuizDraft;

  const title =
    String(initialDraftRaw?.title || '').trim() ||
    (params.targetDate
      ? `SAVORU Culinary Challenge (${params.targetDate})`
      : 'SAVORU Global Culinary Challenge');
  const primaryCategory =
    String(initialDraftRaw?.primaryCategory || '').trim() ||
    params.categories[0] ||
    'Global Food Culture';

  const slotPlan = buildTopicRotationForQuiz(
    params.categories,
    params.difficulties,
    params.targetDate || title
  );

  const working: GeneratedQuestionDraft[] = [];
  const rawList = Array.isArray(initialDraftRaw?.questions) ? initialDraftRaw.questions : [];
  for (let i = 0; i < 5; i++) {
    const q = rawList[i];
    if (q) {
      working.push({
        category: String(q.category || slotPlan[i].category).trim(),
        difficulty: AI_QUIZ_DIFFICULTIES.includes(q.difficulty)
          ? q.difficulty
          : slotPlan[i].difficulty,
        prompt: String(q.prompt || '').trim(),
        options: [
          String(q.options?.[0] ?? '').trim(),
          String(q.options?.[1] ?? '').trim(),
          String(q.options?.[2] ?? '').trim(),
          String(q.options?.[3] ?? '').trim(),
        ],
        correctIndex: Number.isInteger(Number(q.correctIndex)) ? Number(q.correctIndex) : 0,
        explanation: String(q.explanation || '').trim(),
        imageUrl: q.imageUrl || null,
      });
    } else {
      working.push({
        category: slotPlan[i].category,
        difficulty: slotPlan[i].difficulty,
        prompt: '',
        options: ['', '', '', ''],
        correctIndex: 0,
        explanation: '',
        imageUrl: null,
      });
    }
  }

  let retriedQuestionsCount = 0;
  const maxRetriesPerSlot = 3;

  // Step A: Structural + Duplicate validation with automatic per-slot regeneration
  for (let i = 0; i < 5; i++) {
    let attempt = 0;
    while (attempt <= maxRetriesPerSlot) {
      const siblingPrompts = working
        .filter((_, idx) => idx !== i)
        .map((q) => q.prompt)
        .filter(Boolean);
      const check = validateQuestionStructureAndUniqueness({
        question: working[i],
        questionOrder: i + 1,
        historicalQuestions: params.historicalQuestions,
        siblingPrompts,
      });

      if (check.valid) break;

      params.errorsOut.push({
        date: params.targetDate || undefined,
        questionOrder: i + 1,
        code: check.code || 'VALIDATION_FAILED',
        message: check.reason || 'Question validation failed.',
        promptSnippet: working[i].prompt.slice(0, 120),
      });

      if (attempt >= maxRetriesPerSlot) break;

      attempt += 1;
      retriedQuestionsCount += 1;
      const avoidCats = working
        .filter((_, idx) => idx !== i)
        .map((q) => q.category)
        .filter(Boolean);
      const regenerated = (await params.generatorFn({
        targetDate: params.targetDate,
        categories: params.categories,
        difficulties: params.difficulties,
        existingPrompts: [
          ...existingPrompts,
          ...working.map((q) => q.prompt).filter(Boolean),
        ],
        singleQuestionSlot: {
          questionOrder: i + 1,
          category: slotPlan[i].category,
          difficulty: slotPlan[i].difficulty,
          avoidCategories: avoidCats,
        },
      })) as GeneratedQuestionDraft;

      const single =
        (regenerated as any)?.questions?.[0] || regenerated;
      working[i] = {
        category: String(single?.category || slotPlan[i].category).trim(),
        difficulty: AI_QUIZ_DIFFICULTIES.includes(single?.difficulty)
          ? single.difficulty
          : slotPlan[i].difficulty,
        prompt: String(single?.prompt || '').trim(),
        options: [
          String(single?.options?.[0] ?? '').trim(),
          String(single?.options?.[1] ?? '').trim(),
          String(single?.options?.[2] ?? '').trim(),
          String(single?.options?.[3] ?? '').trim(),
        ],
        correctIndex: Number.isInteger(Number(single?.correctIndex))
          ? Number(single.correctIndex)
          : 0,
        explanation: String(single?.explanation || '').trim(),
        imageUrl: single?.imageUrl || null,
      };
    }
  }

  // Step B: Factual & Explanation-consistency verification pass
  let verdicts: QuestionVerificationVerdict[] = [];
  try {
    verdicts = await params.verifierFn({ questions: working });
  } catch (err: any) {
    params.errorsOut.push({
      date: params.targetDate || undefined,
      code: 'FACT_VERIFIER_UNAVAILABLE',
      message: `Factual verifier pass failed: ${sanitizeAdminDiagnosticText(err?.message || 'Unknown error')}`,
    });
    // Do NOT silently pass if verifier threw — fail closed unless structural + explanation failed?
    // Wait: rethrow so caller marks generation failed & triggers safe retry / fallback!
    throw err;
  }

  const verdictByOrder = new Map<number, QuestionVerificationVerdict>();
  for (const v of verdicts) {
    verdictByOrder.set(v.questionOrder, v);
  }

  // Regenerate any question rejected by factual verifier (1 retry loop per rejected question)
  for (let i = 0; i < 5; i++) {
    const v = verdictByOrder.get(i + 1);
    const passesFact =
      v &&
      v.isFactuallyAccurate &&
      v.hasSingleUnambiguousCorrectAnswer &&
      v.explanationMatchesCorrectIndex &&
      v.verifiedCorrectIndex === working[i].correctIndex;

    if (passesFact) continue;

    params.errorsOut.push({
      date: params.targetDate || undefined,
      questionOrder: i + 1,
      code: 'FACT_VERIFICATION_REJECTED',
      message:
        v?.issueReason ||
        `Q${i + 1}: Failed factual accuracy / single-answer / explanation consistency check.`,
      promptSnippet: working[i].prompt.slice(0, 120),
    });

    // Attempt up to 2 regenerations for factually rejected question
    for (let retry = 0; retry < 2; retry++) {
      retriedQuestionsCount += 1;
      const avoidCats = working
        .filter((_, idx) => idx !== i)
        .map((q) => q.category)
        .filter(Boolean);
      const regenRaw = (await params.generatorFn({
        targetDate: params.targetDate,
        categories: params.categories,
        difficulties: params.difficulties,
        existingPrompts: [
          ...existingPrompts,
          ...working.map((q) => q.prompt).filter(Boolean),
        ],
        singleQuestionSlot: {
          questionOrder: i + 1,
          category: slotPlan[i].category,
          difficulty: slotPlan[i].difficulty,
          avoidCategories: avoidCats,
        },
      })) as GeneratedQuestionDraft;

      const candidate = (regenRaw as any)?.questions?.[0] || regenRaw;
      const candidateDraft: GeneratedQuestionDraft = {
        category: String(candidate?.category || slotPlan[i].category).trim(),
        difficulty: AI_QUIZ_DIFFICULTIES.includes(candidate?.difficulty)
          ? candidate.difficulty
          : slotPlan[i].difficulty,
        prompt: String(candidate?.prompt || '').trim(),
        options: [
          String(candidate?.options?.[0] ?? '').trim(),
          String(candidate?.options?.[1] ?? '').trim(),
          String(candidate?.options?.[2] ?? '').trim(),
          String(candidate?.options?.[3] ?? '').trim(),
        ],
        correctIndex: Number.isInteger(Number(candidate?.correctIndex))
          ? Number(candidate.correctIndex)
          : 0,
        explanation: String(candidate?.explanation || '').trim(),
        imageUrl: candidate?.imageUrl || null,
      };

      const structCheck = validateQuestionStructureAndUniqueness({
        question: candidateDraft,
        questionOrder: i + 1,
        historicalQuestions: params.historicalQuestions,
        siblingPrompts: working.filter((_, idx) => idx !== i).map((q) => q.prompt),
      });
      if (!structCheck.valid) {
        params.errorsOut.push({
          date: params.targetDate || undefined,
          questionOrder: i + 1,
          code: structCheck.code || 'REGEN_STRUCTURE_INVALID',
          message: structCheck.reason || 'Regenerated question failed structural check.',
          promptSnippet: candidateDraft.prompt.slice(0, 120),
        });
        continue;
      }

      const reVerdicts = await params.verifierFn({ questions: [candidateDraft] });
      const rv = reVerdicts[0];
      if (
        rv &&
        rv.isFactuallyAccurate &&
        rv.hasSingleUnambiguousCorrectAnswer &&
        rv.explanationMatchesCorrectIndex &&
        rv.verifiedCorrectIndex === candidateDraft.correctIndex
      ) {
        working[i] = candidateDraft;
        verdictByOrder.set(i + 1, { ...rv, questionOrder: i + 1 });
        break;
      } else {
        params.errorsOut.push({
          date: params.targetDate || undefined,
          questionOrder: i + 1,
          code: 'REGEN_FACT_REJECTED',
          message:
            rv?.issueReason || `Regenerated Q${i + 1} still failed factual verification.`,
          promptSnippet: candidateDraft.prompt.slice(0, 120),
        });
      }
    }
  }

  // Final validation summary across all 5 slots
  const finalErrors: string[] = [];
  const distinctCats = new Set(
    working.map((q) => q.category.toLowerCase().trim()).filter(Boolean)
  );
  if (params.categories.length >= 4 && distinctCats.size < 3) {
    finalErrors.push(
      `Topic diversity too narrow (${distinctCats.size} distinct categories across 5 questions).`
    );
  }

  const annotatedQuestions = working.map((q, idx) => {
    const struct = validateQuestionStructureAndUniqueness({
      question: q,
      questionOrder: idx + 1,
      historicalQuestions: params.historicalQuestions,
      siblingPrompts: working.filter((_, sIdx) => sIdx !== idx).map((s) => s.prompt),
    });
    const verdict = verdictByOrder.get(idx + 1);
    const factOk = Boolean(
      verdict &&
        verdict.isFactuallyAccurate &&
        verdict.hasSingleUnambiguousCorrectAnswer &&
        verdict.explanationMatchesCorrectIndex &&
        verdict.verifiedCorrectIndex === q.correctIndex
    );

    let note: string | null = null;
    if (!struct.valid) {
      note = struct.reason || 'Structural or duplicate check failed.';
      finalErrors.push(note);
    } else if (!factOk) {
      note =
        verdict?.issueReason ||
        `Q${idx + 1}: Factual verification or explanation consistency failed.`;
      finalErrors.push(note);
    }

    return {
      ...q,
      validationStatus: (struct.valid && factOk ? 'valid' : 'invalid') as 'valid' | 'invalid',
      validationNote: note,
      factVerified: factOk,
      verificationSource: AI_QUIZ_MODEL,
    };
  });

  return {
    title,
    primaryCategory,
    questions: annotatedQuestions,
    allValid:
      annotatedQuestions.length === 5 &&
      annotatedQuestions.every((q) => q.validationStatus === 'valid') &&
      finalErrors.length === 0,
    validationErrors: finalErrors,
    retriedQuestionsCount,
  };
}

// ==========================================
// PUBLIC GENERATION & MANAGEMENT FUNCTIONS
// ==========================================
export async function generateSingleAiQuiz(params: {
  targetDate?: string | null;
  saveAsFallbackReserve?: boolean;
  triggerType?: 'manual_now' | 'batch_schedule' | 'cron';
  createdBy?: string;
  categoriesOverride?: string[];
  difficultiesOverride?: QuizDifficulty[];
  generatorFn?: AiQuizGeneratorFn;
  verifierFn?: AiQuizVerifierFn;
}) {
  if (!isCloudSqlConfigured()) {
    throw new Error('Cloud SQL database is required.');
  }
  const settings = await getAiQuizSettings();
  const categories =
    params.categoriesOverride && params.categoriesOverride.length > 0
      ? params.categoriesOverride
      : settings.selectedCategories;
  const difficulties =
    params.difficultiesOverride && params.difficultiesOverride.length > 0
      ? params.difficultiesOverride
      : settings.difficultyLevels;

  const targetDate =
    params.targetDate && isValidYmd(params.targetDate) ? params.targetDate.trim() : null;
  const isFallbackReserve = Boolean(params.saveAsFallbackReserve && !targetDate);

  const runId = `dqgen-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const startedAt = new Date().toISOString();
  const errors: schema.DailyQuizGenerationErrorItem[] = [];

  await pgDb.insert(schema.dailyQuizGenerationLogs).values({
    id: runId,
    triggerType: params.triggerType || 'manual_now',
    status: 'running',
    targetDates: targetDate ? [targetDate] : [],
    requestedCount: 1,
    generatedCount: 0,
    validatedCount: 0,
    rejectedCount: 0,
    retriedQuestionsCount: 0,
    createdQuizIds: [],
    errors: [],
    modelUsed: AI_QUIZ_MODEL,
    createdBy: params.createdBy || 'system',
    startedAt,
    completedAt: null,
  });

  try {
    if (targetDate) {
      const existingSlot = await pgDb
        .select({
          id: schema.dailyQuizzes.id,
          title: schema.dailyQuizzes.title,
          status: schema.dailyQuizzes.status,
        })
        .from(schema.dailyQuizzes)
        .where(
          and(
            eq(schema.dailyQuizzes.scheduledDate, targetDate),
            inArray(schema.dailyQuizzes.status, ['scheduled', 'published', 'completed'])
          )
        )
        .limit(1);

      if (existingSlot[0]) {
        const err = new Error(
          `Date ${targetDate} already has a ${existingSlot[0].status} quiz ("${existingSlot[0].title}").`
        );
        (err as any).statusCode = 409;
        (err as any).code = 'DATE_SLOT_OCCUPIED';
        throw err;
      }
    }

    const historicalQuestions = await loadHistoricalQuestions();
    const generatorFn = params.generatorFn || defaultGeminiQuizGenerator;
    const verifierFn = params.verifierFn || defaultGeminiQuestionVerifier;

    const generated = await generateAndValidateFiveQuestions({
      targetDate,
      categories,
      difficulties,
      historicalQuestions,
      generatorFn,
      verifierFn,
      errorsOut: errors,
    });

    const nowIso = new Date().toISOString();
    const quizId = `dqz-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const shouldSchedule = Boolean(
      targetDate && generated.allValid && settings.autoPublish
    );
    const quizStatus = shouldSchedule ? 'scheduled' : 'draft';
    const validationStatus = generated.allValid
      ? settings.autoPublish
        ? 'valid'
        : 'valid'
      : 'invalid';

    const distinctDiffs = Array.from(new Set(generated.questions.map((q) => q.difficulty)));
    const difficultyMix =
      distinctDiffs.length === 1 ? distinctDiffs[0] : 'mixed';

    await pgDb.transaction(async (tx) => {
      await tx.insert(schema.dailyQuizzes).values({
        id: quizId,
        title: generated.title,
        scheduledDate: generated.allValid ? targetDate : null,
        category: generated.primaryCategory,
        status: quizStatus,
        source: 'ai',
        generationStatus: generated.allValid ? 'generated' : 'failed',
        validationStatus,
        validationErrors: generated.validationErrors,
        generationRunId: runId,
        difficultyMix,
        isFallbackReserve: generated.allValid && isFallbackReserve,
        approvedBy: null,
        approvedAt: null,
        rejectedReason: generated.allValid
          ? null
          : generated.validationErrors.join(' | ').slice(0, 500),
        publishedAt: null,
        completedAt: null,
        createdBy: params.createdBy || 'ai-generator',
        updatedBy: params.createdBy || 'ai-generator',
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      for (let i = 0; i < generated.questions.length; i++) {
        const q = generated.questions[i];
        await tx.insert(schema.dailyQuizQuestions).values({
          id: `qq-${Date.now()}-${i + 1}-${crypto.randomBytes(3).toString('hex')}`,
          quizId,
          questionOrder: i + 1,
          category: q.category,
          difficulty: q.difficulty,
          prompt: q.prompt,
          normalizedPrompt: normalizePromptForComparison(q.prompt),
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          imageUrl: q.imageUrl || null,
          validationStatus: q.validationStatus,
          validationNote: q.validationNote,
          factVerified: q.factVerified,
          verificationSource: q.verificationSource,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    });

    await pgDb
      .update(schema.dailyQuizGenerationLogs)
      .set({
        status: generated.allValid ? 'completed' : 'partial',
        generatedCount: 1,
        validatedCount: generated.allValid ? 1 : 0,
        rejectedCount: generated.allValid ? 0 : 1,
        retriedQuestionsCount: generated.retriedQuestionsCount,
        createdQuizIds: [quizId],
        errors,
        completedAt: nowIso,
      })
      .where(eq(schema.dailyQuizGenerationLogs.id, runId));

    emitSocialEvent(
      'quiz:updated',
      { type: 'ai_generated', quizId, scheduledDate: targetDate },
      { adminOnly: true }
    );

    return {
      runId,
      quizId,
      allValid: generated.allValid,
      status: quizStatus,
      validationStatus,
      validationErrors: generated.validationErrors,
      retriedQuestionsCount: generated.retriedQuestionsCount,
      errors,
    };
  } catch (err: any) {
    const nowIso = new Date().toISOString();
    const safeMsg = sanitizeAdminDiagnosticText(err?.message || 'AI quiz generation failed.');
    errors.push({
      date: targetDate || undefined,
      code: String(err?.code || 'AI_GENERATION_FAILED'),
      message: safeMsg,
    });
    await pgDb
      .update(schema.dailyQuizGenerationLogs)
      .set({
        status: 'failed',
        rejectedCount: 1,
        errors,
        completedAt: nowIso,
      })
      .where(eq(schema.dailyQuizGenerationLogs.id, runId));

    await pgDb
      .update(schema.dailyQuizAiSettings)
      .set({
        lastErrorAt: nowIso,
        lastErrorMessage: safeMsg,
        updatedAt: nowIso,
      })
      .where(eq(schema.dailyQuizAiSettings.id, 'default'))
      .catch(() => {});

    throw err;
  }
}

export async function generateAiQuizBatch(params: {
  days: number;
  startDate?: string;
  explicitDates?: string[];
  includeFallbackReserve?: boolean;
  triggerType?: 'batch_schedule' | 'cron';
  createdBy?: string;
  generatorFn?: AiQuizGeneratorFn;
  verifierFn?: AiQuizVerifierFn;
}) {
  if (!isCloudSqlConfigured()) {
    throw new Error('Cloud SQL database is required.');
  }

  const settings = await getAiQuizSettings();
  const days = Math.max(1, Math.min(31, Math.round(params.days || 30)));
  const clock = getClockInTimeZone(settings.timezone || 'Asia/Tokyo');
  const startDate =
    params.startDate && isValidYmd(params.startDate) ? params.startDate : clock.dateStr;

  const targetDates: string[] =
    Array.isArray(params.explicitDates) && params.explicitDates.length > 0
      ? params.explicitDates.filter((d) => isValidYmd(d))
      : Array.from({ length: days }, (_, i) => addDaysYmd(startDate, i));

  // Determine which dates already have a valid scheduled / published / completed quiz
  const existingQuizzes = await pgDb
    .select({
      id: schema.dailyQuizzes.id,
      scheduledDate: schema.dailyQuizzes.scheduledDate,
      status: schema.dailyQuizzes.status,
      isFallbackReserve: schema.dailyQuizzes.isFallbackReserve,
      validationStatus: schema.dailyQuizzes.validationStatus,
    })
    .from(schema.dailyQuizzes);

  const occupiedDates = new Set(
    existingQuizzes
      .filter(
        (q) =>
          q.scheduledDate &&
          ['scheduled', 'published', 'completed'].includes(q.status)
      )
      .map((q) => q.scheduledDate!)
  );

  const missingDates = targetDates.filter((d) => !occupiedDates.has(d));

  const currentReserveCount = existingQuizzes.filter(
    (q) =>
      q.isFallbackReserve &&
      q.status === 'draft' &&
      (q.validationStatus === 'valid' || q.validationStatus === 'approved')
  ).length;
  const reserveNeeded = params.includeFallbackReserve
    ? Math.max(0, settings.fallbackReserveTarget - currentReserveCount)
    : 0;

  const totalWorkItems = missingDates.length + reserveNeeded;
  const runId = `dqbatch-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const startedAt = new Date().toISOString();

  await pgDb.insert(schema.dailyQuizGenerationLogs).values({
    id: runId,
    triggerType: params.triggerType || 'batch_schedule',
    status: totalWorkItems === 0 ? 'completed' : 'running',
    targetDates: missingDates,
    requestedCount: totalWorkItems,
    generatedCount: 0,
    validatedCount: 0,
    rejectedCount: 0,
    retriedQuestionsCount: 0,
    createdQuizIds: [],
    errors: [],
    modelUsed: AI_QUIZ_MODEL,
    createdBy: params.createdBy || 'system',
    startedAt,
    completedAt: totalWorkItems === 0 ? startedAt : null,
  });

  if (totalWorkItems === 0) {
    return {
      runId,
      requestedCount: 0,
      generatedCount: 0,
      validatedCount: 0,
      rejectedCount: 0,
      skippedExistingCount: targetDates.length,
      createdQuizIds: [] as string[],
      errors: [] as schema.DailyQuizGenerationErrorItem[],
    };
  }

  const generatorFn = params.generatorFn || defaultGeminiQuizGenerator;
  const verifierFn = params.verifierFn || defaultGeminiQuestionVerifier;
  const historicalQuestions = await loadHistoricalQuestions();

  const errors: schema.DailyQuizGenerationErrorItem[] = [];
  const createdQuizIds: string[] = [];
  let generatedCount = 0;
  let validatedCount = 0;
  let rejectedCount = 0;
  let retriedQuestionsCount = 0;

  const jobs: Array<{ targetDate: string | null; isReserve: boolean }> = [
    ...missingDates.map((d) => ({ targetDate: d, isReserve: false })),
    ...Array.from({ length: reserveNeeded }, () => ({
      targetDate: null,
      isReserve: true,
    })),
  ];

  for (const job of jobs) {
    try {
      const result = await generateAndValidateFiveQuestions({
        targetDate: job.targetDate,
        categories: settings.selectedCategories,
        difficulties: settings.difficultyLevels,
        historicalQuestions,
        generatorFn,
        verifierFn,
        errorsOut: errors,
      });

      retriedQuestionsCount += result.retriedQuestionsCount;
      generatedCount += 1;

      const nowIso = new Date().toISOString();
      const quizId = `dqz-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const canSchedule = Boolean(
        job.targetDate && result.allValid && settings.autoPublish
      );
      const quizStatus = canSchedule ? 'scheduled' : 'draft';
      const validationStatus = result.allValid ? 'valid' : 'invalid';
      const distinctDiffs = Array.from(new Set(result.questions.map((q) => q.difficulty)));

      await pgDb.transaction(async (tx) => {
        await tx.insert(schema.dailyQuizzes).values({
          id: quizId,
          title: result.title,
          scheduledDate: result.allValid ? job.targetDate : null,
          category: result.primaryCategory,
          status: quizStatus,
          source: 'ai',
          generationStatus: result.allValid ? 'generated' : 'failed',
          validationStatus,
          validationErrors: result.validationErrors,
          generationRunId: runId,
          difficultyMix: distinctDiffs.length === 1 ? distinctDiffs[0] : 'mixed',
          isFallbackReserve: result.allValid && job.isReserve,
          approvedBy: null,
          approvedAt: null,
          rejectedReason: result.allValid
            ? null
            : result.validationErrors.join(' | ').slice(0, 500),
          publishedAt: null,
          completedAt: null,
          createdBy: params.createdBy || 'ai-batch',
          updatedBy: params.createdBy || 'ai-batch',
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        for (let idx = 0; idx < result.questions.length; idx++) {
          const q = result.questions[idx];
          const norm = normalizePromptForComparison(q.prompt);
          await tx.insert(schema.dailyQuizQuestions).values({
            id: `qq-${Date.now()}-${idx + 1}-${crypto.randomBytes(3).toString('hex')}`,
            quizId,
            questionOrder: idx + 1,
            category: q.category,
            difficulty: q.difficulty,
            prompt: q.prompt,
            normalizedPrompt: norm,
            options: q.options,
            correctIndex: q.correctIndex,
            explanation: q.explanation,
            imageUrl: q.imageUrl || null,
            validationStatus: q.validationStatus,
            validationNote: q.validationNote,
            factVerified: q.factVerified,
            verificationSource: q.verificationSource,
            createdAt: nowIso,
            updatedAt: nowIso,
          });

          // Immediately add to in-memory historical pool so subsequent quizzes in the same 30-day batch cannot repeat!
          if (q.validationStatus === 'valid') {
            historicalQuestions.push({
              quizId,
              quizTitle: result.title,
              scheduledDate: job.targetDate,
              status: quizStatus,
              questionOrder: idx + 1,
              prompt: q.prompt,
              normalizedPrompt: norm,
            });
          }
        }
      });

      createdQuizIds.push(quizId);
      if (result.allValid) {
        validatedCount += 1;
      } else {
        rejectedCount += 1;
      }
    } catch (err: any) {
      rejectedCount += 1;
      const safeMsg = sanitizeAdminDiagnosticText(
        err?.message || 'Batch item generation failed.'
      );
      errors.push({
        date: job.targetDate || undefined,
        code: String(err?.code || 'BATCH_ITEM_ERROR'),
        message: safeMsg,
      });

      // Stop early on hard auth/billing/cooldown failures instead of hammering 30 times
      const cat = classifyGeminiFailure(err).category;
      if (
        cat === 'AI_NOT_CONFIGURED' ||
        cat === 'API_KEY_INVALID' ||
        cat === 'CREDITS_DEPLETED' ||
        cat === 'QUOTA_EXCEEDED'
      ) {
        break;
      }
    }
  }

  const completedAt = new Date().toISOString();
  const finalStatus =
    validatedCount === totalWorkItems
      ? 'completed'
      : validatedCount > 0
      ? 'partial'
      : 'failed';

  await pgDb
    .update(schema.dailyQuizGenerationLogs)
    .set({
      status: finalStatus,
      generatedCount,
      validatedCount,
      rejectedCount,
      retriedQuestionsCount,
      createdQuizIds,
      errors,
      completedAt,
    })
    .where(eq(schema.dailyQuizGenerationLogs.id, runId));

  await pgDb
    .update(schema.dailyQuizAiSettings)
    .set({
      lastAutoRunAt: completedAt,
      lastScheduledDateAttempted: missingDates[missingDates.length - 1] || null,
      ...(finalStatus === 'failed' && errors[0]
        ? {
            lastErrorAt: completedAt,
            lastErrorMessage: errors[0].message,
          }
        : {}),
      updatedAt: completedAt,
    })
    .where(eq(schema.dailyQuizAiSettings.id, 'default'))
    .catch(() => {});

  emitSocialEvent(
    'quiz:updated',
    { type: 'ai_batch_generated', count: validatedCount },
    { adminOnly: true }
  );

  return {
    runId,
    requestedCount: totalWorkItems,
    generatedCount,
    validatedCount,
    rejectedCount,
    skippedExistingCount: targetDates.length - missingDates.length,
    createdQuizIds,
    errors,
  };
}

export async function regenerateSingleQuizQuestion(params: {
  quizId: string;
  questionOrder: number;
  admin: User;
  generatorFn?: AiQuizGeneratorFn;
  verifierFn?: AiQuizVerifierFn;
}) {
  if (!isCloudSqlConfigured()) {
    throw new Error('Cloud SQL database is required.');
  }

  const quizRows = await pgDb
    .select()
    .from(schema.dailyQuizzes)
    .where(eq(schema.dailyQuizzes.id, params.quizId))
    .limit(1);
  const quiz = quizRows[0];
  if (!quiz) {
    const err = new Error('Quiz not found.');
    (err as any).statusCode = 404;
    throw err;
  }

  if (quiz.status === 'completed') {
    const err = new Error('Completed historical quizzes cannot be modified.');
    (err as any).statusCode = 409;
    throw err;
  }
  if (quiz.status === 'published') {
    const err = new Error(
      'Live published quizzes cannot regenerate questions. Use safe typo correction instead.'
    );
    (err as any).statusCode = 409;
    throw err;
  }

  const questions = await pgDb
    .select()
    .from(schema.dailyQuizQuestions)
    .where(eq(schema.dailyQuizQuestions.quizId, quiz.id))
    .orderBy(asc(schema.dailyQuizQuestions.questionOrder));

  const targetQ = questions.find((q) => q.questionOrder === params.questionOrder);
  if (!targetQ) {
    const err = new Error(`Question ${params.questionOrder} not found on this quiz.`);
    (err as any).statusCode = 404;
    throw err;
  }

  const settings = await getAiQuizSettings();
  const historical = await loadHistoricalQuestions(quiz.id);
  const generatorFn = params.generatorFn || defaultGeminiQuizGenerator;
  const verifierFn = params.verifierFn || defaultGeminiQuestionVerifier;

  const avoidCats = questions
    .filter((q) => q.questionOrder !== params.questionOrder)
    .map((q) => q.category);
  const siblingPrompts = questions
    .filter((q) => q.questionOrder !== params.questionOrder)
    .map((q) => q.prompt);

  const runId = `dqregen-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const startedAt = new Date().toISOString();
  const errors: schema.DailyQuizGenerationErrorItem[] = [];

  await pgDb.insert(schema.dailyQuizGenerationLogs).values({
    id: runId,
    triggerType: 'regenerate_question',
    status: 'running',
    targetDates: quiz.scheduledDate ? [quiz.scheduledDate] : [],
    requestedCount: 1,
    generatedCount: 0,
    validatedCount: 0,
    rejectedCount: 0,
    retriedQuestionsCount: 0,
    createdQuizIds: [quiz.id],
    errors: [],
    modelUsed: AI_QUIZ_MODEL,
    createdBy: params.admin.username,
    startedAt,
    completedAt: null,
  });

  let accepted: GeneratedQuestionDraft | null = null;
  let retries = 0;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) retries += 1;
    const raw = (await generatorFn({
      targetDate: quiz.scheduledDate,
      categories: settings.selectedCategories,
      difficulties: settings.difficultyLevels,
      existingPrompts: [...historical.map((h) => h.prompt), ...questions.map((q) => q.prompt)],
      singleQuestionSlot: {
        questionOrder: params.questionOrder,
        category: targetQ.category || settings.selectedCategories[0] || 'Global Food Culture',
        difficulty: (AI_QUIZ_DIFFICULTIES.includes(targetQ.difficulty as QuizDifficulty)
          ? targetQ.difficulty
          : 'medium') as QuizDifficulty,
        avoidCategories: avoidCats,
      },
    })) as GeneratedQuestionDraft;

    const candidateObj = (raw as any)?.questions?.[0] || raw;
    const candidate: GeneratedQuestionDraft = {
      category: String(candidateObj?.category || targetQ.category).trim(),
      difficulty: AI_QUIZ_DIFFICULTIES.includes(candidateObj?.difficulty)
        ? candidateObj.difficulty
        : (targetQ.difficulty as QuizDifficulty) || 'medium',
      prompt: String(candidateObj?.prompt || '').trim(),
      options: [
        String(candidateObj?.options?.[0] ?? '').trim(),
        String(candidateObj?.options?.[1] ?? '').trim(),
        String(candidateObj?.options?.[2] ?? '').trim(),
        String(candidateObj?.options?.[3] ?? '').trim(),
      ],
      correctIndex: Number.isInteger(Number(candidateObj?.correctIndex))
        ? Number(candidateObj.correctIndex)
        : 0,
      explanation: String(candidateObj?.explanation || '').trim(),
      imageUrl: targetQ.imageUrl || null,
    };

    const structCheck = validateQuestionStructureAndUniqueness({
      question: candidate,
      questionOrder: params.questionOrder,
      historicalQuestions: historical,
      siblingPrompts,
    });
    if (!structCheck.valid) {
      errors.push({
        date: quiz.scheduledDate || undefined,
        questionOrder: params.questionOrder,
        code: structCheck.code || 'INVALID_STRUCTURE',
        message: structCheck.reason || 'Regenerated question failed validation.',
        promptSnippet: candidate.prompt.slice(0, 120),
      });
      continue;
    }

    const verdicts = await verifierFn({ questions: [candidate] });
    const v = verdicts[0];
    if (
      v &&
      v.isFactuallyAccurate &&
      v.hasSingleUnambiguousCorrectAnswer &&
      v.explanationMatchesCorrectIndex &&
      v.verifiedCorrectIndex === candidate.correctIndex
    ) {
      accepted = candidate;
      break;
    }

    errors.push({
      date: quiz.scheduledDate || undefined,
      questionOrder: params.questionOrder,
      code: 'FACT_VERIFICATION_REJECTED',
      message: v?.issueReason || 'Factual check rejected regenerated question.',
      promptSnippet: candidate.prompt.slice(0, 120),
    });
  }

  const nowIso = new Date().toISOString();
  if (!accepted) {
    await pgDb
      .update(schema.dailyQuizGenerationLogs)
      .set({
        status: 'failed',
        rejectedCount: 1,
        retriedQuestionsCount: retries,
        errors,
        completedAt: nowIso,
      })
      .where(eq(schema.dailyQuizGenerationLogs.id, runId));

    const err = new Error(
      errors[errors.length - 1]?.message || 'Could not regenerate a valid question.'
    );
    (err as any).statusCode = 422;
    (err as any).code = 'REGENERATION_VALIDATION_FAILED';
    throw err;
  }

  await pgDb.transaction(async (tx) => {
    await tx
      .update(schema.dailyQuizQuestions)
      .set({
        category: accepted!.category,
        difficulty: accepted!.difficulty,
        prompt: accepted!.prompt,
        normalizedPrompt: normalizePromptForComparison(accepted!.prompt),
        options: accepted!.options,
        correctIndex: accepted!.correctIndex,
        explanation: accepted!.explanation,
        validationStatus: 'valid',
        validationNote: null,
        factVerified: true,
        verificationSource: AI_QUIZ_MODEL,
        updatedAt: nowIso,
      })
      .where(eq(schema.dailyQuizQuestions.id, targetQ.id));

    const updatedSiblings = questions.map((q) =>
      q.id === targetQ.id ? 'valid' : q.validationStatus
    );
    const allQuizValid =
      updatedSiblings.length === 5 && updatedSiblings.every((s) => s === 'valid');

    await tx
      .update(schema.dailyQuizzes)
      .set({
        validationStatus: allQuizValid
          ? quiz.approvedBy
            ? 'approved'
            : 'valid'
          : 'invalid',
        validationErrors: allQuizValid ? [] : quiz.validationErrors,
        updatedBy: params.admin.username,
        updatedAt: nowIso,
      })
      .where(eq(schema.dailyQuizzes.id, quiz.id));
  });

  await pgDb
    .update(schema.dailyQuizGenerationLogs)
    .set({
      status: 'completed',
      generatedCount: 1,
      validatedCount: 1,
      retriedQuestionsCount: retries,
      errors,
      completedAt: nowIso,
    })
    .where(eq(schema.dailyQuizGenerationLogs.id, runId));

  emitSocialEvent('quiz:updated', { type: 'question_regenerated', quizId: quiz.id }, { adminOnly: true });
  return {
    quizId: quiz.id,
    questionOrder: params.questionOrder,
    question: accepted,
    retriedQuestionsCount: retries,
  };
}

export async function reviewAiQuiz(params: {
  quizId: string;
  action: 'approve' | 'reject' | 'pause';
  reason?: string;
  scheduledDate?: string | null;
  admin: User;
}) {
  if (!isCloudSqlConfigured()) {
    throw new Error('Cloud SQL database is required.');
  }
  const rows = await pgDb
    .select()
    .from(schema.dailyQuizzes)
    .where(eq(schema.dailyQuizzes.id, params.quizId))
    .limit(1);
  const quiz = rows[0];
  if (!quiz) {
    const err = new Error('Quiz not found.');
    (err as any).statusCode = 404;
    throw err;
  }
  if (quiz.status === 'completed' || quiz.status === 'published') {
    const err = new Error('Published or completed quizzes cannot be approved/rejected.');
    (err as any).statusCode = 409;
    throw err;
  }

  const nowIso = new Date().toISOString();

  if (params.action === 'reject') {
    await pgDb
      .update(schema.dailyQuizzes)
      .set({
        status: 'draft',
        validationStatus: 'rejected',
        isFallbackReserve: false,
        scheduledDate: null,
        rejectedReason: (params.reason || 'Rejected by admin').trim(),
        updatedBy: params.admin.username,
        updatedAt: nowIso,
      })
      .where(eq(schema.dailyQuizzes.id, quiz.id));

    await db.ensureLoaded();
    db.addAuditLog({
      adminId: params.admin.id,
      adminUsername: params.admin.username,
      action: 'AI_QUIZ_REJECTED',
      targetType: 'quiz',
      targetId: quiz.id,
      details: `Rejected AI quiz "${quiz.title}". Reason: ${params.reason || 'Admin review'}.`,
    });
    await db.flush();
    emitSocialEvent('quiz:updated', { type: 'rejected', quizId: quiz.id }, { adminOnly: true });
    return { quizId: quiz.id, action: 'reject' };
  }

  if (params.action === 'pause') {
    await pgDb
      .update(schema.dailyQuizzes)
      .set({
        status: 'draft',
        updatedBy: params.admin.username,
        updatedAt: nowIso,
      })
      .where(eq(schema.dailyQuizzes.id, quiz.id));
    emitSocialEvent('quiz:updated', { type: 'paused', quizId: quiz.id }, { adminOnly: true });
    return { quizId: quiz.id, action: 'pause' };
  }

  // Approve: ensure all 5 questions are structurally valid
  const qRows = await pgDb
    .select()
    .from(schema.dailyQuizQuestions)
    .where(eq(schema.dailyQuizQuestions.quizId, quiz.id))
    .orderBy(asc(schema.dailyQuizQuestions.questionOrder));
  if (
    qRows.length !== 5 ||
    qRows.some((q) => !q.prompt.trim() || !Array.isArray(q.options) || q.options.length !== 4)
  ) {
    const err = new Error('Cannot approve an incomplete quiz (must have 5 valid questions).');
    (err as any).statusCode = 400;
    throw err;
  }

  const targetDate =
    params.scheduledDate !== undefined
      ? params.scheduledDate && isValidYmd(params.scheduledDate)
        ? params.scheduledDate
        : null
      : quiz.scheduledDate;

  await pgDb.transaction(async (tx) => {
    if (targetDate) {
      const conflict = await tx
        .select({ id: schema.dailyQuizzes.id, title: schema.dailyQuizzes.title })
        .from(schema.dailyQuizzes)
        .where(
          and(
            eq(schema.dailyQuizzes.scheduledDate, targetDate),
            inArray(schema.dailyQuizzes.status, ['scheduled', 'published', 'completed']),
            ne(schema.dailyQuizzes.id, quiz.id)
          )
        )
        .limit(1);
      if (conflict[0]) {
        const err = new Error(
          `Date ${targetDate} is already occupied by "${conflict[0].title}".`
        );
        (err as any).statusCode = 409;
        throw err;
      }
    }

    await tx
      .update(schema.dailyQuizzes)
      .set({
        scheduledDate: targetDate,
        status: targetDate ? 'scheduled' : 'draft',
        isFallbackReserve: targetDate ? false : quiz.isFallbackReserve,
        validationStatus: 'approved',
        validationErrors: [],
        rejectedReason: null,
        approvedBy: params.admin.username,
        approvedAt: nowIso,
        updatedBy: params.admin.username,
        updatedAt: nowIso,
      })
      .where(eq(schema.dailyQuizzes.id, quiz.id));
  });

  await db.ensureLoaded();
  db.addAuditLog({
    adminId: params.admin.id,
    adminUsername: params.admin.username,
    action: 'AI_QUIZ_APPROVED',
    targetType: 'quiz',
    targetId: quiz.id,
    details: `Approved AI quiz "${quiz.title}"${targetDate ? ` for ${targetDate}` : ' (queue/reserve)'}.`,
  });
  await db.flush();

  emitSocialEvent('quiz:updated', { type: 'approved', quizId: quiz.id }, { adminOnly: true });
  return { quizId: quiz.id, action: 'approve', scheduledDate: targetDate };
}

export async function getAiQuizGeneratorOverview() {
  if (!isCloudSqlConfigured()) {
    return {
      settings: await getAiQuizSettings(),
      topics: AI_QUIZ_TOPICS,
      difficulties: AI_QUIZ_DIFFICULTIES,
      clock: getClockInTimeZone('Asia/Tokyo'),
      geminiReady: false,
      stats: {
        upcomingScheduledCount: 0,
        fallbackReserveCount: 0,
        pendingReviewCount: 0,
        validationErrorCount: 0,
        coverageDaysAhead: 0,
      },
      logs: [],
      validationIssues: [],
      upcomingQuizzes: [],
      fallbackReserves: [],
      pendingReview: [],
    };
  }

  const settings = await getAiQuizSettings();
  const clock = getClockInTimeZone(settings.timezone || 'Asia/Tokyo');

  const [allQuizzes, logs] = await Promise.all([
    pgDb
      .select()
      .from(schema.dailyQuizzes)
      .orderBy(asc(schema.dailyQuizzes.scheduledDate), desc(schema.dailyQuizzes.createdAt)),
    pgDb
      .select()
      .from(schema.dailyQuizGenerationLogs)
      .orderBy(desc(schema.dailyQuizGenerationLogs.startedAt))
      .limit(30),
  ]);

  const upcomingRaw = allQuizzes.filter(
    (q) =>
      (q.status === 'scheduled' || q.status === 'published') &&
      q.scheduledDate &&
      q.scheduledDate >= clock.dateStr
  );

  const fallbackRaw = allQuizzes.filter(
    (q) =>
      q.isFallbackReserve &&
      q.status === 'draft' &&
      (q.validationStatus === 'valid' || q.validationStatus === 'approved')
  );

  const pendingReviewRaw = allQuizzes.filter(
    (q) =>
      q.source === 'ai' &&
      q.status === 'draft' &&
      q.validationStatus === 'valid' &&
      !q.approvedAt &&
      !q.isFallbackReserve
  );

  const validationIssuesRaw = allQuizzes.filter(
    (q) =>
      q.validationStatus === 'invalid' ||
      (Array.isArray(q.validationErrors) && q.validationErrors.length > 0)
  );

  const quizIdsToHydrate = Array.from(
    new Set([
      ...upcomingRaw.map((q) => q.id),
      ...fallbackRaw.map((q) => q.id),
      ...pendingReviewRaw.map((q) => q.id),
      ...validationIssuesRaw.map((q) => q.id),
    ])
  );

  const questionsMap = new Map<string, (typeof schema.dailyQuizQuestions.$inferSelect)[]>();
  if (quizIdsToHydrate.length > 0) {
    const qRows = await pgDb
      .select()
      .from(schema.dailyQuizQuestions)
      .where(inArray(schema.dailyQuizQuestions.quizId, quizIdsToHydrate))
      .orderBy(asc(schema.dailyQuizQuestions.questionOrder));
    for (const q of qRows) {
      const arr = questionsMap.get(q.quizId) || [];
      arr.push(q);
      questionsMap.set(q.quizId, arr);
    }
  }

  const hydrate = (list: (typeof schema.dailyQuizzes.$inferSelect)[]) =>
    list.map((q) => ({
      ...q,
      questions: questionsMap.get(q.id) || [],
    }));

  // Consecutive coverage days starting from today
  const coveredSet = new Set(
    allQuizzes
      .filter(
        (q) =>
          q.scheduledDate &&
          ['scheduled', 'published', 'completed'].includes(q.status)
      )
      .map((q) => q.scheduledDate!)
  );
  let coverageDaysAhead = 0;
  for (let i = 0; i < 60; i++) {
    if (coveredSet.has(addDaysYmd(clock.dateStr, i))) {
      coverageDaysAhead += 1;
    } else {
      break;
    }
  }

  return {
    settings,
    topics: AI_QUIZ_TOPICS,
    difficulties: AI_QUIZ_DIFFICULTIES,
    clock,
    geminiReady: isGeminiAvailable(),
    stats: {
      upcomingScheduledCount: upcomingRaw.length,
      fallbackReserveCount: fallbackRaw.length,
      pendingReviewCount: pendingReviewRaw.length,
      validationErrorCount: validationIssuesRaw.length,
      coverageDaysAhead,
    },
    logs,
    validationIssues: hydrate(validationIssuesRaw),
    upcomingQuizzes: hydrate(upcomingRaw),
    fallbackReserves: hydrate(fallbackRaw),
    pendingReview: hydrate(pendingReviewRaw),
  };
}

/**
 * Automated background replenishment called on the periodic scheduler tick.
 * Safely tops up upcoming days (up to settings.aheadDays) + fallback reserves
 * without hammering Gemini if a failure/cooldown occurs.
 */
let autoReplenishInFlight: Promise<any> | null = null;
let lastBackgroundReplenishAttemptMs = 0;

export async function runAiQuizAutoReplenishTick(options?: {
  now?: Date;
  maxGeneratePerTick?: number;
  force?: boolean;
  generatorFn?: AiQuizGeneratorFn;
  verifierFn?: AiQuizVerifierFn;
}): Promise<{ ran: boolean; reason?: string; generatedCount?: number }> {
  if (!isCloudSqlConfigured()) return { ran: false, reason: 'no_db' };
  if (autoReplenishInFlight) {
    await autoReplenishInFlight;
    return { ran: false, reason: 'in_flight' };
  }

  const settings = await getAiQuizSettings();
  if (!settings.enabled) return { ran: false, reason: 'ai_disabled' };

  if (!options?.generatorFn && !isGeminiAvailable()) {
    return { ran: false, reason: 'gemini_unavailable_or_cooldown' };
  }

  const nowMs = (options?.now || new Date()).getTime();
  // Rate-limit automatic background checks to once every 10 minutes unless forced
  if (!options?.force && nowMs - lastBackgroundReplenishAttemptMs < 10 * 60 * 1000) {
    return { ran: false, reason: 'interval_cooldown' };
  }

  // If recent failure happened less than 15 minutes ago, back off unless forced
  if (!options?.force && settings.lastErrorAt) {
    const errMs = Date.parse(settings.lastErrorAt);
    if (Number.isFinite(errMs) && nowMs - errMs < 15 * 60 * 1000) {
      return { ran: false, reason: 'error_backoff' };
    }
  }

  lastBackgroundReplenishAttemptMs = nowMs;

  let resultSummary: { ran: boolean; reason?: string; generatedCount?: number } = {
    ran: true,
    generatedCount: 0,
  };

  autoReplenishInFlight = (async () => {
    const clock = getClockInTimeZone(settings.timezone || 'Asia/Tokyo', options?.now);
    const maxPerTick = Math.max(1, Math.min(31, options?.maxGeneratePerTick ?? 3));

    const existingQuizzes = await pgDb
      .select({
        scheduledDate: schema.dailyQuizzes.scheduledDate,
        status: schema.dailyQuizzes.status,
        isFallbackReserve: schema.dailyQuizzes.isFallbackReserve,
        validationStatus: schema.dailyQuizzes.validationStatus,
      })
      .from(schema.dailyQuizzes);

    const occupiedDates = new Set(
      existingQuizzes
        .filter(
          (q) =>
            q.scheduledDate &&
            ['scheduled', 'published', 'completed'].includes(q.status)
        )
        .map((q) => q.scheduledDate!)
    );

    const missingDates: string[] = [];
    for (let i = 0; i < settings.aheadDays; i++) {
      const d = addDaysYmd(clock.dateStr, i);
      if (!occupiedDates.has(d)) {
        missingDates.push(d);
      }
    }

    const currentReserves = existingQuizzes.filter(
      (q) =>
        q.isFallbackReserve &&
        q.status === 'draft' &&
        (q.validationStatus === 'valid' || q.validationStatus === 'approved')
    ).length;

    const reserveNeeded = Math.max(0, settings.fallbackReserveTarget - currentReserves);

    if (missingDates.length === 0 && reserveNeeded === 0) {
      resultSummary = { ran: false, reason: 'schedule_and_reserve_full' };
      return;
    }

    // Generate up to maxPerTick quizzes per tick to stay responsive
    const datesChunk = missingDates.slice(0, maxPerTick);
    const remainingSlots = Math.max(0, maxPerTick - datesChunk.length);
    const includeReserve = remainingSlots > 0 && reserveNeeded > 0;

    if (datesChunk.length > 0) {
      const batch = await generateAiQuizBatch({
        days: datesChunk.length,
        startDate: datesChunk[0],
        explicitDates: datesChunk,
        includeFallbackReserve: includeReserve,
        triggerType: 'cron',
        createdBy: 'ai-scheduler',
        generatorFn: options?.generatorFn,
        verifierFn: options?.verifierFn,
      });
      resultSummary = {
        ran: true,
        generatedCount: batch.validatedCount,
      };
    } else if (includeReserve) {
      const res = await generateSingleAiQuiz({
        targetDate: null,
        saveAsFallbackReserve: true,
        triggerType: 'cron',
        createdBy: 'ai-scheduler',
        generatorFn: options?.generatorFn,
        verifierFn: options?.verifierFn,
      });
      resultSummary = {
        ran: true,
        generatedCount: res.allValid ? 1 : 0,
      };
    }
  })()
    .catch((err) => {
      console.warn(
        '[AIQuiz AutoReplenish] Background tick warning:',
        sanitizeAdminDiagnosticText(err?.message || 'Unknown error')
      );
    })
    .finally(() => {
      autoReplenishInFlight = null;
    });

  await autoReplenishInFlight;
  return resultSummary;
}

export function _resetAiQuizReplenishForTesting(): void {
  lastBackgroundReplenishAttemptMs = 0;
}
