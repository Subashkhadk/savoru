import { useState, useEffect } from 'react';
import {
  Sliders,
  Save,
  CheckCircle,
  AlertTriangle,
  Cpu,
  Clock,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Activity,
  Wifi,
  WifiOff,
  Loader2,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';

interface AdminAiDiagnostics {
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
  cooldownReason: string | null;
  lastSuccessfulAt: string | null;
  lastErrorAt: string | null;
  lastErrorCategory: string | null;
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

export default function AdminAiView() {
  const [config, setConfig] = useState({
    defaultModel: 'gemini-4-hydrogen',
    temperature: 0.7,
    maxOutputTokens: 2048,
    systemPrompt: '',
    dailyAiLimitPerUser: 50,
  });
  const [hasApiKey, setHasApiKey] = useState(false);
  const [diagnostics, setDiagnostics] = useState<AdminAiDiagnostics | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeNotice, setProbeNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);

  // AI Logs State
  const [logs, setLogs] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [statusFilter, setStatusFilter] = useState('all');
  const [logsLoading, setLogsLoading] = useState(true);

  const fetchConfigAndStatus = async () => {
    setConfigLoading(true);
    try {
      const res = await adminApi.getAiConfig();
      setConfig(res.data.config);
      setHasApiKey(res.data.hasApiKey);
      if (res.data.diagnostics) {
        setDiagnostics(res.data.diagnostics);
      }
    } catch (err) {
      console.error('Failed to load AI config:', err);
    } finally {
      setConfigLoading(false);
    }
  };

  const refreshStatusOnly = async () => {
    try {
      const res = await adminApi.getAiStatus();
      if (res.data?.diagnostics) {
        setDiagnostics(res.data.diagnostics);
      }
    } catch (err) {
      console.error('Failed to refresh AI status:', err);
    }
  };

  const handleTestRecovery = async () => {
    setProbeLoading(true);
    setProbeNotice(null);
    try {
      const res = await adminApi.testAiRecovery();
      const ok = Boolean(res.data?.ok);
      if (res.data?.diagnostics) {
        setDiagnostics(res.data.diagnostics);
      }
      setProbeNotice(
        ok
          ? {
              ok: true,
              text: `Live Gemini API connection verified (${res.data?.latencyMs || 0}ms). AI service is operational.`,
            }
          : {
              ok: false,
              text: `Gemini probe failed (${res.data?.diagnostics?.lastErrorCategory || 'ERROR'}). Credits/connectivity not yet restored.`,
            }
      );
      await fetchLogs(1);
    } catch (err: any) {
      setProbeNotice({
        ok: false,
        text: err.response?.data?.error || 'Could not complete live Gemini connection probe.',
      });
    } finally {
      setProbeLoading(false);
    }
  };

  const fetchLogs = async (page = 1) => {
    setLogsLoading(true);
    try {
      const res = await adminApi.getAiLogs({ page, limit: 15, status: statusFilter });
      setLogs(res.data.logs);
      setPagination(res.data.pagination);
    } catch (err) {
      console.error('Failed to load AI logs:', err);
    } finally {
      setLogsLoading(false);
    }
  };

  useEffect(() => {
    fetchConfigAndStatus();
  }, []);

  useEffect(() => {
    fetchLogs(1);
  }, [statusFilter]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveLoading(true);
    setSaveSuccess(false);

    try {
      await adminApi.updateAiConfig(config);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
      await refreshStatusOnly();
    } catch (err: any) {
      console.error(err);
    } finally {
      setSaveLoading(false);
    }
  };

  const formatTs = (iso?: string | null) => {
    if (!iso) return 'Never';
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return iso;
    }
  };

  const serviceBadgeClass =
    diagnostics?.serviceStatus === 'operational'
      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
      : diagnostics?.serviceStatus === 'unconfigured'
      ? 'bg-slate-800 text-slate-300 border-slate-600'
      : 'bg-amber-950/80 text-amber-300 border-amber-500/40';

  const connectionBadgeClass =
    diagnostics?.connectionStatus === 'healthy'
      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
      : diagnostics?.connectionStatus === 'degraded'
      ? 'bg-amber-950/80 text-amber-300 border-amber-500/40'
      : diagnostics?.connectionStatus === 'unavailable'
      ? 'bg-rose-950/80 text-rose-300 border-rose-500/40'
      : 'bg-slate-800 text-slate-300 border-slate-600';

  return (
    <div className="space-y-6">
      {/* Top AI Security & Engine Overview */}
      <div className="p-5 bg-gradient-to-r from-[#14232c] to-[#121c2c] border border-cyan-800/40 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <Cpu size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-white">SAVORU Generative Intelligence Engine</h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-cyan-950 text-cyan-300 border border-cyan-500/40">
                Google GenAI SDK
              </span>
            </div>
            <p className="text-xs text-cyan-200/80">
              Active Server-Side Model: <code className="text-cyan-300 font-bold">{config.defaultModel}</code>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#09111c] border border-cyan-700/50 text-cyan-300 font-medium">
            <ShieldCheck size={14} className="text-emerald-400" />
            <span>API Keys Secure on Server</span>
          </div>
          <span
            className={`text-[11px] px-2.5 py-1.5 rounded-xl border font-bold ${
              hasApiKey
                ? 'bg-emerald-950/80 text-emerald-400 border-emerald-500/30'
                : 'bg-rose-950/80 text-rose-400 border-rose-500/30'
            }`}
          >
            {hasApiKey ? 'Key Configured' : 'Missing API Key'}
          </span>
        </div>
      </div>

      {/* Admin-Only AI Service Status & Recovery Diagnostics */}
      <div className="p-5 sm:p-6 bg-[#161f30] border border-gray-800 rounded-2xl shadow-lg space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-800 pb-4">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Activity size={16} className="text-emerald-400" />
              <span>AI Service Status & Admin Diagnostics</span>
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Restricted to administrators. End users never see internal billing, quota, or key errors.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={refreshStatusOnly}
              disabled={probeLoading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-700 hover:bg-gray-800 text-xs font-semibold text-gray-300 transition"
            >
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleTestRecovery}
              disabled={probeLoading}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition disabled:opacity-50"
            >
              {probeLoading ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Wifi size={13} />
              )}
              <span>{probeLoading ? 'Testing Connection...' : 'Test Gemini Connection & Recovery'}</span>
            </button>
          </div>
        </div>

        {probeNotice && (
          <div
            className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
              probeNotice.ok
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
            }`}
          >
            {probeNotice.ok ? <CheckCircle size={15} /> : <AlertTriangle size={15} />}
            <span>{probeNotice.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-[#0f172a] border border-gray-800 space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
              AI Service Status
            </span>
            <div>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold capitalize ${serviceBadgeClass}`}>
                {diagnostics?.serviceStatus === 'operational' ? <Wifi size={12} /> : <WifiOff size={12} />}
                {(diagnostics?.serviceStatus || 'untested').replace(/_/g, ' ')}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#0f172a] border border-gray-800 space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
              Gemini API Connection
            </span>
            <div>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold capitalize ${connectionBadgeClass}`}>
                {diagnostics?.connectionStatus || 'untested'}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#0f172a] border border-gray-800 space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
              Recovery Status
            </span>
            <p className="text-xs font-bold text-white capitalize">
              {(diagnostics?.recoveryStatus || 'untested').replace(/_/g, ' ')}
            </p>
            <p className="text-[10px] text-gray-400">
              {diagnostics?.cooldownActive
                ? `Circuit breaker until ${new Date(diagnostics.cooldownUntil || '').toLocaleTimeString()}`
                : 'Live probes allowed'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#0f172a] border border-gray-800 space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
              Error Category
            </span>
            <p className="text-xs font-mono font-bold text-amber-300">
              {diagnostics?.lastErrorCategory || 'NONE'}
              {diagnostics?.lastErrorHttpStatus ? ` (${diagnostics.lastErrorHttpStatus})` : ''}
            </p>
            <p className="text-[10px] text-gray-400">
              Fallback provider:{' '}
              {diagnostics?.configuredFallbackProvider?.configured
                ? diagnostics.configuredFallbackProvider.providerName
                : 'Not configured'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#0f172a]/70 border border-gray-800/80">
            <span className="text-[11px] text-gray-500 block">Last Successful AI Request</span>
            <span className="text-gray-200 font-semibold">{formatTs(diagnostics?.lastSuccessfulAt)}</span>
          </div>
          <div className="p-3 rounded-xl bg-[#0f172a]/70 border border-gray-800/80">
            <span className="text-[11px] text-gray-500 block">Last Error Timestamp</span>
            <span className="text-gray-200 font-semibold">{formatTs(diagnostics?.lastErrorAt)}</span>
          </div>
          <div className="p-3 rounded-xl bg-[#0f172a]/70 border border-gray-800/80">
            <span className="text-[11px] text-gray-500 block">Runtime Request Counters</span>
            <span className="text-gray-200 font-semibold font-mono">
              {diagnostics?.stats.successCount ?? 0} ok / {diagnostics?.stats.errorCount ?? 0} err /{' '}
              {diagnostics?.stats.cacheHits ?? 0} cached
            </span>
          </div>
        </div>

        {diagnostics?.lastErrorSummary && (
          <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/30 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-rose-300">
              <AlertTriangle size={14} />
              <span>Latest Upstream / Billing / Quota Diagnostic (Admin Only)</span>
            </div>
            <p className="text-xs font-mono text-rose-200/90 break-words">
              {diagnostics.lastErrorSummary}
            </p>
          </div>
        )}
      </div>

      {/* Configuration Form */}
      <form onSubmit={handleSaveConfig} className="p-6 bg-[#161f30] border border-gray-800 rounded-2xl shadow-lg space-y-5">
        <div className="flex items-center justify-between border-b border-gray-800 pb-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Sliders size={16} className="text-cyan-400" />
            <span>Model Hyperparameters & System Instructions</span>
          </h3>

          <div className="flex items-center gap-2">
            {saveSuccess && (
              <span className="text-xs text-emerald-400 flex items-center gap-1 font-bold animate-fadeIn">
                <CheckCircle size={14} /> Saved Live
              </span>
            )}
            <button
              type="submit"
              disabled={saveLoading || configLoading}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-50"
            >
              <Save size={14} />
              <span>{saveLoading ? 'Applying...' : 'Apply Live AI Settings'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Model Selector */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 mb-1.5">
              Production Model Selection
            </label>
            <select
              value={config.defaultModel}
              onChange={(e) => setConfig({ ...config, defaultModel: e.target.value })}
              className="w-full px-3 py-2.5 bg-[#0f172a] border border-gray-700 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-500"
            >
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (Universal Multilingual Default)</option>
              <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (High Speed / Low Latency)</option>
              <option value="gemini-4-neon">gemini-4-neon (Complex Reasoning & Coding)</option>
              <option value="gemini-4-argon">gemini-4-argon (Advanced Reasoning)</option>
            </select>
          </div>

          {/* Temperature Slider */}
          <div>
            <div className="flex justify-between items-center text-xs font-semibold text-gray-300 mb-1.5">
              <span>Creativity / Temperature</span>
              <span className="text-cyan-400 font-bold">{config.temperature}</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={config.temperature}
              onChange={(e) => setConfig({ ...config, temperature: parseFloat(e.target.value) })}
              className="w-full accent-cyan-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-gray-500 mt-1">
              <span>0.0 (Precise recipes)</span>
              <span>1.0 (Creative discovery)</span>
            </div>
          </div>

          {/* Daily Request Limit */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 mb-1.5">
              Per-User Daily Quota Limit
            </label>
            <input
              type="number"
              min="5"
              max="500"
              value={config.dailyAiLimitPerUser}
              onChange={(e) => setConfig({ ...config, dailyAiLimitPerUser: parseInt(e.target.value) || 50 })}
              className="w-full px-3 py-2.5 bg-[#0f172a] border border-gray-700 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-500"
            />
            <span className="text-[10px] text-gray-500 mt-1 block">Protects against abusive token draining</span>
          </div>
        </div>

        {/* System Prompt Textarea */}
        <div>
          <label className="block text-xs font-semibold text-gray-300 mb-1.5">
            SAVORU AI Core System Prompt & Tone Instructions
          </label>
          <textarea
            rows={5}
            value={config.systemPrompt}
            onChange={(e) => setConfig({ ...config, systemPrompt: e.target.value })}
            placeholder="System instruction sent with every AI call..."
            className="w-full p-3 bg-[#0f172a] border border-gray-700 rounded-xl text-xs text-gray-200 font-mono leading-relaxed focus:outline-none focus:border-cyan-500"
          />
        </div>
      </form>

      {/* AI Telemetry & Usage Logs Table */}
      <div className="bg-[#161f30] border border-gray-800 rounded-2xl shadow-lg overflow-hidden">
        <div className="p-4 border-b border-gray-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Clock size={16} className="text-amber-400" />
              <span>Real-Time Request & Latency Log</span>
            </h3>
            <p className="text-xs text-gray-400">Auditable trace of model execution, token counts, and error categories</p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 bg-[#0f172a] border border-gray-700 rounded-xl text-xs text-white"
            >
              <option value="all">All Request Statuses</option>
              <option value="success">Success Only</option>
              <option value="error">Errors Only</option>
            </select>

            <button onClick={() => fetchLogs(1)} className="p-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 text-gray-300">
              <RefreshCw size={14} />
            </button>
          </div>
        </div>

        {logsLoading ? (
          <div className="p-12 text-center text-xs text-gray-400">Loading AI telemetry...</div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center text-xs text-gray-500">No AI requests logged in database.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-gray-800 bg-[#0f172a] text-gray-400 text-[11px] uppercase tracking-wider font-semibold">
                  <th className="py-3 px-4">Query Snippet</th>
                  <th className="py-3 px-4">Model</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Latency</th>
                  <th className="py-3 px-4">Tokens & Cost</th>
                  <th className="py-3 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60 font-mono">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-800/20 transition text-[11px]">
                    <td className="py-3 px-4 max-w-xs font-sans">
                      <p className="text-gray-200 font-medium truncate">"{log.promptSnippet}"</p>
                      {log.errorMessage && (
                        <span className="text-[10px] text-red-400 block mt-0.5 truncate">{log.errorMessage}</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-cyan-300 font-semibold">{log.model}</td>

                    <td className="py-3 px-4 font-sans">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          log.status === 'success'
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                            : 'bg-red-950 text-red-400 border border-red-500/30'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-gray-300">{log.latencyMs}ms</td>

                    <td className="py-3 px-4 text-gray-300">
                      <div>{log.tokensUsed} tokens</div>
                      <div className="text-[10px] text-gray-500">${log.estimatedCostUsd}</div>
                    </td>

                    <td className="py-3 px-4 text-gray-400 font-sans text-[11px]">
                      {new Date(log.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="p-3 bg-[#0f172a] border-t border-gray-800 flex items-center justify-between text-xs text-gray-400">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} queries)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => fetchLogs(pagination.page - 1)}
              disabled={pagination.page <= 1}
              className="p-1 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={() => fetchLogs(pagination.page + 1)}
              disabled={pagination.page >= pagination.totalPages}
              className="p-1 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
