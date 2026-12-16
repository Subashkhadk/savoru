import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  RotateCcw,
  Trash2,
  X,
  AlertTriangle,
  CheckCircle2,
  Globe,
  Coins,
  Crown,
  Image as ImageIcon,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';

interface Props {
  onCountChange?: (count: number) => void;
}

export default function AdminDeletedAccountsView({ onCountChange }: Props) {
  const [users, setUsers] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals
  const [detailsModal, setDetailsModal] = useState<{
    user: any;
    posts: any[];
    tab: 'details' | 'posts';
  } | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<any | null>(null);
  const [permDeleteTarget, setPermDeleteTarget] = useState<any | null>(null);

  const showMsg = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner((prev) => (prev?.text === text ? null : prev)), 5000);
  };

  const fetchDeletedUsers = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const res = await adminApi.getDeletedUsers({
          page,
          limit: 15,
          query: query.trim() || undefined,
        });
        setUsers(res.data.users || []);
        const pag = res.data.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 };
        setPagination(pag);
        if (onCountChange && !query.trim()) {
          onCountChange(pag.total);
        }
      } catch (err: any) {
        showMsg('error', err.response?.data?.error || 'Failed to load deleted accounts.');
      } finally {
        setLoading(false);
      }
    },
    [query, onCountChange]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDeletedUsers(1);
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchDeletedUsers]);

  const openDetails = async (user: any, initialTab: 'details' | 'posts') => {
    setDetailsLoading(true);
    setDetailsModal({ user, posts: [], tab: initialTab });
    try {
      const res = await adminApi.getDeletedUserDetails(user.id);
      setDetailsModal({
        user: res.data.user || user,
        posts: res.data.posts || [],
        tab: initialTab,
      });
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to load account details.');
      setDetailsModal(null);
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleRestoreAccount = async () => {
    if (!restoreTarget) return;
    setBusyId(restoreTarget.id);
    try {
      const res = await adminApi.restoreUser(restoreTarget.id);
      const kept = res.data?.keptDeletedPostsCount ?? 0;
      showMsg(
        'success',
        `${res.data?.message || `Restored @${restoreTarget.username}.`}${
          kept > 0 ? ` (${kept} individually deleted post(s) remain in Deleted Posts.)` : ''
        }`
      );
      setRestoreTarget(null);
      await fetchDeletedUsers(pagination.page);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to restore account.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePermanentDeleteAccount = async () => {
    if (!permDeleteTarget) return;
    setBusyId(permDeleteTarget.id);
    try {
      const res = await adminApi.permanentlyDeleteUser(permDeleteTarget.id);
      showMsg(
        'success',
        res.data?.message || `Permanently deleted @${permDeleteTarget.username}.`
      );
      setPermDeleteTarget(null);
      await fetchDeletedUsers(pagination.page);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to permanently delete account.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {banner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center justify-between gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-600/50 text-emerald-200'
              : 'bg-red-950/60 border-red-600/50 text-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Search Bar */}
      <div className="p-3 bg-[#161f30] border border-gray-800 rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search deleted user ID, @username, name, or email..."
            className="w-full pl-9 pr-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500"
          />
        </div>
        <button
          type="button"
          onClick={() => fetchDeletedUsers(pagination.page)}
          className="px-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-gray-300 hover:text-white flex items-center justify-center gap-1.5"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Deleted Accounts Table */}
      <div className="bg-[#161f30] border border-gray-800 rounded-2xl overflow-hidden shadow-lg">
        {loading ? (
          <div className="p-12 text-center text-xs text-gray-400">Loading deleted accounts...</div>
        ) : users.length === 0 ? (
          <div className="p-12 text-center text-xs text-gray-500 space-y-1">
            <p className="font-semibold text-gray-400">Deleted Accounts trash is empty.</p>
            <p className="text-[11px]">
              Soft-deleted accounts are locked out immediately and held here until restored or permanently deleted.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-gray-800 bg-[#0f172a] text-gray-400 text-[11px] uppercase tracking-wider font-semibold">
                  <th className="py-3 px-4">Account & ID</th>
                  <th className="py-3 px-3">Dates</th>
                  <th className="py-3 px-3">Posts</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {users.map((u) => {
                  const totalPosts = u.totalAllPostsCount ?? u.deletedPostsCount ?? 0;
                  const isBusy = busyId === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-gray-800/20 transition">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={u.avatar || `https://i.pravatar.cc/150?u=${u.username}`}
                            alt={u.username}
                            className="w-9 h-9 rounded-full object-cover border border-gray-700 flex-shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-white truncate">{u.name || u.username}</span>
                              <span className="text-gray-400 text-[11px]">@{u.username}</span>
                            </div>
                            <span className="text-gray-400 text-[11px] block truncate">{u.email}</span>
                            <span className="text-[10px] font-mono text-gray-500 block truncate">ID: {u.id}</span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-[11px] text-gray-400">
                        <div>Created: {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}</div>
                        <div className="text-red-300">
                          Deleted: {u.deletedAt ? new Date(u.deletedAt).toLocaleString() : '—'}
                        </div>
                        {u.deletedBy && (
                          <div className="text-[10px] text-gray-500">by @{u.deletedBy}</div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-[11px]">
                        <div className="font-bold text-white">{totalPosts} total posts</div>
                        <div className="text-[10px] text-gray-400">
                          {u.accountCascadePostsCount ?? 0} account • {u.individuallyDeletedPostsCount ?? 0} post-only
                        </div>
                      </td>

                      <td className="py-3.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-red-950 text-red-300 border border-red-500/40 text-[10px] font-bold uppercase">
                          {u.status || 'deleted'}
                        </span>
                        {u.preDeleteStatus && (
                          <div className="text-[10px] text-gray-500 mt-0.5">was {u.preDeleteStatus}</div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetails(u, 'details')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 text-gray-200 text-[11px] font-semibold"
                            title="View Account Details"
                          >
                            <Eye size={12} />
                            <span>Details</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openDetails(u, 'posts')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-500/40 bg-blue-950/30 hover:bg-blue-900/40 text-blue-300 text-[11px] font-semibold"
                            title="View All Deleted User Posts"
                          >
                            <FileText size={12} />
                            <span>Posts ({totalPosts})</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setRestoreTarget(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-300 text-[11px] font-bold"
                            title="Restore Account"
                          >
                            <RotateCcw size={12} />
                            <span>Restore</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPermDeleteTarget(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/40 bg-red-950/40 hover:bg-red-900/60 text-red-300 text-[11px] font-bold"
                            title="Permanently Delete Account"
                          >
                            <Trash2 size={12} />
                            <span>Delete Forever</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="p-4 bg-[#0f172a] border-t border-gray-800 flex items-center justify-between text-xs text-gray-400">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} deleted accounts)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => fetchDeletedUsers(pagination.page - 1)}
              disabled={pagination.page <= 1 || loading}
              className="p-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => fetchDeletedUsers(pagination.page + 1)}
              disabled={pagination.page >= pagination.totalPages || loading}
              className="p-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* VIEW DETAILS & ALL DELETED POSTS MODAL */}
      {detailsModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#161f30] border border-gray-700 rounded-3xl p-4 sm:p-6 max-w-2xl w-full text-white space-y-4 max-h-[90dvh] flex flex-col">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={detailsModal.user.avatar || `https://i.pravatar.cc/150?u=${detailsModal.user.username}`}
                  alt={detailsModal.user.username}
                  className="w-10 h-10 rounded-full object-cover border border-gray-600 flex-shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">
                    {detailsModal.user.name || detailsModal.user.username} (@{detailsModal.user.username})
                  </h3>
                  <p className="text-[11px] font-mono text-gray-400 truncate">ID: {detailsModal.user.id}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailsModal(null)}
                className="text-gray-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Sub-Tabs */}
            <div className="flex items-center gap-2 border-b border-gray-800 pb-3">
              <button
                type="button"
                onClick={() => setDetailsModal({ ...detailsModal, tab: 'details' })}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                  detailsModal.tab === 'details'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#0f172a] text-gray-400 hover:text-white'
                }`}
              >
                Account Details
              </button>
              <button
                type="button"
                onClick={() => setDetailsModal({ ...detailsModal, tab: 'posts' })}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                  detailsModal.tab === 'posts'
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#0f172a] text-gray-400 hover:text-white'
                }`}
              >
                All Deleted Posts ({detailsModal.posts.length})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto pr-1">
              {detailsLoading ? (
                <div className="py-12 text-center text-xs text-gray-400">Loading account archive...</div>
              ) : detailsModal.tab === 'details' ? (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 bg-[#0f172a] rounded-xl border border-gray-800">
                      <span className="text-[10px] uppercase text-gray-500 block">Email (Admin Only)</span>
                      <span className="font-semibold text-white">{detailsModal.user.email}</span>
                    </div>
                    <div className="p-3 bg-[#0f172a] rounded-xl border border-gray-800">
                      <span className="text-[10px] uppercase text-gray-500 block">Role / Pre-Delete Status</span>
                      <span className="font-semibold text-amber-300 uppercase">
                        {detailsModal.user.role} • {detailsModal.user.preDeleteStatus || 'approved'}
                      </span>
                    </div>
                    <div className="p-3 bg-[#0f172a] rounded-xl border border-gray-800">
                      <span className="text-[10px] uppercase text-gray-500 block">Location</span>
                      <span className="flex items-center gap-1.5 text-gray-200">
                        <Globe size={12} />
                        {[detailsModal.user.city, detailsModal.user.country].filter(Boolean).join(', ') || 'Not set'}
                      </span>
                    </div>
                    <div className="p-3 bg-[#0f172a] rounded-xl border border-gray-800">
                      <span className="text-[10px] uppercase text-gray-500 block">Subscription & Points</span>
                      <div className="flex items-center gap-3 mt-0.5">
                        <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                          <Crown size={12} />
                          {detailsModal.user.isPremium ? detailsModal.user.subscription?.plan || 'Premium' : 'Free'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-cyan-300 font-semibold">
                          <Coins size={12} />
                          {(detailsModal.user.availablePoints ?? detailsModal.user.rewardPoints ?? 0).toLocaleString()} pts
                        </span>
                      </div>
                    </div>
                    <div className="p-3 bg-[#0f172a] rounded-xl border border-gray-800">
                      <span className="text-[10px] uppercase text-gray-500 block">Created Date</span>
                      <span>
                        {detailsModal.user.createdAt
                          ? new Date(detailsModal.user.createdAt).toLocaleString()
                          : '—'}
                      </span>
                    </div>
                    <div className="p-3 bg-[#0f172a] rounded-xl border border-gray-800">
                      <span className="text-[10px] uppercase text-gray-500 block">Deleted Date & By</span>
                      <span className="text-red-300">
                        {detailsModal.user.deletedAt
                          ? new Date(detailsModal.user.deletedAt).toLocaleString()
                          : '—'}
                        {detailsModal.user.deletedBy ? ` (by @${detailsModal.user.deletedBy})` : ''}
                      </span>
                    </div>
                  </div>
                  <div className="p-3 bg-[#0f172a] rounded-xl border border-gray-800">
                    <span className="text-[10px] uppercase text-gray-500 block mb-1">Bio</span>
                    <p className="text-gray-300">{detailsModal.user.bio || 'No bio provided.'}</p>
                  </div>
                </div>
              ) : detailsModal.posts.length === 0 ? (
                <div className="py-12 text-center text-xs text-gray-400">
                  This user did not have any posts.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {detailsModal.posts.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 bg-[#0f172a] border border-gray-800 rounded-2xl flex items-center gap-3 text-xs"
                    >
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-800 border border-gray-700 flex-shrink-0 flex items-center justify-center">
                        {p.image ? (
                          <img src={p.image} alt={p.dish} className="w-full h-full object-cover" />
                        ) : (
                          <ImageIcon size={16} className="text-gray-500" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-white">{p.dish}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                              p.deletedScope === 'post'
                                ? 'bg-red-950 text-red-300 border border-red-500/40'
                                : 'bg-amber-950 text-amber-300 border border-amber-500/40'
                            }`}
                          >
                            {p.deletedScope === 'post' ? 'Individually Deleted' : 'Account Cascade'}
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-400 line-clamp-1">{p.description}</p>
                        <p className="text-[10px] font-mono text-gray-500">
                          Post ID: {p.id} • {p.category} • {new Date(p.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-gray-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = detailsModal.user;
                  setDetailsModal(null);
                  setRestoreTarget(target);
                }}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <RotateCcw size={13} />
                <span>Restore Account</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailsModal(null)}
                className="px-3.5 py-2 rounded-xl border border-gray-700 text-xs text-gray-300 hover:bg-gray-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RESTORE ACCOUNT CONFIRMATION */}
      {restoreTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#161f30] border border-emerald-600/60 rounded-3xl p-6 max-w-md w-full text-white space-y-4">
            <h3 className="text-sm font-bold text-emerald-300">
              Restore Account @{restoreTarget.username}?
            </h3>
            <p className="text-xs text-gray-300 leading-relaxed">
              This will restore <strong>@{restoreTarget.username}</strong> (ID:{' '}
              <span className="font-mono">{restoreTarget.id}</span>) with original profile data and{' '}
              <strong>{restoreTarget.accountCascadePostsCount ?? 0}</strong> account-cascade post(s).
              {(restoreTarget.individuallyDeletedPostsCount ?? 0) > 0 && (
                <>
                  {' '}
                  Note: <strong>{restoreTarget.individuallyDeletedPostsCount}</strong> post(s) that were
                  individually deleted earlier will remain in <strong>Deleted Posts</strong>.
                </>
              )}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === restoreTarget.id}
                onClick={handleRestoreAccount}
                className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs"
              >
                {busyId === restoreTarget.id ? 'Restoring...' : 'Confirm Restore'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PERMANENTLY DELETE ACCOUNT CONFIRMATION */}
      {permDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#161f30] border border-red-600/60 rounded-3xl p-6 max-w-md w-full text-white space-y-4">
            <div className="flex items-center gap-2 text-red-400">
              <AlertTriangle size={18} />
              <h3 className="text-sm font-bold">Permanently Delete Account?</h3>
            </div>
            <p className="text-xs text-gray-300 leading-relaxed">
              This action is <strong>irreversible</strong>. Permanently delete{' '}
              <strong>@{permDeleteTarget.username}</strong> ({permDeleteTarget.email}) and all{' '}
              <strong>{permDeleteTarget.totalAllPostsCount ?? permDeleteTarget.deletedPostsCount ?? 0}</strong>{' '}
              associated post(s), comments, likes, follows, meal plans, and unused local media?
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPermDeleteTarget(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === permDeleteTarget.id}
                onClick={handlePermanentDeleteAccount}
                className="flex-1 py-2 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl text-xs"
              >
                {busyId === permDeleteTarget.id ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
