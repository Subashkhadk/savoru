import React, { useState, useEffect, useCallback } from 'react';
import {
  Trash2,
  RotateCcw,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Film,
  AlertTriangle,
  CheckCircle2,
  X,
  UserX,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';

interface Props {
  onCountChange?: (count: number) => void;
}

export default function AdminDeletedPostsView({ onCountChange }: Props) {
  const [posts, setPosts] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });
  const [query, setQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [permDeleteTarget, setPermDeleteTarget] = useState<any | null>(null);

  const showMsg = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner((prev) => (prev?.text === text ? null : prev)), 5000);
  };

  const fetchDeletedPosts = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const res = await adminApi.getDeletedPosts({
          page,
          limit: 12,
          query: query.trim() || undefined,
          scope: scopeFilter,
        });
        setPosts(res.data.posts || []);
        const pag = res.data.pagination || { page: 1, limit: 12, total: 0, totalPages: 1 };
        setPagination(pag);
        if (onCountChange && !query.trim() && scopeFilter === 'all') {
          onCountChange(pag.total);
        }
      } catch (err: any) {
        showMsg('error', err.response?.data?.error || 'Failed to load deleted posts.');
      } finally {
        setLoading(false);
      }
    },
    [query, scopeFilter, onCountChange]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDeletedPosts(1);
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchDeletedPosts]);

  const handleRestore = async (post: any) => {
    setBusyId(post.id);
    try {
      const res = await adminApi.restorePost(post.id);
      showMsg('success', res.data?.message || `Restored "${post.dish}".`);
      await fetchDeletedPosts(pagination.page);
    } catch (err: any) {
      showMsg(
        'error',
        err.response?.data?.error || 'Failed to restore post.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handlePermanentDelete = async () => {
    if (!permDeleteTarget) return;
    setBusyId(permDeleteTarget.id);
    try {
      const res = await adminApi.permanentlyDeletePost(permDeleteTarget.id);
      showMsg('success', res.data?.message || `Permanently deleted "${permDeleteTarget.dish}".`);
      setPermDeleteTarget(null);
      await fetchDeletedPosts(pagination.page);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to permanently delete post.');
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

      {/* Search & Scope Filter */}
      <div className="p-3 bg-[#161f30] border border-gray-800 rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search deleted post ID, dish, creator (@username), or city..."
            className="w-full pl-9 pr-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <select
          value={scopeFilter}
          onChange={(e) => setScopeFilter(e.target.value)}
          className="px-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-white focus:outline-none"
        >
          <option value="all">All Deletion Reasons</option>
          <option value="post">Deleted Post Only</option>
          <option value="account">Account Cascade Deleted</option>
        </select>

        <button
          type="button"
          onClick={() => fetchDeletedPosts(pagination.page)}
          className="px-3 py-2 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-gray-300 hover:text-white flex items-center justify-center gap-1.5"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Deleted Posts Table */}
      <div className="bg-[#161f30] border border-gray-800 rounded-2xl overflow-hidden shadow-lg">
        {loading ? (
          <div className="p-12 text-center text-xs text-gray-400">Loading deleted posts...</div>
        ) : posts.length === 0 ? (
          <div className="p-12 text-center text-xs text-gray-500 space-y-1">
            <p className="font-semibold text-gray-400">Deleted Posts trash is empty.</p>
            <p className="text-[11px]">
              Soft-deleted posts appear here and remain hidden from public feeds until restored or permanently deleted.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-gray-800 bg-[#0f172a] text-gray-400 text-[11px] uppercase tracking-wider font-semibold">
                  <th className="py-3 px-4">Post & ID</th>
                  <th className="py-3 px-4">Creator</th>
                  <th className="py-3 px-4">Deletion Info</th>
                  <th className="py-3 px-4">Original Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {posts.map((post) => {
                  const hasVideo =
                    Boolean(post.videoUrl) ||
                    (Array.isArray(post.media) && post.media.some((m: any) => m.mediaType === 'video'));
                  const isBusy = busyId === post.id;

                  return (
                    <tr key={post.id} className="hover:bg-gray-800/20 transition">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-gray-700 flex-shrink-0 bg-slate-900">
                            {post.image ? (
                              <img src={post.image} alt={post.dish} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-gray-500">
                                <ImageIcon size={16} />
                              </div>
                            )}
                            {hasVideo && (
                              <span className="absolute bottom-0.5 right-0.5 bg-black/80 text-white px-1 rounded text-[9px] font-bold flex items-center gap-0.5">
                                <Film size={9} />
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 max-w-xs">
                            <h4 className="font-bold text-white text-xs truncate">{post.dish}</h4>
                            <p className="text-[10px] font-mono text-gray-500 truncate">ID: {post.id}</p>
                            <p className="text-[11px] text-gray-400 truncate">{post.description}</p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-gray-300">
                        <div className="flex items-center gap-2">
                          <img
                            src={post.author?.avatar || `https://i.pravatar.cc/100?u=${post.author?.username}`}
                            alt={post.author?.username}
                            className="w-6 h-6 rounded-full object-cover"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-white">@{post.author?.username}</div>
                            <div className="text-[10px] font-mono text-gray-500 truncate">
                              {post.author?.id}
                            </div>
                            {post.authorIsDeleted && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-amber-300 font-semibold">
                                <UserX size={10} /> Author in Trash
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-[11px]">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase mb-1 ${
                            post.deletedScope === 'account'
                              ? 'bg-amber-950 text-amber-300 border border-amber-500/40'
                              : 'bg-red-950 text-red-300 border border-red-500/40'
                          }`}
                        >
                          {post.deletedScope === 'account' ? 'Account Cascade' : 'Post Delete'}
                        </span>
                        <div className="text-gray-400">
                          {post.deletedAt ? new Date(post.deletedAt).toLocaleString() : '—'}
                        </div>
                        {post.deletedBy && (
                          <div className="text-[10px] text-gray-500">by @{post.deletedBy}</div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-900 border border-gray-700 text-[10px] font-bold uppercase text-gray-300">
                          {post.preDeleteStatus || post.status}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRestore(post)}
                            title={
                              post.authorIsDeleted
                                ? 'Restore author account first to restore this post'
                                : 'Restore Post'
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                              post.authorIsDeleted
                                ? 'border-amber-500/40 text-amber-300 bg-amber-950/30 hover:bg-amber-950/50'
                                : 'border-emerald-500/40 text-emerald-300 bg-emerald-950/40 hover:bg-emerald-900/50'
                            } disabled:opacity-50`}
                          >
                            <RotateCcw size={12} />
                            <span>Restore</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPermDeleteTarget(post)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border border-red-500/40 text-red-300 bg-red-950/40 hover:bg-red-900/60 transition disabled:opacity-50"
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

        <div className="p-3 bg-[#0f172a] border-t border-gray-800 flex items-center justify-between text-xs text-gray-400">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} deleted posts)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => fetchDeletedPosts(pagination.page - 1)}
              disabled={pagination.page <= 1 || loading}
              className="p-1 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => fetchDeletedPosts(pagination.page + 1)}
              disabled={pagination.page >= pagination.totalPages || loading}
              className="p-1 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* PERMANENT DELETE CONFIRMATION MODAL */}
      {permDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#161f30] border border-red-600/60 rounded-3xl p-6 max-w-sm w-full text-white space-y-4">
            <div className="flex items-center gap-2 text-red-400">
              <AlertTriangle size={18} />
              <h3 className="text-sm font-bold">Permanently Delete Post?</h3>
            </div>
            <p className="text-xs text-gray-300 leading-relaxed">
              This will <strong>irreversibly</strong> destroy <strong>"{permDeleteTarget.dish}"</strong> (ID:{' '}
              <span className="font-mono">{permDeleteTarget.id}</span>), its likes, comments, and unreferenced media files.
              It cannot be restored afterwards.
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
                onClick={handlePermanentDelete}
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
