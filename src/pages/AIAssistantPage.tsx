import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Send,
  Sparkles,
  Copy,
  Check,
  RotateCcw,
  History,
  Plus,
  Trash2,
  X,
  MessageSquare,
  Search,
  Clock,
  ChevronRight,
  BookMarked,
  Crown,
  Lock,
  AlertCircle,
  Globe,
  Compass,
  Gift,
  Calendar,
  Loader2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { aiService, AiChatSource } from '../services/api';
import { subscriptionApi, SubscriptionStatus } from '../services/subscriptionApi';
import { useAuth } from '../context/AuthContext';
import PremiumModal from '../components/PremiumModal';
import { PremiumBanner } from '../components/PremiumBanner';
import AiMarkdownRenderer from '../components/AiMarkdownRenderer';

export interface Message {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  model?: string;
  sources?: AiChatSource[];
  isError?: boolean;
  errorType?: 'unavailable' | 'rate_limited';
  retryPrompt?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: Message[];
}

const GUEST_STORAGE_KEY = 'savoru_ai_sessions_guest_v3';
const ACTIVE_ID_STORAGE_PREFIX = 'savoru_ai_active_session_v3_';

function createWelcomeMessage(): Message {
  return {
    id: `welcome-${Date.now()}`,
    sender: 'ai',
    text:
      "Namaste! Konnichiwa! Hello! I'm **SAVORU AI**, your universal multilingual AI assistant.\n\n" +
      'Ask me anything in **any language** (Nepali, Japanese, English, Urdu, Arabic, Hindi, Korean, Spanish, Romanized Nepali/Hindi, and more) — I automatically detect your language and reply in kind.\n\n' +
      '• **General Knowledge & Learning**: Science, math, history, languages & translation\n' +
      '• **Tech & Coding**: Debugging, React, TypeScript, HTML/CSS, SQL & architecture\n' +
      '• **Food, Travel & SAVORU**: Authentic recipes, spices, local spots & **Food Kuji**',
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

function createFreshSession(title = 'New Conversation'): ChatSession {
  const now = new Date().toISOString();
  return {
    id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    createdAt: now,
    updatedAt: now,
    messages: [createWelcomeMessage()],
  };
}

const suggestedPrompts = [
  {
    label: '🌍 What is Artificial Intelligence?',
    text: 'What is artificial intelligence? Explain clearly with real-world examples.',
  },
  {
    label: '🇳🇵 नेपालको राजधानी कहाँ हो?',
    text: 'नेपालको राजधानी कहाँ हो? यसको बारेमा संक्षिप्त जानकारी दिनुहोस्।',
  },
  {
    label: '🇯🇵 日本のITエンジニア',
    text: '日本でITエンジニアになるには何が必要ですか？',
  },
  {
    label: '⚛️ React useState Example',
    text: 'Explain React useState with an example.',
  },
  {
    label: '🍕 History of Pizza',
    text: 'Tell me about the history of pizza.',
  },
  {
    label: '🥟 Nepali Momo & Spices',
    text: 'Tell me about traditional Nepali Momos, the spices used, and tomato sesame achar!',
  },
];

function sanitizeLoadedSessions(rawSessions: any[]): ChatSession[] {
  return rawSessions.map((s) => ({
    ...s,
    messages: Array.isArray(s.messages)
      ? s.messages.map((m: any) => {
          const text = String(m?.text || '');
          const isLegacyBillingLeak =
            Boolean(m?.quotaExhausted) ||
            text.includes('Live AI Credits Depleted') ||
            text.includes('prepayment credits are exhausted') ||
            text.includes('Live Gemini AI generation is currently paused') ||
            text.includes('API prepayment credits') ||
            text.includes('AI Studio');
          if (m?.sender === 'ai' && (isLegacyBillingLeak || m?.isError)) {
            return {
              ...m,
              isError: true,
              errorType: m?.errorType || 'unavailable',
              quotaExhausted: undefined,
            };
          }
          return m;
        })
      : [],
  }));
}

export default function AIAssistantPage() {
  const { t } = useTranslation();
  const { user, isAuthenticatedActive } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const storageScope = user?.id ? `user_${user.id}` : 'guest';
  const sessionsStorageKey = user?.id
    ? `savoru_ai_sessions_user_${user.id}_v3`
    : GUEST_STORAGE_KEY;
  const activeIdStorageKey = `${ACTIVE_ID_STORAGE_PREFIX}${storageScope}`;

  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    try {
      const stored = localStorage.getItem(sessionsStorageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return sanitizeLoadedSessions(parsed);
        }
      }
    } catch {
      // ignore invalid storage
    }
    return [createFreshSession()];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    try {
      const storedActive = localStorage.getItem(activeIdStorageKey);
      if (storedActive) return storedActive;
    } catch {
      // ignore
    }
    return sessions[0]?.id || createFreshSession().id;
  });

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [subStatus, setSubStatus] = useState<SubscriptionStatus | null>(null);
  const [showPremiumModal, setShowPremiumModal] = useState(false);

  const chatBottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const loadSubscription = useCallback(async () => {
    try {
      const data = await subscriptionApi.getStatus();
      setSubStatus(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadSubscription();
  }, [loadSubscription, user?.id]);

  // Pre-fill prompt when navigated from Meal Planner or deep link (without auto-spending credits)
  useEffect(() => {
    const promptParam = searchParams.get('prompt');
    if (promptParam && promptParam.trim()) {
      setInput(promptParam.trim());
      searchParams.delete('prompt');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Load persisted Cloud SQL sessions when authenticated user changes
  useEffect(() => {
    let cancelled = false;
    const syncSessionsForScope = async () => {
      if (isAuthenticatedActive && user?.id) {
        try {
          const res = await aiService.getConversations();
          if (cancelled) return;
          const serverSessions = sanitizeLoadedSessions(
            (res.data?.conversations || []) as ChatSession[]
          );
          if (serverSessions.length > 0) {
            setSessions(serverSessions);
            const savedActive = localStorage.getItem(activeIdStorageKey);
            const exists = serverSessions.some((s) => s.id === savedActive);
            setActiveSessionId(exists && savedActive ? savedActive : serverSessions[0].id);
            return;
          }
        } catch {
          // Fall back to user-scoped local cache if network fetch fails
        }
      }

      if (cancelled) return;
      try {
        const stored = localStorage.getItem(sessionsStorageKey);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const cleanParsed = sanitizeLoadedSessions(parsed);
            setSessions(cleanParsed);
            const savedActive = localStorage.getItem(activeIdStorageKey);
            const exists = cleanParsed.some((s: ChatSession) => s.id === savedActive);
            setActiveSessionId(exists && savedActive ? savedActive : cleanParsed[0].id);
            return;
          }
        }
      } catch {
        // ignore
      }
      const fresh = createFreshSession();
      setSessions([fresh]);
      setActiveSessionId(fresh.id);
    };

    syncSessionsForScope();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticatedActive, user?.id, sessionsStorageKey, activeIdStorageKey]);

  const activeSession = useMemo(() => {
    return sessions.find((s) => s.id === activeSessionId) || sessions[0];
  }, [sessions, activeSessionId]);

  const messages = activeSession?.messages || [createWelcomeMessage()];

  // Persist locally under the active user/guest scope
  useEffect(() => {
    try {
      localStorage.setItem(sessionsStorageKey, JSON.stringify(sessions));
      if (activeSession?.id) {
        localStorage.setItem(activeIdStorageKey, activeSession.id);
      }
    } catch (e) {
      console.error('Failed to save chat sessions locally:', e);
    }
  }, [sessions, activeSession?.id, sessionsStorageKey, activeIdStorageKey]);

  // Persist a conversation securely to Cloud SQL when authenticated
  const persistConversationToServer = useCallback(
    async (session: ChatSession) => {
      if (!isAuthenticatedActive || !user?.id) return;
      // Only persist sessions where the user has sent at least one message
      if (!session.messages.some((m) => m.sender === 'user')) return;
      try {
        await aiService.saveConversation(session);
      } catch (err) {
        console.warn('Could not sync conversation to server:', err);
      }
    },
    [isAuthenticatedActive, user?.id]
  );

  // Scroll to bottom on message change
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Auto-resize input textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

  const handleCreateNewSession = () => {
    const newSession = createFreshSession();
    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(newSession.id);
    setShowHistoryDrawer(false);
    setConfirmClearAll(false);
  };

  const handleSelectSession = (id: string) => {
    setActiveSessionId(id);
    setShowHistoryDrawer(false);
    setConfirmClearAll(false);
  };

  const handleDeleteSession = async (e: React.MouseEvent, idToDelete: string) => {
    e.stopPropagation();
    const remaining = sessions.filter((s) => s.id !== idToDelete);
    if (remaining.length === 0) {
      const fresh = createFreshSession();
      setSessions([fresh]);
      setActiveSessionId(fresh.id);
    } else {
      setSessions(remaining);
      if (activeSessionId === idToDelete) {
        setActiveSessionId(remaining[0].id);
      }
    }
    if (isAuthenticatedActive && user?.id) {
      aiService.deleteConversation(idToDelete).catch(() => {});
    }
  };

  const handleClearAllHistory = async () => {
    const fresh = createFreshSession();
    setSessions([fresh]);
    setActiveSessionId(fresh.id);
    setConfirmClearAll(false);
    setShowHistoryDrawer(false);
    if (isAuthenticatedActive && user?.id) {
      aiService.clearConversations().catch(() => {});
    }
  };

  // Preserve full Unicode letters/digits for multilingual session titles
  const generateSessionTitle = (text: string) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean.length > 36) {
      return `${clean.slice(0, 36)}...`;
    }
    return clean || 'New Conversation';
  };

  const handleSend = async (
    messageText?: string,
    options?: { bypassCooldown?: boolean; replaceErrorId?: string }
  ) => {
    const textToSend = (messageText ?? input).trim();
    if (!textToSend || loading) return;

    if (subStatus && !subStatus.isPremium && (subStatus.remainingUses?.ai ?? 5) <= 0) {
      setShowPremiumModal(true);
      return;
    }

    const targetSessionId = activeSession?.id || sessions[0]?.id;
    const currentMsgs = activeSession?.messages || [];
    const isRetry = Boolean(options?.replaceErrorId);
    const isFirstUserMsg = !currentMsgs.some((m) => m.sender === 'user');
    const updatedTitle = isFirstUserMsg
      ? generateSessionTitle(textToSend)
      : activeSession.title;

    // On Retry, remove the previous error card without duplicating the user's message bubble
    const baseMsgs = isRetry
      ? currentMsgs.filter((m) => m.id !== options?.replaceErrorId)
      : currentMsgs;

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const messagesWithUser = isRetry ? baseMsgs : [...baseMsgs, userMessage];
    const nowIso = new Date().toISOString();

    setSessions((prev) =>
      prev.map((s) =>
        s.id === targetSessionId
          ? {
              ...s,
              title: updatedTitle,
              updatedAt: nowIso,
              messages: messagesWithUser,
            }
          : s
      )
    );

    if (!messageText) setInput('');
    setLoading(true);

    try {
      const historyPayload = messagesWithUser
        .filter((m) => !m.isError && m.id !== userMessage.id)
        .slice(-16)
        .map((m) => ({
          sender: m.sender,
          text: m.text,
        }));

      const response = await aiService.chat(textToSend, historyPayload, {
        bypassCooldown: Boolean(options?.bypassCooldown || isRetry),
      });
      const replyText = response.data?.reply;
      if (!replyText) {
        throw new Error('EMPTY_RESPONSE');
      }

      if (subStatus && !subStatus.isPremium) {
        setSubStatus({
          ...subStatus,
          remainingUses: {
            ...subStatus.remainingUses,
            ai: Math.max(0, (subStatus.remainingUses?.ai ?? 5) - 1),
          },
        });
      }

      const aiMessage: Message = {
        id: `ai-${Date.now()}`,
        sender: 'ai',
        text: replyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        model: response.data?.model,
        sources: response.data?.sources,
      };

      const completedMessages = [...messagesWithUser, aiMessage];
      const updatedSession: ChatSession = {
        id: targetSessionId,
        title: updatedTitle,
        createdAt: activeSession?.createdAt || nowIso,
        updatedAt: new Date().toISOString(),
        messages: completedMessages,
      };

      setSessions((prev) =>
        prev.map((s) => (s.id === targetSessionId ? updatedSession : s))
      );

      void persistConversationToServer(updatedSession);
    } catch (error: any) {
      if (error.response?.status === 403 || error.response?.data?.error === 'QUOTA_EXCEEDED') {
        setShowPremiumModal(true);
        setLoading(false);
        return;
      }

      const isRateLimited =
        error.response?.status === 429 || error.response?.data?.code === 'RATE_LIMITED';

      const friendlyText = isRateLimited
        ? t(
            'ai.rateLimitedMessage',
            'Too many requests right now. Please wait a moment and try again.'
          )
        : t(
            'ai.unavailableMessage',
            'AI responses are temporarily unavailable. Please try again later. Other SAVORU features are still available.'
          );

      const errorMessage: Message = {
        id: `err-${Date.now()}`,
        sender: 'ai',
        text: friendlyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isError: true,
        errorType: isRateLimited ? 'rate_limited' : 'unavailable',
        retryPrompt: textToSend,
      };

      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? {
                ...s,
                updatedAt: new Date().toISOString(),
                messages: [...messagesWithUser, errorMessage],
              }
            : s
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredSessions = useMemo(() => {
    if (!historySearchQuery.trim()) return sessions;
    const q = historySearchQuery.toLowerCase();
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.messages.some((m) => m.text.toLowerCase().includes(q))
    );
  }, [sessions, historySearchQuery]);

  return (
    <div className="w-full h-[calc(100dvh-9.75rem-env(safe-area-inset-bottom,0px))] sm:h-[calc(100dvh-10.25rem-env(safe-area-inset-bottom,0px))] lg:h-[calc(100dvh-10.5rem)] min-h-[420px] lg:min-h-[520px] flex flex-col bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden relative">
      {/* Header */}
      <div className="p-3.5 sm:px-5 border-b border-gray-100 bg-gradient-to-r from-[#17382f] to-[#0f241e] text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-amber-400/20 border border-amber-300/40 flex items-center justify-center text-amber-300 shadow-sm flex-shrink-0">
            <Sparkles size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-bold text-sm sm:text-base leading-tight">{t('ai.title')}</h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/15 border border-emerald-300/30 text-[10px] font-bold text-emerald-200">
                <Globe size={10} />
                <span>All Languages</span>
              </span>
            </div>
            <p dir="auto" className="text-xs text-emerald-100/80 truncate max-w-full sm:max-w-md lg:max-w-2xl">
              {activeSession?.title || t('ai.subtitle')}
            </p>
          </div>
        </div>

        {/* Action Controls in Header */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowHistoryDrawer(!showHistoryDrawer);
              setConfirmClearAll(false);
            }}
            className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border transition min-h-[36px] ${
              showHistoryDrawer
                ? 'bg-amber-400 text-black border-amber-300 font-bold'
                : 'bg-white/10 hover:bg-white/20 text-white border-white/20'
            }`}
            title="Chat History"
          >
            <History size={15} />
            <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] font-bold">
              {sessions.length}
            </span>
          </button>

          <button
            type="button"
            onClick={handleCreateNewSession}
            className="flex items-center gap-1 text-xs bg-amber-500/20 text-amber-300 border border-amber-400/30 px-2.5 py-1.5 rounded-lg hover:bg-amber-500/30 transition font-medium min-h-[36px]"
            title="Start New Conversation"
          >
            <Plus size={15} />
            <span className="hidden sm:inline">New Chat</span>
          </button>
        </div>
      </div>

      {/* Main Chat Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50/50">
        <PremiumBanner
          remaining={subStatus?.remainingUses?.ai ?? 5}
          limit={5}
          featureName="Savoru AI"
          isPremium={subStatus?.isPremium ?? false}
          onUpgrade={() => setShowPremiumModal(true)}
        />

        {messages.map((msg) => {
          const isUser = msg.sender === 'user';
          const isErr = Boolean(msg.isError);
          return (
            <div
              key={msg.id}
              className={`flex items-start gap-2.5 sm:gap-3 ${
                isUser ? 'flex-row-reverse' : 'flex-row'
              }`}
            >
              {/* Avatar */}
              <div
                className={`w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold ${
                  isUser
                    ? 'bg-amber-600 text-white'
                    : isErr
                      ? 'bg-amber-100 text-amber-800 border border-amber-200'
                      : 'bg-[#17382f] text-amber-300 border border-amber-400/30'
                }`}
              >
                {isUser ? 'You' : isErr ? <AlertCircle size={15} /> : <Sparkles size={15} />}
              </div>

              {/* Message Bubble */}
              <div
                className={`group relative min-w-0 max-w-[88%] sm:max-w-[78%] lg:max-w-[72%] rounded-2xl p-3.5 sm:p-4 shadow-sm ${
                  isUser
                    ? 'bg-[#17382f] text-white rounded-tr-none'
                    : isErr
                      ? 'bg-amber-50/90 text-gray-900 border border-amber-200/80 rounded-tl-none'
                      : 'bg-white text-gray-800 border border-gray-100 rounded-tl-none'
                }`}
              >
                {isUser ? (
                  <p dir="auto" className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {msg.text}
                  </p>
                ) : isErr ? (
                  <div dir="auto" className="space-y-3 text-sm">
                    <div className="space-y-1">
                      <p className="font-bold text-gray-900 text-xs uppercase tracking-wide">
                        {t('ai.unavailableTitle', 'AI Assistant Temporarily Unavailable')}
                      </p>
                      <p className="text-gray-700 leading-relaxed">
                        {msg.errorType === 'rate_limited'
                          ? t(
                              'ai.rateLimitedMessage',
                              'Too many requests right now. Please wait a moment and try again.'
                            )
                          : t(
                              'ai.unavailableMessage',
                              'AI responses are temporarily unavailable. Please try again later. Other SAVORU features are still available.'
                            )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {msg.retryPrompt && (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() =>
                            handleSend(msg.retryPrompt, {
                              bypassCooldown: true,
                              replaceErrorId: msg.id,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#17382f] hover:bg-[#122c25] text-white text-xs font-bold transition disabled:opacity-50 min-h-[36px]"
                        >
                          {loading ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <RotateCcw size={13} />
                          )}
                          <span>
                            {loading ? t('ai.retrying', 'Retrying...') : t('ai.retry', 'Retry')}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="pt-2 border-t border-amber-200/70 flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="text-gray-500 font-medium">
                        {t('ai.otherFeaturesLabel', 'Explore right now:')}
                      </span>
                      <Link
                        to="/explore"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-gray-700 hover:border-[#17382f] hover:text-[#17382f] font-semibold transition"
                      >
                        <Compass size={11} />
                        <span>{t('ai.exploreMapLink', 'World Map')}</span>
                      </Link>
                      <Link
                        to="/kuji"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-gray-700 hover:border-[#17382f] hover:text-[#17382f] font-semibold transition"
                      >
                        <Gift size={11} />
                        <span>{t('ai.foodKujiLink', 'Food Kuji')}</span>
                      </Link>
                      <Link
                        to="/planner"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-gray-700 hover:border-[#17382f] hover:text-[#17382f] font-semibold transition"
                      >
                        <Calendar size={11} />
                        <span>{t('ai.mealPlannerLink', 'Meal Planner')}</span>
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <AiMarkdownRenderer text={msg.text} sources={msg.sources} />
                  </div>
                )}

                {/* Footer details: timestamp & always-accessible copy button */}
                <div
                  className={`flex items-center justify-between gap-3 mt-2.5 pt-1.5 border-t text-[11px] ${
                    isUser
                      ? 'border-white/10 text-white/60'
                      : isErr
                        ? 'border-amber-200/70 text-gray-500'
                        : 'border-gray-100 text-gray-400'
                  }`}
                >
                  <span>{msg.timestamp}</span>
                  {!isUser && !isErr && (
                    <button
                      type="button"
                      onClick={() => handleCopy(msg.id, msg.text)}
                      className="opacity-85 sm:opacity-65 sm:group-hover:opacity-100 transition hover:text-amber-700 flex items-center gap-1 font-semibold px-1.5 py-0.5 rounded hover:bg-amber-50"
                      title="Copy response"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check size={12} className="text-emerald-600" />
                          <span className="text-emerald-600">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy size={12} />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* Loading Indicator */}
        {loading && (
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-full bg-[#17382f] text-amber-300 flex items-center justify-center flex-shrink-0">
              <Sparkles size={15} />
            </div>
            <div className="bg-white border border-gray-100 rounded-2xl rounded-tl-none p-4 shadow-sm flex items-center gap-2 text-gray-500 text-sm">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-bounce" style={{ animationDelay: '300ms' }} />
              <span className="ms-1 text-xs text-gray-500 font-medium">{t('ai.thinking')}</span>
            </div>
          </div>
        )}

        <div ref={chatBottomRef} />
      </div>

      {/* Quick Suggestion Chips */}
      <div className="px-4 py-2 border-t border-gray-100 bg-white">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider flex items-center gap-1 flex-shrink-0">
            <Sparkles size={12} className="text-amber-500" />
            Try asking:
          </span>
          {suggestedPrompts.map((p, i) => (
            <button
              key={i}
              type="button"
              onClick={() => handleSend(p.text)}
              disabled={loading}
              className="text-xs px-3 py-1.5 rounded-full bg-gray-100 text-gray-700 hover:bg-amber-100 hover:text-amber-900 border border-transparent hover:border-amber-300 transition whitespace-nowrap flex-shrink-0 disabled:opacity-50"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Input Form with Quota Lock State */}
      {subStatus && !subStatus.isPremium && (subStatus.remainingUses?.ai ?? 5) <= 0 ? (
        <div className="p-4 bg-gradient-to-r from-amber-50 to-orange-50 border-t border-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-amber-950 text-xs font-semibold">
            <div className="w-8 h-8 rounded-lg bg-amber-200/80 text-amber-800 flex items-center justify-center flex-shrink-0">
              <Lock size={16} />
            </div>
            <div>
              <p className="font-bold">Free Lifetime Limit Reached (5/5 Questions)</p>
              <p className="text-[11px] text-amber-800/80 font-normal">
                Unlock unlimited multilingual AI conversations, coding help, translation, and culinary guidance with SAVORU Premium.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPremiumModal(true)}
            className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-black text-xs rounded-xl shadow-md flex items-center gap-1.5 transition flex-shrink-0"
          >
            <Crown size={14} />
            <span>Unlock Unlimited AI</span>
          </button>
        </div>
      ) : (
        <div className="p-3 sm:p-4 border-t border-gray-100 bg-white">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-end gap-2"
          >
            <textarea
              ref={textareaRef}
              rows={1}
              dir="auto"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={t('ai.inputPlaceholder')}
              disabled={loading}
              className="flex-1 min-w-0 px-3.5 sm:px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#17382f]/30 focus:border-[#17382f] disabled:bg-gray-50 transition resize-none leading-relaxed max-h-36"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="bg-[#17382f] hover:bg-[#122c25] text-amber-300 p-3 rounded-xl disabled:opacity-40 disabled:cursor-not-allowed transition shadow-sm flex items-center justify-center flex-shrink-0 min-h-[44px] min-w-[44px]"
              title={t('ai.send')}
            >
              <Send size={18} />
            </button>
          </form>
        </div>
      )}

      {/* Slide-over Chat History Drawer */}
      {showHistoryDrawer && (
        <div className="absolute inset-0 z-30 flex">
          <div
            onClick={() => setShowHistoryDrawer(false)}
            className="absolute inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
          />

          <div className="relative ml-auto w-full max-w-[360px] sm:max-w-[420px] bg-white h-full shadow-2xl flex flex-col z-40 border-l border-gray-200">
            <div className="p-4 bg-[#17382f] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History size={18} className="text-amber-300" />
                <h3 className="font-bold text-base">AI Chat History</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryDrawer(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 transition text-gray-300 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3 border-b border-gray-100 bg-gray-50 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleCreateNewSession}
                  className="flex-1 py-2 px-3 bg-[#17382f] hover:bg-[#122c25] text-amber-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition"
                >
                  <Plus size={14} />
                  <span>Start New Conversation</span>
                </button>
                {sessions.length > 1 && !confirmClearAll && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="p-2 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition"
                    title="Clear All History"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>

              {confirmClearAll && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-red-800">Clear all saved chats?</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="px-2 py-1 rounded-lg bg-white border border-gray-200 text-gray-700 font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAllHistory}
                      className="px-2 py-1 rounded-lg bg-red-600 text-white font-bold"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}

              <div className="relative">
                <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  dir="auto"
                  value={historySearchQuery}
                  onChange={(e) => setHistorySearchQuery(e.target.value)}
                  placeholder="Search past conversations..."
                  className="w-full ps-8 pe-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#17382f]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2 divide-y divide-gray-100">
              {filteredSessions.length === 0 ? (
                <div className="py-12 text-center text-gray-400 text-xs">
                  <MessageSquare size={32} className="mx-auto mb-2 opacity-40 text-gray-300" />
                  <p>No saved conversations match your search.</p>
                </div>
              ) : (
                filteredSessions.map((session) => {
                  const isActive = session.id === activeSession?.id;
                  const messageCount = session.messages.filter((m) => m.sender === 'user').length;
                  const lastMessage = session.messages[session.messages.length - 1];
                  const formattedDate = new Date(session.updatedAt).toLocaleDateString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <div
                      key={session.id}
                      onClick={() => handleSelectSession(session.id)}
                      className={`pt-2 p-3 rounded-xl cursor-pointer transition flex items-start justify-between gap-3 ${
                        isActive
                          ? 'bg-amber-50/80 border border-amber-300/80 shadow-xs'
                          : 'hover:bg-gray-50 border border-transparent'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 mb-1">
                          <h4 dir="auto" className="text-sm font-bold text-gray-900 truncate">
                            {session.title}
                          </h4>
                          {isActive && (
                            <span className="flex-shrink-0 text-[10px] px-1.5 py-0.2 rounded bg-amber-500 text-black font-extrabold">
                              Active
                            </span>
                          )}
                        </div>

                        {lastMessage && (
                          <p dir="auto" className="text-xs text-gray-500 truncate mb-1.5">
                            {lastMessage.text.replace(/[*_`#]/g, '')}
                          </p>
                        )}

                        <div className="flex items-center gap-3 text-[11px] text-gray-400">
                          <span className="flex items-center gap-1">
                            <Clock size={11} />
                            {formattedDate}
                          </span>
                          <span>•</span>
                          <span>
                            {messageCount} {messageCount === 1 ? 'question' : 'questions'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 pt-1 flex-shrink-0">
                        {sessions.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => handleDeleteSession(e, session.id)}
                            className="p-1 text-gray-300 hover:text-red-500 rounded hover:bg-gray-100 transition"
                            title="Delete conversation"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                        <ChevronRight size={16} className={isActive ? 'text-amber-600' : 'text-gray-300'} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-3 bg-gray-50 border-t border-gray-100 text-[11px] text-gray-400 flex items-center justify-between">
              <span className="flex items-center gap-1">
                <BookMarked size={12} className="text-amber-600" />
                <span>
                  {isAuthenticatedActive
                    ? 'Synced securely to your account'
                    : 'Saved locally in this browser'}
                </span>
              </span>
              <span>{sessions.length} threads</span>
            </div>
          </div>
        </div>
      )}

      <PremiumModal
        isOpen={showPremiumModal}
        onClose={() => setShowPremiumModal(false)}
        featureName="Savoru AI"
        onUpgraded={() => {
          loadSubscription();
        }}
      />
    </div>
  );
}
