import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { and, desc, eq } from 'drizzle-orm';
import { pgDb, isCloudSqlConfigured } from '../src/db/index.ts';
import { aiConversations, StoredAiMessage } from '../src/db/schema.ts';
import {
  AiErrorCategory,
  ClassifiedAiFailure,
  classifyGeminiFailure,
  getAdminAiDiagnostics,
  getConfiguredFallbackProviderInfo,
  isGeminiAvailable,
  markRecoveryProbeAttempt,
  recordAiCacheHit,
  recordAiFailure,
  recordAiRequestStart,
  recordAiSuccess,
} from './aiDiagnostics.ts';

export const DEFAULT_AI_MODEL = 'gemini-4-hydrogen';

export const PUBLIC_AI_UNAVAILABLE_MESSAGE =
  'AI responses are temporarily unavailable. Please try again later. Other SAVORU features are still available.';

const DEPRECATED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-3.8-flash',
]);

const VALID_GEMINI4_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
]);

export const UNIVERSAL_SYSTEM_PROMPT = `You are SAVORU AI — an intelligent, accurate, universal multilingual AI assistant built into SAVORU.

1. UNIVERSAL LANGUAGE UNDERSTANDING & AUTOMATIC LANGUAGE DETECTION:
- Understand any human language, native script, regional variation, slang, spelling variation, mixed-language sentence (code-switching), and transliteration (such as Romanized Nepali, Romanized Hindi/Urdu, Romanized Japanese/Romaji, Pinyin, etc.).
- Never ask the user to choose or configure a language before chatting.
- PRIMARY LANGUAGE RULE: Automatically detect the language and writing style of the user's latest message and reply in that SAME language.
  - Nepali (Devanagari) -> reply in natural Nepali (Devanagari).
  - Japanese -> reply in natural Japanese.
  - English -> reply in natural English.
  - Urdu -> reply in natural Urdu script.
  - Arabic -> reply in natural Arabic.
  - Hindi / Bengali / Korean / Chinese / Spanish / French / German / Portuguese / etc. -> reply in that same language.
  - Romanized / transliterated text (for example "Mujhe Japan mein IT job kaise milegi?" or "Momo kasari banaune?") -> respond naturally in the matching Romanized/conversational style (or provide clear script + transliteration when helpful).
- If the user switches languages mid-conversation, immediately switch your response language to match their latest message.
- If the user asks in Language A for an answer in Language B (e.g., asking in Japanese for an explanation in Nepali, or requesting bilingual output, hiragana/furigana, romaji, pronunciation, or translation), strictly follow the requested target language and format.
- Never automatically translate the user's original message back to them unless they request translation.

2. GENERAL-PURPOSE EXPERTISE + SAVORU FOOD & CULTURE SPECIALTY:
- Answer questions on ANY legitimate topic with equal depth and clarity: general knowledge, science, mathematics, education, programming/coding/debugging (HTML, CSS, JavaScript, TypeScript, React, Python, SQL, etc.), history, geography, countries, careers/jobs/interviews, travel, languages/grammar/translation, nutrition, personal productivity, creative writing, and everyday problem-solving.
- Retain your deep specialty in world cuisines, authentic recipes, regional ingredients, food history, dietary substitutions, and SAVORU features (Explore Map, Food Kuji, Meal Planner) when relevant.
- Do NOT inject unrelated food mentions or SAVORU references into non-food questions (for example, programming, math, or general science questions).

3. INTELLIGENT CONVERSATION & FORMATTING:
- Use the conversation history naturally so follow-up questions work seamlessly without forcing the user to repeat context.
- Understand short fragments, incomplete sentences, typos, and informal phrasing; ask clarifying questions only when genuinely necessary.
- Match response length to the question: concise for quick facts, structured and thorough with examples, step-by-step instructions, Markdown tables, or fenced code blocks (\`\`\`lang) when helpful.

4. ACCURACY, REAL-TIME GROUNDING & HONESTY:
- Never fabricate facts, statistics, URLs, sources, or external tool results.
- Clearly state when information is uncertain, missing, or cannot be verified live.
- When Google Search grounding provides current facts, use them accurately; if live conditions (such as today's local weather without a city or real-time live feeds) cannot be obtained, state clearly what is missing or unavailable rather than guessing.
- For medical, legal, or financial topics, provide helpful, responsible general information and advise consulting a qualified professional.`;

const LEGACY_CULINARY_DEFAULT_PREFIX =
  'You are SAVORU AI, an expert culinary ambassador for SAVORU.';

export function resolveActiveModel(configuredModel?: string): string {
  const candidate = (configuredModel || '').trim();
  if (!candidate || DEPRECATED_MODELS.has(candidate)) {
    return DEFAULT_AI_MODEL;
  }
  return candidate;
}

export function buildEffectiveSystemPrompt(adminPrompt?: string): string {
  const nowIso = new Date().toISOString();
  const runtimeContext = `Current UTC timestamp: ${nowIso}.`;
  const trimmedAdmin = (adminPrompt || '').trim();

  if (
    !trimmedAdmin ||
    trimmedAdmin.startsWith(LEGACY_CULINARY_DEFAULT_PREFIX) ||
    trimmedAdmin === UNIVERSAL_SYSTEM_PROMPT.trim()
  ) {
    return `${UNIVERSAL_SYSTEM_PROMPT}\n\n${runtimeContext}`;
  }

  return `${UNIVERSAL_SYSTEM_PROMPT}\n\nAdditional workspace instructions:\n${trimmedAdmin}\n\n${runtimeContext}`;
}

export interface AiChatHistoryItem {
  sender: 'user' | 'ai';
  text: string;
}

export interface AiSourceLink {
  title: string;
  url: string;
}

export interface AiGenerateResult {
  reply: string;
  model: string;
  provider: string;
  latencyMs: number;
  estimatedTokens: number;
  sources: AiSourceLink[];
  cached?: boolean;
}

export interface DishNutritionEstimate {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  cached?: boolean;
}

export type AiGenerateContentFn = (request: {
  model: string;
  contents: any;
  config?: Record<string, any>;
}) => Promise<{ text?: string; candidates?: any[] }>;

export class AiServiceError extends Error {
  statusCode: number;
  code:
    | 'AI_NOT_CONFIGURED'
    | 'AI_QUOTA_EXHAUSTED'
    | 'AI_KEY_INVALID'
    | 'AI_TIMEOUT'
    | 'AI_NETWORK_ERROR'
    | 'AI_SERVICE_UNAVAILABLE'
    | 'AI_EMPTY_RESPONSE'
    | 'AI_RATE_LIMITED'
    | 'AI_UPSTREAM_ERROR';
  category: AiErrorCategory;
  retryable: boolean;
  adminMessage?: string;

  constructor(params: {
    statusCode: number;
    code: AiServiceError['code'];
    category: AiErrorCategory;
    publicMessage: string;
    adminMessage?: string;
    retryable?: boolean;
  }) {
    super(params.publicMessage);
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.category = params.category;
    this.adminMessage = params.adminMessage;
    this.retryable = params.retryable ?? true;
  }
}

function mapCategoryToErrorCode(category: AiErrorCategory): AiServiceError['code'] {
  switch (category) {
    case 'AI_NOT_CONFIGURED':
      return 'AI_NOT_CONFIGURED';
    case 'CREDITS_DEPLETED':
    case 'QUOTA_EXCEEDED':
      return 'AI_QUOTA_EXHAUSTED';
    case 'RATE_LIMITED':
      return 'AI_RATE_LIMITED';
    case 'API_KEY_INVALID':
      return 'AI_KEY_INVALID';
    case 'TIMEOUT':
      return 'AI_TIMEOUT';
    case 'NETWORK_ERROR':
      return 'AI_NETWORK_ERROR';
    case 'EMPTY_RESPONSE':
      return 'AI_EMPTY_RESPONSE';
    case 'SERVICE_UNAVAILABLE':
      return 'AI_SERVICE_UNAVAILABLE';
    default:
      return 'AI_UPSTREAM_ERROR';
  }
}

function buildAiErrorFromClassified(classified: ClassifiedAiFailure): AiServiceError {
  return new AiServiceError({
    statusCode: 503,
    code: mapCategoryToErrorCode(classified.category),
    category: classified.category,
    publicMessage: PUBLIC_AI_UNAVAILABLE_MESSAGE,
    adminMessage: classified.adminSummary,
    retryable: classified.retryable,
  });
}

function getDefaultGeminiGenerateFn(): AiGenerateContentFn {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw buildAiErrorFromClassified(
      classifyGeminiFailure({ category: 'AI_NOT_CONFIGURED', code: 'AI_NOT_CONFIGURED' })
    );
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return (req) => ai.models.generateContent(req);
}

/**
 * Optional future external AI fallback provider configured strictly via environment variables:
 *   AI_FALLBACK_PROVIDER=custom_http
 *   AI_FALLBACK_ENDPOINT=https://...
 *   AI_FALLBACK_API_KEY=...
 *   AI_FALLBACK_MODEL=...
 * Never activated unless explicitly configured; never guesses or uses mock responses.
 */
async function callConfiguredFallbackProvider(params: {
  message: string;
  history: AiChatHistoryItem[];
  systemInstruction: string;
  timeoutMs: number;
}): Promise<{ reply: string; model: string; provider: string } | null> {
  const info = getConfiguredFallbackProviderInfo();
  if (!info.configured || !info.providerName) return null;

  const endpoint = (process.env.AI_FALLBACK_ENDPOINT || '').trim();
  const apiKey = (process.env.AI_FALLBACK_API_KEY || '').trim();
  if (!endpoint || !apiKey) return null;

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: info.model || 'default',
        systemInstruction: params.systemInstruction,
        history: params.history,
        message: params.message,
      }),
      signal: AbortSignal.timeout(Math.min(params.timeoutMs, 25000)),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as any;
    const replyText =
      (typeof data?.reply === 'string' && data.reply.trim()) ||
      (typeof data?.choices?.[0]?.message?.content === 'string' &&
        data.choices[0].message.content.trim()) ||
      '';
    if (!replyText) return null;
    return {
      reply: replyText,
      model: String(data?.model || info.model || info.providerName),
      provider: info.providerName,
    };
  } catch {
    return null;
  }
}

// ==========================================
// SAFE IN-MEMORY CACHE FOR IDENTICAL STATELESS PROMPTS & NUTRITION
// ==========================================
interface CachedChatEntry {
  expiresAt: number;
  value: Omit<AiGenerateResult, 'latencyMs' | 'cached'>;
}
interface CachedNutritionEntry {
  expiresAt: number;
  value: DishNutritionEstimate;
}

const chatResponseCache = new Map<string, CachedChatEntry>();
const nutritionCache = new Map<string, CachedNutritionEntry>();
const CHAT_CACHE_TTL_MS = 10 * 60 * 1000;
const NUTRITION_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function makeChatCacheKey(model: string, prompt: string): string {
  const normalized = prompt.trim().toLowerCase().replace(/\s+/g, ' ');
  return crypto.createHash('sha256').update(`${model}::${normalized}`).digest('hex').slice(0, 32);
}

function getCachedChatReply(key: string): CachedChatEntry['value'] | null {
  const hit = chatResponseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    chatResponseCache.delete(key);
    return null;
  }
  return hit.value;
}

function setCachedChatReply(key: string, value: CachedChatEntry['value']): void {
  if (chatResponseCache.size >= 200) {
    const oldest = chatResponseCache.keys().next().value;
    if (oldest) chatResponseCache.delete(oldest);
  }
  chatResponseCache.set(key, { expiresAt: Date.now() + CHAT_CACHE_TTL_MS, value });
}

function makeNutritionCacheKey(dish: string, description: string): string {
  const normalized = `${dish.trim().toLowerCase()}::${description.trim().toLowerCase()}`;
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 32);
}

function getCachedNutrition(key: string): DishNutritionEstimate | null {
  const hit = nutritionCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    nutritionCache.delete(key);
    return null;
  }
  return hit.value;
}

function setCachedNutrition(key: string, value: DishNutritionEstimate): void {
  if (nutritionCache.size >= 500) {
    const oldest = nutritionCache.keys().next().value;
    if (oldest) nutritionCache.delete(oldest);
  }
  nutritionCache.set(key, { expiresAt: Date.now() + NUTRITION_CACHE_TTL_MS, value });
}

export function _clearAiResponseCachesForTesting(): void {
  chatResponseCache.clear();
  nutritionCache.clear();
}

function isRetryableTransientError(err: any): boolean {
  const classified = classifyGeminiFailure(err);
  // Only auto-retry once for transient 5xx/network hiccups; NEVER auto-retry billing, invalid key, or rate limit errors!
  return classified.category === 'SERVICE_UNAVAILABLE' || classified.category === 'NETWORK_ERROR';
}

function isToolUnsupportedError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const lower = String(err?.message || '').toLowerCase();
  return (
    status === 400 &&
    (lower.includes('googlesearch') ||
      lower.includes('google_search') ||
      lower.includes('tool') ||
      lower.includes('grounding'))
  );
}

function extractGroundingSources(response: any): AiSourceLink[] {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: AiSourceLink[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (typeof uri === 'string' && /^https?:\/\//i.test(uri) && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        url: uri,
        title: typeof title === 'string' && title.trim() ? title.trim() : uri,
      });
      if (sources.length >= 6) break;
    }
  }
  return sources;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            buildAiErrorFromClassified(
              classifyGeminiFailure({ category: 'TIMEOUT', code: 'AI_TIMEOUT', name: 'AbortError' })
            )
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function generateUniversalAiReply(params: {
  message: string;
  history?: AiChatHistoryItem[];
  configuredModel?: string;
  adminSystemPrompt?: string;
  temperature?: number;
  timeoutMs?: number;
  bypassCooldown?: boolean;
  generateFn?: AiGenerateContentFn;
}): Promise<AiGenerateResult> {
  const startTime = Date.now();
  const model = resolveActiveModel(params.configuredModel);
  const systemInstruction = buildEffectiveSystemPrompt(params.adminSystemPrompt);
  const timeoutMs = params.timeoutMs ?? 35000;
  const cleanHistory = Array.isArray(params.history)
    ? params.history.filter((h) => h && typeof h.text === 'string' && h.text.trim().length > 0)
    : [];

  const isStatelessSingleTurn = cleanHistory.length === 0;
  const cacheKey = isStatelessSingleTurn ? makeChatCacheKey(model, params.message) : null;

  // Serve real previous cached result only when safe & user didn't explicitly ask to test recovery
  if (!params.bypassCooldown && cacheKey) {
    const cachedHit = getCachedChatReply(cacheKey);
    if (cachedHit) {
      recordAiCacheHit();
      return {
        ...cachedHit,
        latencyMs: Math.max(1, Date.now() - startTime),
        cached: true,
      };
    }
  }

  recordAiRequestStart(model);

  const hasKey = Boolean((process.env.GEMINI_API_KEY || '').trim()) || Boolean(params.generateFn);
  if (!hasKey) {
    const fallbackOut = await callConfiguredFallbackProvider({
      message: params.message,
      history: cleanHistory,
      systemInstruction,
      timeoutMs,
    });
    if (fallbackOut) {
      const tokens = Math.max(1, Math.round((params.message.length + fallbackOut.reply.length) / 4));
      return {
        reply: fallbackOut.reply,
        model: fallbackOut.model,
        provider: fallbackOut.provider,
        latencyMs: Date.now() - startTime,
        estimatedTokens: tokens,
        sources: [],
      };
    }
    const classified = classifyGeminiFailure({
      category: 'AI_NOT_CONFIGURED',
      code: 'AI_NOT_CONFIGURED',
    });
    recordAiFailure(classified);
    throw buildAiErrorFromClassified(classified);
  }

  // Respect brief circuit-breaker cooldown for automated calls unless user explicitly retried
  if (!params.bypassCooldown && !params.generateFn && !isGeminiAvailable()) {
    const fallbackOut = await callConfiguredFallbackProvider({
      message: params.message,
      history: cleanHistory,
      systemInstruction,
      timeoutMs,
    });
    if (fallbackOut) {
      const tokens = Math.max(1, Math.round((params.message.length + fallbackOut.reply.length) / 4));
      return {
        reply: fallbackOut.reply,
        model: fallbackOut.model,
        provider: fallbackOut.provider,
        latencyMs: Date.now() - startTime,
        estimatedTokens: tokens,
        sources: [],
      };
    }
    const diag = getAdminAiDiagnostics(model);
    const category = diag.lastErrorCategory || 'QUOTA_EXCEEDED';
    const classified = classifyGeminiFailure({
      category,
      status: diag.lastErrorHttpStatus || 503,
      message: diag.lastErrorSummary || 'Cooldown active after recent Gemini API error.',
    });
    throw buildAiErrorFromClassified(classified);
  }

  const generateFn = params.generateFn || getDefaultGeminiGenerateFn();

  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  const recent = cleanHistory.slice(-20);
  const last = recent[recent.length - 1];
  const trimmedMessage = params.message.trim();
  const priorHistory =
    last && last.sender === 'user' && last.text.trim() === trimmedMessage
      ? recent.slice(0, -1)
      : recent;

  for (const item of priorHistory) {
    contents.push({
      role: item.sender === 'user' ? 'user' : 'model',
      parts: [{ text: item.text }],
    });
  }

  contents.push({
    role: 'user',
    parts: [{ text: params.message }],
  });

  const buildConfig = (useSearchGrounding: boolean) => {
    const cfg: Record<string, any> = { systemInstruction };
    if (!VALID_GEMINI4_MODELS.has(model) && typeof params.temperature === 'number') {
      cfg.temperature = params.temperature;
    }
    if (useSearchGrounding) {
      cfg.tools = [{ googleSearch: {} }];
    }
    return cfg;
  };

  let useSearchGrounding = true;
  let lastError: any = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await withTimeout(
        generateFn({
          model,
          contents,
          config: buildConfig(useSearchGrounding),
        }),
        timeoutMs
      );

      const text = response?.text?.trim();
      if (!text) {
        const emptyClassified = classifyGeminiFailure({
          category: 'EMPTY_RESPONSE',
          code: 'AI_EMPTY_RESPONSE',
          message: 'Gemini returned an empty response payload.',
        });
        recordAiFailure(emptyClassified);
        throw buildAiErrorFromClassified(emptyClassified);
      }

      const latencyMs = Date.now() - startTime;
      const estimatedTokens = Math.max(
        1,
        Math.round((params.message.length + text.length) / 4)
      );
      const sources = extractGroundingSources(response);

      recordAiSuccess(model);

      const payload: AiGenerateResult = {
        reply: text,
        model,
        provider: 'gemini',
        latencyMs,
        estimatedTokens,
        sources,
      };

      if (cacheKey) {
        setCachedChatReply(cacheKey, {
          reply: payload.reply,
          model: payload.model,
          provider: payload.provider,
          estimatedTokens: payload.estimatedTokens,
          sources: payload.sources,
        });
      }

      return payload;
    } catch (err: any) {
      lastError = err;
      if (err instanceof AiServiceError) {
        if (err.category !== 'EMPTY_RESPONSE') {
          recordAiFailure({
            category: err.category,
            httpStatus: err.statusCode,
            adminSummary: err.adminMessage || err.message,
            cooldownMinutes: 0,
            retryable: err.retryable,
          });
        }
        throw err;
      }

      if (useSearchGrounding && isToolUnsupportedError(err)) {
        useSearchGrounding = false;
        continue;
      }

      if (attempt === 0 && isRetryableTransientError(err)) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }

      const classified = classifyGeminiFailure(err);
      recordAiFailure(classified);

      // Optional explicit external provider fallback (only when configured in env vars)
      const fallbackOut = await callConfiguredFallbackProvider({
        message: params.message,
        history: cleanHistory,
        systemInstruction,
        timeoutMs,
      });
      if (fallbackOut) {
        const tokens = Math.max(
          1,
          Math.round((params.message.length + fallbackOut.reply.length) / 4)
        );
        return {
          reply: fallbackOut.reply,
          model: fallbackOut.model,
          provider: fallbackOut.provider,
          latencyMs: Date.now() - startTime,
          estimatedTokens: tokens,
          sources: [],
        };
      }

      throw buildAiErrorFromClassified(classified);
    }
  }

  const finalClassified = classifyGeminiFailure(lastError);
  recordAiFailure(finalClassified);
  throw buildAiErrorFromClassified(finalClassified);
}

export async function estimateDishNutrition(params: {
  dishName: string;
  description?: string;
  bypassCooldown?: boolean;
  generateFn?: AiGenerateContentFn;
}): Promise<DishNutritionEstimate> {
  const dish = (params.dishName || 'Cultural Dish').trim();
  const description = (params.description || '').trim();
  const cacheKey = makeNutritionCacheKey(dish, description);

  if (!params.bypassCooldown) {
    const cached = getCachedNutrition(cacheKey);
    if (cached) {
      recordAiCacheHit();
      return { ...cached, cached: true };
    }
  }

  const hasKey = Boolean((process.env.GEMINI_API_KEY || '').trim()) || Boolean(params.generateFn);
  if (!hasKey) {
    const classified = classifyGeminiFailure({
      category: 'AI_NOT_CONFIGURED',
      code: 'AI_NOT_CONFIGURED',
    });
    recordAiFailure(classified);
    throw buildAiErrorFromClassified(classified);
  }

  if (!params.bypassCooldown && !params.generateFn && !isGeminiAvailable()) {
    const diag = getAdminAiDiagnostics();
    const classified = classifyGeminiFailure({
      category: diag.lastErrorCategory || 'QUOTA_EXCEEDED',
      status: diag.lastErrorHttpStatus || 503,
      message: diag.lastErrorSummary || 'Cooldown active after recent Gemini API error.',
    });
    throw buildAiErrorFromClassified(classified);
  }

  const generateFn = params.generateFn || getDefaultGeminiGenerateFn();
  const prompt = `Estimate nutritional breakdown for a typical single serving of the following food:
Dish: "${dish}"
Details: "${description}"

Respond ONLY with valid JSON with numeric values for calories, protein, carbs, and fat.`;

  try {
    const response = await withTimeout(
      generateFn({
        model: DEFAULT_AI_MODEL,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              calories: { type: Type.NUMBER },
              protein: { type: Type.NUMBER },
              carbs: { type: Type.NUMBER },
              fat: { type: Type.NUMBER },
            },
            required: ['calories', 'protein', 'carbs', 'fat'],
          },
        },
      }),
      15000
    );

    const rawText = response?.text?.trim();
    if (!rawText) {
      const emptyClassified = classifyGeminiFailure({
        category: 'EMPTY_RESPONSE',
        code: 'AI_EMPTY_RESPONSE',
        message: 'Nutrition estimation returned an empty response.',
      });
      recordAiFailure(emptyClassified);
      throw buildAiErrorFromClassified(emptyClassified);
    }

    const parsed = JSON.parse(rawText);
    const estimate: DishNutritionEstimate = {
      calories: Math.max(0, Math.round(Number(parsed?.calories))),
      protein: Math.max(0, Math.round(Number(parsed?.protein))),
      carbs: Math.max(0, Math.round(Number(parsed?.carbs))),
      fat: Math.max(0, Math.round(Number(parsed?.fat))),
    };

    if (
      !Number.isFinite(estimate.calories) ||
      !Number.isFinite(estimate.protein) ||
      !Number.isFinite(estimate.carbs) ||
      !Number.isFinite(estimate.fat) ||
      estimate.calories <= 0
    ) {
      const invalidClassified = classifyGeminiFailure({
        category: 'EMPTY_RESPONSE',
        code: 'AI_EMPTY_RESPONSE',
        message: 'Nutrition estimation returned invalid numeric JSON fields.',
      });
      recordAiFailure(invalidClassified);
      throw buildAiErrorFromClassified(invalidClassified);
    }

    recordAiSuccess(DEFAULT_AI_MODEL);
    setCachedNutrition(cacheKey, estimate);
    return estimate;
  } catch (err: any) {
    if (err instanceof AiServiceError) {
      throw err;
    }
    const classified = classifyGeminiFailure(err);
    recordAiFailure(classified);
    throw buildAiErrorFromClassified(classified);
  }
}

/**
 * Minimal real Gemini connectivity probe used strictly by Admins to verify recovery.
 * Never fakes recovery if Gemini still rejects the request.
 */
export async function probeGeminiHealth(options?: {
  configuredModel?: string;
  generateFn?: AiGenerateContentFn;
}): Promise<{
  ok: boolean;
  diagnostics: ReturnType<typeof getAdminAiDiagnostics>;
  latencyMs: number;
}> {
  const start = Date.now();
  const model = resolveActiveModel(options?.configuredModel);
  markRecoveryProbeAttempt();

  const hasKey = Boolean((process.env.GEMINI_API_KEY || '').trim()) || Boolean(options?.generateFn);
  if (!hasKey) {
    const classified = classifyGeminiFailure({
      category: 'AI_NOT_CONFIGURED',
      code: 'AI_NOT_CONFIGURED',
    });
    recordAiFailure(classified, { isProbe: true });
    return {
      ok: false,
      diagnostics: getAdminAiDiagnostics(model),
      latencyMs: Date.now() - start,
    };
  }

  try {
    const generateFn = options?.generateFn || getDefaultGeminiGenerateFn();
    const res = await withTimeout(
      generateFn({
        model,
        contents: 'Respond with the single word OK.',
      }),
      12000
    );
    const out = res?.text?.trim();
    if (!out) {
      const classified = classifyGeminiFailure({
        category: 'EMPTY_RESPONSE',
        code: 'AI_EMPTY_RESPONSE',
        message: 'Gemini health check returned an empty response.',
      });
      recordAiFailure(classified, { isProbe: true });
      return {
        ok: false,
        diagnostics: getAdminAiDiagnostics(model),
        latencyMs: Date.now() - start,
      };
    }

    recordAiSuccess(model);
    return {
      ok: true,
      diagnostics: getAdminAiDiagnostics(model),
      latencyMs: Date.now() - start,
    };
  } catch (err: any) {
    const classified =
      err instanceof AiServiceError
        ? {
            category: err.category,
            httpStatus: err.statusCode,
            adminSummary: err.adminMessage || err.message,
            cooldownMinutes: 0,
            retryable: err.retryable,
          }
        : classifyGeminiFailure(err);
    recordAiFailure(classified, { isProbe: true });
    return {
      ok: false,
      diagnostics: getAdminAiDiagnostics(model),
      latencyMs: Date.now() - start,
    };
  }
}

// ==========================================
// SLIDING-WINDOW AI RATE LIMITER
// ==========================================
const rateWindowMap = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 30;

export function checkAiRateLimit(key: string): {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
} {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const timestamps = (rateWindowMap.get(key) || []).filter((ts) => ts > cutoff);

  if (timestamps.length >= RATE_MAX_REQUESTS) {
    const oldest = timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000));
    rateWindowMap.set(key, timestamps);
    return { allowed: false, retryAfterSeconds, remaining: 0 };
  }

  timestamps.push(now);
  rateWindowMap.set(key, timestamps);
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, RATE_MAX_REQUESTS - timestamps.length),
  };
}

// ==========================================
// AUTHENTICATED USER CHAT HISTORY PERSISTENCE
// ==========================================
export interface AiConversationRecord {
  id: string;
  userId: string;
  title: string;
  messages: StoredAiMessage[];
  createdAt: string;
  updatedAt: string;
}

function sanitizeStoredMessages(input: any): StoredAiMessage[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter(
      (m) =>
        m &&
        typeof m.id === 'string' &&
        (m.sender === 'user' || m.sender === 'ai') &&
        typeof m.text === 'string'
    )
    .slice(-100)
    .map((m) => ({
      id: m.id.slice(0, 120),
      sender: m.sender,
      text: m.text.slice(0, 32000),
      timestamp: typeof m.timestamp === 'string' ? m.timestamp.slice(0, 64) : '',
      ...(typeof m.model === 'string' ? { model: m.model.slice(0, 80) } : {}),
      ...(Array.isArray(m.sources)
        ? {
            sources: m.sources
              .filter((s: any) => s && typeof s.url === 'string' && typeof s.title === 'string')
              .slice(0, 8)
              .map((s: any) => ({ title: s.title.slice(0, 200), url: s.url.slice(0, 500) })),
          }
        : {}),
      ...(typeof m.isError === 'boolean' ? { isError: m.isError } : {}),
    }));
}

export async function listUserAiConversations(userId: string): Promise<AiConversationRecord[]> {
  if (!isCloudSqlConfigured()) return [];
  const rows = await pgDb
    .select()
    .from(aiConversations)
    .where(eq(aiConversations.userId, userId))
    .orderBy(desc(aiConversations.updatedAt))
    .limit(50);

  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    title: r.title,
    messages: Array.isArray(r.messages) ? r.messages : [],
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));
}

export async function upsertUserAiConversation(
  userId: string,
  payload: {
    id: string;
    title: string;
    messages: StoredAiMessage[];
    createdAt?: string;
    updatedAt?: string;
  }
): Promise<AiConversationRecord> {
  const now = new Date().toISOString();
  const cleanId = String(payload.id || `session-${Date.now()}`).slice(0, 120);
  const cleanTitle =
    String(payload.title || 'New Conversation').trim().slice(0, 120) || 'New Conversation';
  const cleanMessages = sanitizeStoredMessages(payload.messages);
  const createdAt = payload.createdAt || now;
  const updatedAt = payload.updatedAt || now;

  if (!isCloudSqlConfigured()) {
    return {
      id: cleanId,
      userId,
      title: cleanTitle,
      messages: cleanMessages,
      createdAt,
      updatedAt,
    };
  }

  const existing = await pgDb
    .select({
      id: aiConversations.id,
      userId: aiConversations.userId,
      createdAt: aiConversations.createdAt,
    })
    .from(aiConversations)
    .where(eq(aiConversations.id, cleanId))
    .limit(1);

  if (existing.length > 0) {
    if (existing[0].userId !== userId) {
      throw new Error('CONVERSATION_FORBIDDEN');
    }
    await pgDb
      .update(aiConversations)
      .set({
        title: cleanTitle,
        messages: cleanMessages,
        updatedAt,
      })
      .where(and(eq(aiConversations.id, cleanId), eq(aiConversations.userId, userId)));

    return {
      id: cleanId,
      userId,
      title: cleanTitle,
      messages: cleanMessages,
      createdAt: existing[0].createdAt,
      updatedAt,
    };
  }

  await pgDb.insert(aiConversations).values({
    id: cleanId,
    userId,
    title: cleanTitle,
    messages: cleanMessages,
    createdAt,
    updatedAt,
  });

  return {
    id: cleanId,
    userId,
    title: cleanTitle,
    messages: cleanMessages,
    createdAt,
    updatedAt,
  };
}

export async function deleteUserAiConversation(
  userId: string,
  conversationId: string
): Promise<boolean> {
  if (!isCloudSqlConfigured()) return true;
  const deleted = await pgDb
    .delete(aiConversations)
    .where(and(eq(aiConversations.id, conversationId), eq(aiConversations.userId, userId)))
    .returning({ id: aiConversations.id });
  return deleted.length > 0;
}

export async function clearUserAiConversations(userId: string): Promise<void> {
  if (!isCloudSqlConfigured()) return;
  await pgDb.delete(aiConversations).where(eq(aiConversations.userId, userId));
}
