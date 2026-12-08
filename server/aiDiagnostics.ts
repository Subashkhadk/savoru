export type AiErrorCategory =
  | 'CREDITS_DEPLETED'
  | 'QUOTA_EXCEEDED'
  | 'RATE_LIMITED'
  | 'API_KEY_INVALID'
  | 'AI_NOT_CONFIGURED'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'SERVICE_UNAVAILABLE'
  | 'EMPTY_RESPONSE'
  | 'UPSTREAM_ERROR';

export interface ClassifiedAiFailure {
  category: AiErrorCategory;
  httpStatus: number;
  adminSummary: string;
  cooldownMinutes: number;
  retryable: boolean;
}

export interface AdminAiDiagnosticsSnapshot {
  provider: 'gemini';
  activeModel: string;
  keyConfigured: boolean;
  configuredFallbackProvider: {
    configured: boolean;
    providerName: string | null;
    model: string | null;
  };
  serviceStatus: 'operational' | 'temporarily_unavailable' | 'unconfigured';
  connectionStatus: 'healthy' | 'degraded' | 'unavailable' | 'unconfigured' | 'untested';
  recoveryStatus: 'operational' | 'awaiting_recovery' | 'recovering' | 'recovered' | 'untested';
  cooldownActive: boolean;
  cooldownUntil: string | null;
  cooldownReason: AiErrorCategory | null;
  lastSuccessfulAt: string | null;
  lastErrorAt: string | null;
  lastErrorCategory: AiErrorCategory | null;
  lastErrorHttpStatus: number | null;
  lastErrorSummary: string | null;
  lastRecoveryProbeAt: string | null;
  stats: {
    totalRequests: number;
    successCount: number;
    errorCount: number;
    cacheHits: number;
  };
}

let geminiCooldownUntilMs = 0;
let geminiCooldownReason: AiErrorCategory | null = null;
let lastSuccessfulAtMs: number | null = null;
let lastErrorAtMs: number | null = null;
let lastErrorCategory: AiErrorCategory | null = null;
let lastErrorHttpStatus: number | null = null;
let lastErrorSummary: string | null = null;
let lastRecoveryProbeAtMs: number | null = null;
let lastConfiguredKeyHash = '';
let recoveryState: 'operational' | 'awaiting_recovery' | 'recovering' | 'recovered' | 'untested' =
  'untested';
let activeModelName = 'gemini-4-hydrogen';

let totalRequests = 0;
let successCount = 0;
let errorCount = 0;
let cacheHits = 0;

/**
 * Strip any accidental API key, bearer token, or authorization material from diagnostic text.
 */
export function sanitizeAdminDiagnosticText(input: string): string {
  return String(input || '')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [REDACTED]')
    .replace(/key=[A-Za-z0-9._\-]+/gi, 'key=[REDACTED]')
    .slice(0, 400);
}

function getKeyFingerprint(key: string): string {
  if (!key) return '';
  return `${key.length}:${key.slice(0, 4)}:${key.slice(-4)}`;
}

function syncKeyPresence(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  const fp = getKeyFingerprint(key);
  if (fp !== lastConfiguredKeyHash) {
    lastConfiguredKeyHash = fp;
    // Key changed or newly injected; clear previous invalid-key/billing cooldown so next call tests cleanly
    geminiCooldownUntilMs = 0;
    geminiCooldownReason = null;
    if (key && lastErrorCategory === 'AI_NOT_CONFIGURED') {
      recoveryState = 'awaiting_recovery';
    }
  }
  return Boolean(key);
}

export function classifyGeminiFailure(err: any): ClassifiedAiFailure {
  const status = Number(
    err?.status || err?.statusCode || err?.code || err?.response?.status || 0
  );
  const rawCode = String(err?.code || err?.cause?.code || '').toUpperCase();
  const rawMessage = sanitizeAdminDiagnosticText(
    String(
      err?.rawMessage ||
        err?.message ||
        err?.error?.message ||
        (typeof err === 'string' ? err : JSON.stringify(err || {}))
    )
  );
  const lower = `${rawCode} ${rawMessage}`.toLowerCase();

  // 1. Missing key / unconfigured
  if (err?.category === 'AI_NOT_CONFIGURED' || err?.code === 'AI_NOT_CONFIGURED') {
    return {
      category: 'AI_NOT_CONFIGURED',
      httpStatus: 503,
      adminSummary: 'GEMINI_API_KEY is not configured in server environment secrets.',
      cooldownMinutes: 0,
      retryable: false,
    };
  }

  // 2. Empty / invalid structured response from Gemini
  if (
    err?.category === 'EMPTY_RESPONSE' ||
    err?.code === 'AI_EMPTY_RESPONSE' ||
    lower.includes('empty response') ||
    lower.includes('invalid json response')
  ) {
    return {
      category: 'EMPTY_RESPONSE',
      httpStatus: 502,
      adminSummary: rawMessage || 'Gemini returned an empty or unreadable response payload.',
      cooldownMinutes: 0,
      retryable: true,
    };
  }

  // 3. Request timeouts
  if (
    err?.category === 'TIMEOUT' ||
    err?.code === 'AI_TIMEOUT' ||
    err?.name === 'AbortError' ||
    rawCode === 'ETIMEDOUT' ||
    rawCode === 'UND_ERR_CONNECT_TIMEOUT' ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('aborted')
  ) {
    return {
      category: 'TIMEOUT',
      httpStatus: 504,
      adminSummary: rawMessage || 'Gemini API request timed out before returning a response.',
      cooldownMinutes: 0,
      retryable: true,
    };
  }

  // 4. Insufficient prepaid credits or billing disabled (check BEFORE generic quota/429)
  if (
    status === 402 ||
    lower.includes('prepayment credits') ||
    lower.includes('credits are depleted') ||
    lower.includes('credit balance') ||
    lower.includes('billing') ||
    lower.includes('payment required') ||
    lower.includes('insufficient funds')
  ) {
    return {
      category: 'CREDITS_DEPLETED',
      httpStatus: 402,
      adminSummary:
        rawMessage ||
        'Gemini API prepayment credits are depleted or billing is not active for this project.',
      cooldownMinutes: 2,
      retryable: true,
    };
  }

  // 5. Invalid API key / rejected authentication or permissions
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    lower.includes('unauthorized')
  ) {
    return {
      category: 'API_KEY_INVALID',
      httpStatus: status === 403 ? 403 : 401,
      adminSummary:
        rawMessage ||
        'Gemini API key was rejected (401/403). Verify GEMINI_API_KEY permissions and validity.',
      cooldownMinutes: 2,
      retryable: false,
    };
  }

  // 6. Rate limits (429 per-minute / concurrent request throttling) vs Quota exhaustion
  if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('rate_limit') ||
    lower.includes('too many requests') ||
    lower.includes('requests per minute') ||
    lower.includes('rpm') ||
    lower.includes('tpm') ||
    lower.includes('quota')
  ) {
    const isRateBurst =
      lower.includes('rate limit') ||
      lower.includes('rate_limit') ||
      lower.includes('too many requests') ||
      lower.includes('requests per') ||
      lower.includes('per minute');
    if (isRateBurst && !lower.includes('quota')) {
      return {
        category: 'RATE_LIMITED',
        httpStatus: 429,
        adminSummary: rawMessage || 'Gemini API rate limit reached (429). Short backoff active.',
        cooldownMinutes: 0.5,
        retryable: true,
      };
    }
    return {
      category: 'QUOTA_EXCEEDED',
      httpStatus: 429,
      adminSummary: rawMessage || 'Gemini API quota exhausted (RESOURCE_EXHAUSTED / 429).',
      cooldownMinutes: 2,
      retryable: true,
    };
  }

  // 7. Network connectivity failures
  if (
    rawCode === 'ECONNREFUSED' ||
    rawCode === 'ENOTFOUND' ||
    rawCode === 'EAI_AGAIN' ||
    rawCode === 'ECONNRESET' ||
    rawCode === 'ENETUNREACH' ||
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    lower.includes('socket hang up') ||
    lower.includes('dns')
  ) {
    return {
      category: 'NETWORK_ERROR',
      httpStatus: 503,
      adminSummary: rawMessage || 'Network connection to Gemini API failed.',
      cooldownMinutes: 0,
      retryable: true,
    };
  }

  // 8. Gemini upstream 5xx errors
  if (
    status >= 500 ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('internal error') ||
    lower.includes('service error')
  ) {
    return {
      category: 'SERVICE_UNAVAILABLE',
      httpStatus: status >= 500 ? status : 503,
      adminSummary: rawMessage || 'Gemini upstream service returned a 5xx server error.',
      cooldownMinutes: 0,
      retryable: true,
    };
  }

  return {
    category: 'UPSTREAM_ERROR',
    httpStatus: status >= 400 && status < 600 ? status : 502,
    adminSummary: rawMessage || 'Unexpected Gemini API upstream error.',
    cooldownMinutes: 0,
    retryable: true,
  };
}

export function isGeminiQuotaError(err: any): boolean {
  const classified = classifyGeminiFailure(err);
  return (
    classified.category === 'CREDITS_DEPLETED' ||
    classified.category === 'QUOTA_EXCEEDED' ||
    classified.category === 'RATE_LIMITED'
  );
}

export function markGeminiCooldown(
  minutes = 2,
  reason: AiErrorCategory = 'QUOTA_EXCEEDED'
): void {
  if (minutes <= 0) return;
  geminiCooldownUntilMs = Date.now() + minutes * 60 * 1000;
  geminiCooldownReason = reason;
}

export function clearGeminiCooldown(): void {
  geminiCooldownUntilMs = 0;
  geminiCooldownReason = null;
}

export function isGeminiAvailable(): boolean {
  const hasKey = syncKeyPresence();
  return hasKey && Date.now() >= geminiCooldownUntilMs;
}

export function getGeminiCooldownState(): {
  active: boolean;
  untilIso: string | null;
  reason: AiErrorCategory | null;
} {
  const active = Date.now() < geminiCooldownUntilMs;
  if (!active) {
    return { active: false, untilIso: null, reason: null };
  }
  return {
    active: true,
    untilIso: new Date(geminiCooldownUntilMs).toISOString(),
    reason: geminiCooldownReason,
  };
}

export function recordAiRequestStart(model?: string): void {
  totalRequests += 1;
  if (model) activeModelName = model;
}

export function recordAiCacheHit(): void {
  cacheHits += 1;
}

export function recordAiSuccess(model?: string): void {
  if (model) activeModelName = model;
  successCount += 1;
  lastSuccessfulAtMs = Date.now();
  const hadPriorError = Boolean(lastErrorAtMs && recoveryState !== 'operational');
  clearGeminiCooldown();
  recoveryState = hadPriorError ? 'recovered' : 'operational';
}

export function recordAiFailure(
  classified: ClassifiedAiFailure,
  options?: { isProbe?: boolean }
): void {
  if (!options?.isProbe) {
    errorCount += 1;
  }
  lastErrorAtMs = Date.now();
  lastErrorCategory = classified.category;
  lastErrorHttpStatus = classified.httpStatus;
  lastErrorSummary = sanitizeAdminDiagnosticText(classified.adminSummary);
  recoveryState = 'awaiting_recovery';

  if (classified.cooldownMinutes > 0) {
    markGeminiCooldown(classified.cooldownMinutes, classified.category);
  }
}

export function markRecoveryProbeAttempt(): void {
  lastRecoveryProbeAtMs = Date.now();
  if (recoveryState === 'awaiting_recovery') {
    recoveryState = 'recovering';
  }
}

export function getConfiguredFallbackProviderInfo(): {
  configured: boolean;
  providerName: string | null;
  model: string | null;
} {
  const providerName = (process.env.AI_FALLBACK_PROVIDER || '').trim();
  const endpoint = (process.env.AI_FALLBACK_ENDPOINT || '').trim();
  const fallbackKey = (process.env.AI_FALLBACK_API_KEY || '').trim();
  const model = (process.env.AI_FALLBACK_MODEL || '').trim() || null;

  const configured = Boolean(
    providerName &&
      providerName !== 'none' &&
      providerName !== 'disabled' &&
      endpoint &&
      fallbackKey
  );
  return {
    configured,
    providerName: configured ? providerName : null,
    model: configured ? model : null,
  };
}

export function getAdminAiDiagnostics(configuredModel?: string): AdminAiDiagnosticsSnapshot {
  const keyConfigured = syncKeyPresence();
  const cooldown = getGeminiCooldownState();
  const fallbackInfo = getConfiguredFallbackProviderInfo();

  let connectionStatus: AdminAiDiagnosticsSnapshot['connectionStatus'] = 'untested';
  let serviceStatus: AdminAiDiagnosticsSnapshot['serviceStatus'] = 'operational';

  if (!keyConfigured) {
    connectionStatus = 'unconfigured';
    serviceStatus = fallbackInfo.configured ? 'operational' : 'unconfigured';
  } else if (recoveryState === 'operational' || recoveryState === 'recovered') {
    connectionStatus = 'healthy';
    serviceStatus = 'operational';
  } else if (lastErrorAtMs && (!lastSuccessfulAtMs || lastErrorAtMs >= lastSuccessfulAtMs)) {
    connectionStatus =
      lastErrorCategory === 'RATE_LIMITED' || lastErrorCategory === 'TIMEOUT'
        ? 'degraded'
        : 'unavailable';
    serviceStatus = fallbackInfo.configured ? 'operational' : 'temporarily_unavailable';
  } else if (lastSuccessfulAtMs) {
    connectionStatus = 'healthy';
    serviceStatus = 'operational';
  }

  return {
    provider: 'gemini',
    activeModel: configuredModel || activeModelName,
    keyConfigured,
    configuredFallbackProvider: fallbackInfo,
    serviceStatus,
    connectionStatus,
    recoveryStatus: !keyConfigured ? 'untested' : recoveryState,
    cooldownActive: cooldown.active,
    cooldownUntil: cooldown.untilIso,
    cooldownReason: cooldown.reason,
    lastSuccessfulAt: lastSuccessfulAtMs ? new Date(lastSuccessfulAtMs).toISOString() : null,
    lastErrorAt: lastErrorAtMs ? new Date(lastErrorAtMs).toISOString() : null,
    lastErrorCategory,
    lastErrorHttpStatus,
    lastErrorSummary,
    lastRecoveryProbeAt: lastRecoveryProbeAtMs ? new Date(lastRecoveryProbeAtMs).toISOString() : null,
    stats: {
      totalRequests,
      successCount,
      errorCount,
      cacheHits,
    },
  };
}

/**
 * Reset diagnostic telemetry (strictly for automated unit/integration tests).
 */
export function _resetAiDiagnosticsForTesting(): void {
  geminiCooldownUntilMs = 0;
  geminiCooldownReason = null;
  lastSuccessfulAtMs = null;
  lastErrorAtMs = null;
  lastErrorCategory = null;
  lastErrorHttpStatus = null;
  lastErrorSummary = null;
  lastRecoveryProbeAtMs = null;
  lastConfiguredKeyHash = '';
  recoveryState = 'untested';
  activeModelName = 'gemini-4-hydrogen';
  totalRequests = 0;
  successCount = 0;
  errorCount = 0;
  cacheHits = 0;
}
