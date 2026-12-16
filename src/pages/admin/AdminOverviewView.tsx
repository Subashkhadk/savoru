import { useState, useEffect } from 'react';
import {
  Users,
  Sparkles,
  AlertTriangle,
  RefreshCw,
  TrendingUp,
  Clock,
  ShieldAlert,
  Crown,
  Coins,
  Image as ImageIcon,
  Heart,
  Flag,
  UserCheck,
  UserX,
  BarChart3,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Link } from 'react-router-dom';
import { adminApi } from '../../services/adminApi';

export default function AdminOverviewView() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingUserId, setProcessingUserId] = useState<string | null>(null);

  const fetchOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getOverview();
      setData(res.data);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load system overview metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, []);

  const handleQuickApprove = async (id: string) => {
    setProcessingUserId(id);
    try {
      await adminApi.approveUser(id);
      await fetchOverview();
    } finally {
      setProcessingUserId(null);
    }
  };

  const handleQuickReject = async (id: string) => {
    setProcessingUserId(id);
    try {
      await adminApi.rejectUser(id, 'Declined from dashboard overview');
      await fetchOverview();
    } finally {
      setProcessingUserId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 bg-[#1f293d] rounded-2xl border border-gray-800" />
          ))}
        </div>
        <div className="h-72 bg-[#1f293d] rounded-2xl border border-gray-800" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8 text-center bg-red-950/30 border border-red-800/60 rounded-2xl">
        <AlertTriangle className="mx-auto text-red-400 mb-3" size={36} />
        <h3 className="text-lg font-bold text-red-200">System Telemetry Error</h3>
        <p className="text-xs text-red-300 mt-1 mb-4">{error}</p>
        <button
          onClick={fetchOverview}
          className="px-4 py-2 bg-red-700 hover:bg-red-600 text-white text-xs font-bold rounded-xl transition"
        >
          Retry Telemetry Query
        </button>
      </div>
    );
  }

  const { metrics, chartData, pendingUsers = [], recentAiLogs = [], recentAuditLogs = [] } = data;

  return (
    <div className="space-y-6">
      {metrics.maintenanceMode && (
        <div className="p-4 bg-amber-950/80 border border-amber-600/70 rounded-2xl flex items-center justify-between text-amber-200">
          <div className="flex items-center gap-3">
            <ShieldAlert size={20} className="text-amber-400 flex-shrink-0" />
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-amber-300">
                Platform Under Maintenance Mode
              </h4>
              <p className="text-xs text-amber-200/90 font-light">
                Public access is restricted. Only administrators can access the platform.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Pending Registrations Quick Queue */}
      {pendingUsers.length > 0 && (
        <div className="p-5 bg-amber-950/25 border border-amber-500/40 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock size={18} className="text-amber-400" />
              <h3 className="text-sm font-black text-amber-300">
                Pending User Registrations ({metrics.pendingRegistrations})
              </h3>
            </div>
            <span className="text-[11px] text-amber-200/80">1-Click Review</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingUsers.map((u: any) => (
              <div
                key={u.id}
                className="p-3 rounded-xl bg-[#0f172a] border border-gray-800 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <img src={u.avatar} alt={u.username} className="w-9 h-9 rounded-full object-cover flex-shrink-0" />
                  <div className="min-w-0 text-xs">
                    <div className="font-bold text-white truncate">
                      {u.name || u.username} <span className="text-gray-400">@{u.username}</span>
                    </div>
                    <div className="text-[11px] text-gray-400 truncate">
                      {u.email} • {u.country || 'Global'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    disabled={processingUserId === u.id}
                    onClick={() => handleQuickApprove(u.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1"
                  >
                    <UserCheck size={12} /> Approve
                  </button>
                  <button
                    disabled={processingUserId === u.id}
                    onClick={() => handleQuickReject(u.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-red-600/80 hover:bg-red-600 text-white text-[11px] font-bold flex items-center gap-1"
                  >
                    <UserX size={12} /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Primary KPI Grid (8 Platform Metrics) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 bg-[#161f30] border border-gray-800/80 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400">Users & Approvals</span>
            <Users size={18} className="text-blue-400" />
          </div>
          <div className="text-3xl font-black text-white">{metrics.totalUsers}</div>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-gray-400">
            <span className="text-emerald-400 font-semibold">{metrics.activeUsers} active</span>
            <span>•</span>
            <span className="text-amber-300 font-semibold">{metrics.pendingRegistrations} pending</span>
            <span>•</span>
            <Link to="/admin/dashboard?tab=users&sub=deleted" className="text-red-400 hover:underline font-semibold">
              {metrics.deletedUsers ?? 0} in trash
            </Link>
          </div>
        </div>

        <div className="p-5 bg-[#161f30] border border-gray-800/80 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400">Posts & Media</span>
            <ImageIcon size={18} className="text-purple-400" />
          </div>
          <div className="text-3xl font-black text-white">{metrics.totalPosts}</div>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-gray-400">
            <span className="text-emerald-400 font-semibold">{metrics.photoCount} photos</span>
            <span>•</span>
            <span className="text-amber-300 font-semibold">{metrics.videoCount} videos</span>
            <span>•</span>
            <Link to="/admin/dashboard?tab=moderation&sub=deleted" className="text-red-400 hover:underline font-semibold">
              {metrics.deletedPosts ?? 0} deleted
            </Link>
          </div>
        </div>

        <div className="p-5 bg-[#161f30] border border-gray-800/80 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400">Engagement & Reports</span>
            <Heart size={18} className="text-rose-400" />
          </div>
          <div className="text-3xl font-black text-white">{metrics.totalLikes} likes</div>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-gray-400">
            <span className="text-cyan-300 font-semibold">{metrics.totalComments} comments</span>
            <span>•</span>
            <span className={metrics.openReports > 0 ? 'text-red-400 font-bold flex items-center gap-1' : 'text-gray-400'}>
              <Flag size={10} /> {metrics.openReports} open reports
            </span>
          </div>
        </div>

        <div className="p-5 bg-[#161f30] border border-gray-800/80 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400">Premium & Points</span>
            <Crown size={18} className="text-amber-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white tabular-nums whitespace-nowrap">¥{(metrics.totalRevenueJpy || 0).toLocaleString()}</div>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-gray-400">
            <span className="text-amber-300 font-semibold">{metrics.monthlyPremiumUsers} monthly</span>
            <span>•</span>
            <span className="text-emerald-400 font-semibold">{metrics.yearlyPremiumUsers} yearly</span>
            <span>•</span>
            <span className="text-cyan-300 flex items-center gap-1">
              <Coins size={10} /> {metrics.totalPointsEarned} earned
            </span>
          </div>
        </div>
      </div>

      {/* 7-Day Traffic Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 bg-[#161f30] border border-gray-800/80 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <TrendingUp size={16} className="text-emerald-400" />
                <span>AI Inquiries (7-Day Trend)</span>
              </h3>
              <p className="text-xs text-gray-400">
                {metrics.totalAiRequests} requests • {metrics.avgLatencyMs}ms avg latency
              </p>
            </div>
            <button onClick={fetchOverview} className="p-1.5 text-gray-400 hover:text-white rounded-lg hover:bg-gray-800">
              <RefreshCw size={14} />
            </button>
          </div>

          <div className="w-full h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                <defs>
                  <linearGradient id="aiGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} tickLine={false} />
                <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }}
                />
                <Area type="monotone" dataKey="aiRequests" stroke="#10b981" strokeWidth={2} fillOpacity={1} fill="url(#aiGradient)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 bg-[#161f30] border border-gray-800/80 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <BarChart3 size={16} className="text-amber-400" />
                <span>New Posts & User Registrations</span>
              </h3>
              <p className="text-xs text-gray-400">7-day community publishing & onboarding growth</p>
            </div>
          </div>

          <div className="w-full h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} tickLine={false} />
                <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }}
                />
                <Bar dataKey="newPosts" fill="#f59e0b" radius={[4, 4, 0, 0]} name="New Posts" />
                <Bar dataKey="newUsers" fill="#3b82f6" radius={[4, 4, 0, 0]} name="New Users" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent AI & Audit Streams */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 bg-[#161f30] border border-gray-800/80 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-300 flex items-center gap-1.5">
              <Sparkles size={13} className="text-emerald-400" /> Recent AI Query Log
            </h3>
            <span className="text-[11px] text-gray-400">Live stream</span>
          </div>

          <div className="space-y-2">
            {recentAiLogs.length === 0 ? (
              <p className="text-xs text-gray-500 py-6 text-center">No AI queries recorded yet.</p>
            ) : (
              recentAiLogs.map((log: any) => (
                <div key={log.id} className="p-3 bg-[#0f172a] rounded-xl border border-gray-800/60 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-gray-200 truncate">"{log.promptSnippet}"</p>
                    <div className="flex items-center gap-2 mt-1 text-[11px] text-gray-400">
                      <span>{log.model}</span>
                      <span>•</span>
                      <span>{log.latencyMs}ms</span>
                      <span>•</span>
                      <span>{log.tokensUsed} tokens</span>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      log.status === 'success'
                        ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                        : 'bg-red-950 text-red-400 border border-red-500/30'
                    }`}
                  >
                    {log.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="p-5 bg-[#161f30] border border-gray-800/80 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-300">Administrative Audit Trail</h3>
            <span className="text-[11px] text-gray-400">Audited changes</span>
          </div>

          <div className="space-y-2">
            {recentAuditLogs.length === 0 ? (
              <p className="text-xs text-gray-500 py-6 text-center">No audit records logged yet.</p>
            ) : (
              recentAuditLogs.map((audit: any) => (
                <div key={audit.id} className="p-3 bg-[#0f172a] rounded-xl border border-gray-800/60 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-amber-400">{audit.action}</span>
                      <span className="text-[10px] text-gray-400">by @{audit.adminUsername}</span>
                    </div>
                    <p className="text-[11px] text-gray-300 mt-1 line-clamp-1">{audit.details}</p>
                  </div>
                  <span className="text-[10px] text-gray-500 flex items-center gap-1 flex-shrink-0">
                    <Clock size={10} />
                    {new Date(audit.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
