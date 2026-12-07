import { GoogleGenAI } from '@google/genai';
import { and, desc, eq } from 'drizzle-orm';
import { pgDb, isCloudSqlConfigured } from '../src/db/index.ts';
import { aiConversations, StoredAiMessage } from '../src/db/schema.ts';
import {
  isGeminiAvailable,
  isGeminiQuotaError,
  markGeminiCooldown,
} from './discoveryService.ts';

export const DEFAULT_AI_MODEL = 'gemini-4-hydrogen';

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

  // Replace the old narrow culinary-only default prompt with the universal prompt;
  // if an admin added custom directives beyond the legacy default, append them cleanly.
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
  latencyMs: number;
  estimatedTokens: number;
  sources: AiSourceLink[];
}

export class AiServiceError extends Error {
  statusCode: number;
  code:
    | 'AI_NOT_CONFIGURED'
    | 'AI_QUOTA_EXHAUSTED'
    | 'AI_KEY_INVALID'
    | 'AI_TIMEOUT'
    | 'AI_UPSTREAM_ERROR';
  rawMessage?: string;

  constructor(
    statusCode: number,
    code:
      | 'AI_NOT_CONFIGURED'
      | 'AI_QUOTA_EXHAUSTED'
      | 'AI_KEY_INVALID'
      | 'AI_TIMEOUT'
      | 'AI_UPSTREAM_ERROR',
    message: string,
    rawMessage?: string
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.rawMessage = rawMessage;
  }
}

function getAiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new AiServiceError(
      503,
      'AI_NOT_CONFIGURED',
      'SAVORU AI is not configured yet. Please configure GEMINI_API_KEY in Settings > Secrets.'
    );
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

function classifyGeminiError(err: any): AiServiceError {
  if (err instanceof AiServiceError) return err;

  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || '');
  const lower = msg.toLowerCase();

  if (
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    err?.name === 'AbortError'
  ) {
    return new AiServiceError(
      504,
      'AI_TIMEOUT',
      'SAVORU AI took too long to respond. Please try again.',
      msg
    );
  }

  if (
    isGeminiQuotaError(err) ||
    status === 402 ||
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('prepayment credits') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    markGeminiCooldown(15);
    return new AiServiceError(
      status === 402 ? 402 : 429,
      'AI_QUOTA_EXHAUSTED',
      'Live Gemini AI credits are currently depleted. Please check your AI Studio billing or try again later.',
      msg
    );
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('api key not valid')
  ) {
    return new AiServiceError(
      502,
      'AI_KEY_INVALID',
      'The configured Gemini API key was rejected or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.',
      msg
    );
  }

  return new AiServiceError(
    502,
    'AI_UPSTREAM_ERROR',
    'SAVORU AI encountered a temporary upstream error. Please try again shortly.',
    msg
  );
}

function isRetryableTransientError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const lower = String(err?.message || '').toLowerCase();
  if (status === 402 || status === 401 || status === 403 || status === 400) return false;
  return (
    status >= 500 ||
    status === 503 ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
  );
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
            new AiServiceError(
              504,
              'AI_TIMEOUT',
              'SAVORU AI took too long to respond. Please try again.'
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
}): Promise<AiGenerateResult> {
  const startTime = Date.now();
  const hasKey = Boolean((process.env.GEMINI_API_KEY || '').trim());
  if (!hasKey) {
    throw new AiServiceError(
      503,
      'AI_NOT_CONFIGURED',
      'SAVORU AI is not configured yet. Please configure GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  if (!params.bypassCooldown && !isGeminiAvailable()) {
    throw new AiServiceError(
      402,
      'AI_QUOTA_EXHAUSTED',
      'Live Gemini AI credits are currently depleted. Please check your AI Studio billing or try again later.'
    );
  }

  const ai = getAiClient();
  const model = resolveActiveModel(params.configuredModel);
  const systemInstruction = buildEffectiveSystemPrompt(params.adminSystemPrompt);
  const timeoutMs = params.timeoutMs ?? 35000;

  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  if (Array.isArray(params.history)) {
    const recent = params.history
      .filter((h) => h && typeof h.text === 'string' && h.text.trim().length > 0)
      .slice(-20);
    // Avoid duplicating the current prompt if the client already appended it to history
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
  }

  contents.push({
    role: 'user',
    parts: [{ text: params.message }],
  });

  const buildConfig = (useSearchGrounding: boolean) => {
    const cfg: Record<string, any> = {
      systemInstruction,
    };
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
        ai.models.generateContent({
          model,
          contents,
          config: buildConfig(useSearchGrounding),
        }),
        timeoutMs
      );

      const text = response?.text?.trim();
      if (!text) {
        throw new AiServiceError(
          502,
          'AI_UPSTREAM_ERROR',
          'SAVORU AI returned an empty response. Please try rephrasing your question.'
        );
      }

      const latencyMs = Date.now() - startTime;
      const estimatedTokens = Math.max(
        1,
        Math.round((params.message.length + text.length) / 4)
      );

      return {
        reply: text,
        model,
        latencyMs,
        estimatedTokens,
        sources: extractGroundingSources(response),
      };
    } catch (err: any) {
      lastError = err;
      if (useSearchGrounding && isToolUnsupportedError(err)) {
        useSearchGrounding = false;
        continue;
      }
      if (attempt === 0 && isRetryableTransientError(err)) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      throw classifyGeminiError(err);
    }
  }

  throw classifyGeminiError(lastError);
}

export function buildAiQuotaFallbackReply(
  query: string,
  culinaryMatch: string | null,
  reason: 'AI_QUOTA_EXHAUSTED' | 'AI_NOT_CONFIGURED' = 'AI_QUOTA_EXHAUSTED'
): string {
  if (culinaryMatch) {
    return (
      `${culinaryMatch}\n\n---\n` +
      `ℹ️ *Live Gemini AI generation is currently paused because API prepayment credits are depleted. Showing SAVORU's offline culinary guide.*`
    );
  }

  const text = query.trim();
  const isJapanese = /[\u3040-\u30FF]/.test(text);
  const isDevanagari = /[\u0900-\u097F]/.test(text);
  const isArabic = /[\u0600-\u06FF]/.test(text);
  const isKorean = /[\uAC00-\uD7AF]/.test(text);
  const isChinese = !isJapanese && /[\u4E00-\u9FFF]/.test(text);

  if (isDevanagari) {
    return (
      `⚠️ **लाइभ AI सेवा हाल अस्थायी रूपमा रोकिएको छ**\n\n` +
      `यस प्रोजेक्टको Gemini API क्रेडिट समाप्त भएकाले अहिले सामान्य प्रश्नहरूको लाइभ उत्तर दिन असमर्थ छौं। ` +
      `कृपया AI Studio मा बिलिङ/क्रेडिट नवीकरण भएपछि **Retry** थिच्नुहोस्।\n\n` +
      `💡 *अहिले पनि तपाईं **Momo**, **Ramen**, **Sushi**, **Biryani**, **Food Kuji**, **Explore Map**, र **Meal Planner** जस्ता सुविधाहरू प्रयोग गर्न सक्नुहुन्छ।*`
    );
  }

  if (isJapanese) {
    return (
      `⚠️ **現在ライブAI応答を一時停止しています**\n\n` +
      `このプロジェクトの Gemini API プリペイドクレジットが不足しているため、リアルタイムAI回答を利用できません。` +
      `AI Studio でクレジット補充後、**Retry** を押して再度お試しください。\n\n` +
      `💡 *ラーメン、寿司、モモ、フードくじ、世界マップ探索などの機能は引き続きご利用いただけます。*`
    );
  }

  if (isArabic) {
    return (
      `⚠️ **خدمة الذكاء الاصطناعي المباشرة متوقفة مؤقتًا**\n\n` +
      `نفدت أرصدة Gemini API لهذا المشروع حاليًا. يرجى إعادة شحن الرصيد في AI Studio ثم الضغط على **Retry**.\n\n` +
      `💡 *لا تزال أدلة الطعام مثل السوشي والرامن والمومو وخريطة العالم متاحة.*`
    );
  }

  if (isKorean) {
    return (
      `⚠️ **실시간 AI 응답이 일시 중지되었습니다**\n\n` +
      `현재 프로젝트의 Gemini API 크레딧이 소진되어 실시간 답변을 생성할 수 없습니다. AI Studio에서 크레딧을 충전한 후 **Retry**를 눌러 주세요.`
    );
  }

  if (isChinese) {
    return (
      `⚠️ **实时 AI 服务暂时暂停**\n\n` +
      `当前项目的 Gemini API 预付额度已用尽，暂时无法生成实时回答。请在 AI Studio 充值额度后点击 **Retry** 重试。`
    );
  }

  const header =
    reason === 'AI_NOT_CONFIGURED'
      ? '⚠️ **Live AI Is Not Configured Yet**'
      : '⚠️ **Live AI Credits Depleted (Temporary Pause)**';

  return (
    `${header}\n\n` +
    `Live Gemini AI responses are currently paused because this project's Gemini API prepayment credits are exhausted.\n\n` +
    `• **To restore full live AI answers**: Add prepayment credits or update your API key in **AI Studio → Billing / Settings**, then click **Retry**.\n` +
    `• **Available right now**: Ask about **Momo**, **Ramen**, **Sushi**, **Biryani**, **Food Kuji**, **Tokyo/Japan**, or **Ingredient Substitutions**, or browse the **World Map Explorer** and **Meal Planner** without interruption.`
  );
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
  const cleanTitle = String(payload.title || 'New Conversation').trim().slice(0, 120) || 'New Conversation';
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
    .select({ id: aiConversations.id, userId: aiConversations.userId, createdAt: aiConversations.createdAt })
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
