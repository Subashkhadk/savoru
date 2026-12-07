import { useState, useEffect } from 'react';
import {
  ShieldAlert,
  Search,
  Filter,
  Clock,
  User,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  FileText
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';

export default function AdminLogsView() {
  const [logs, setLogs] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [actionFilter, setActionFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const fetchAuditLogs = async (page = 1) => {
    setLoading(true);
    try {
      const res = await adminApi.getAuditLogs({ page, limit: 15, action: actionFilter });
      setLogs(res.data.logs);
      setPagination(res.data.pagination);
    } catch (err) {
      console.error('Failed to load audit logs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAuditLogs(1);
  }, [actionFilter]);

  const getActionBadgeColor = (action: string) => {
    if (action.includes('SUSPEND') || action.includes('DELETE') || action.includes('DENIED')) {
      return 'bg-red-950 text-red-400 border-red-500/30';
    }
    if (action.includes('PROMOT') || action.includes('ADMIN')) {
      return 'bg-amber-950 text-amber-300 border-amber-500/30';
    }
    if (action.includes('SETTINGS') || action.includes('AI_')) {
      return 'bg-cyan-950 text-cyan-300 border-cyan-500/30';
    }
    return 'bg-emerald-950 text-emerald-400 border-emerald-500/30';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <ShieldAlert size={20} className="text-amber-400" />
            <span>Immutable Administrative Audit Log</span>
          </h2>
          <p className="text-xs text-gray-400">
            Cryptographically timestamped record of administrative operations, security events, and role updates
          </p>
        </div>

        {/* Filter */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 bg-[#161f30] border border-gray-700/80 rounded-xl px-3 py-1.5 text-xs">
            <Filter size={12} className="text-gray-400" />
            <span className="text-gray-400">Action:</span>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="bg-transparent text-white focus:outline-none text-xs cursor-pointer font-medium"
            >
              <option value="ALL">All Actions</option>
              <option value="AUTH">Authentication Events</option>
              <option value="USER">User Operations</option>
              <option value="POST">Content Moderation</option>
              <option value="KUJI">Kuji Configurations</option>
              <option value="AI_CONFIG">AI Engine Changes</option>
              <option value="APP_SETTINGS">System Settings</option>
            </select>
          </div>

          <button onClick={() => fetchAuditLogs(1)} className="p-2 rounded-xl bg-[#161f30] border border-gray-700 hover:bg-gray-800 text-gray-300">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#161f30] border border-gray-800 rounded-2xl shadow-lg overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-gray-400">Loading audit records...</div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center text-xs text-gray-500">No audit records logged for this filter.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-gray-800 bg-[#0f172a] text-gray-400 text-[11px] uppercase tracking-wider font-semibold">
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Admin Operator</th>
                  <th className="py-3 px-4">Details</th>
                  <th className="py-3 px-4">Target Type</th>
                  <th className="py-3 px-4">Timestamp & Origin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60 font-sans">
                {logs.map((item) => (
                  <tr key={item.id} className="hover:bg-gray-800/20 transition">
                    <td className="py-3 px-4">
                      <span className={`inline-block px-2.5 py-0.5 rounded text-[10px] font-bold uppercase border ${getActionBadgeColor(item.action)}`}>
                        {item.action}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-gray-200">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <User size={13} className="text-gray-400" />
                        <span>@{item.adminUsername}</span>
                      </div>
                    </td>

                    <td className="py-3 px-4 text-gray-300 max-w-md text-xs leading-relaxed">
                      {item.details}
                    </td>

                    <td className="py-3 px-4 text-gray-400 font-mono text-[11px]">
                      {item.targetType}
                      {item.targetId ? ` • #${item.targetId.slice(-6)}` : ''}
                    </td>

                    <td className="py-3 px-4 text-gray-400 text-[11px] whitespace-nowrap">
                      <div className="flex items-center gap-1 text-gray-300">
                        <Clock size={11} />
                        {new Date(item.timestamp).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </div>
                      {item.ipAddress && (
                        <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                          IP: {item.ipAddress}
                        </div>
                      )}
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
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} audit events)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => fetchAuditLogs(pagination.page - 1)}
              disabled={pagination.page <= 1}
              className="p-1 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={() => fetchAuditLogs(pagination.page + 1)}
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
