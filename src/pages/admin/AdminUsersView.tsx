import { useState, useEffect } from 'react';
import {
  Users,
  Search,
  Filter,
  Shield,
  UserCheck,
  UserX,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe,
  X,
  Crown,
  RotateCcw,
  Edit2,
  KeyRound,
  Coins,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import { useAdminAuth } from '../../context/AdminAuthContext';
import AdminDeletedAccountsView from './AdminDeletedAccountsView';

export default function AdminUsersView({ initialSubTab }: { initialSubTab?: 'active' | 'deleted' }) {
  const { admin: currentAdmin } = useAdminAuth();
  const [subTab, setSubTab] = useState<'active' | 'deleted'>(initialSubTab || 'active');

  const [users, setUsers] = useState<any[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [deletedCount, setDeletedCount] = useState(0);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Edit User Modal
  const [editModal, setEditModal] = useState<{
    isOpen: boolean;
    user: any | null;
    name: string;
    username: string;
    email: string;
    country: string;
    bio: string;
  }>({
    isOpen: false,
    user: null,
    name: '',
    username: '',
    email: '',
    country: '',
    bio: '',
  });

  // Points Adjust Modal
  const [pointsModal, setPointsModal] = useState<{
    isOpen: boolean;
    user: any | null;
    delta: string;
    reason: string;
  }>({
    isOpen: false,
    user: null,
    delta: '10',
    reason: '',
  });

  // Recovery Code Modal
  const [recoveryResult, setRecoveryResult] = useState<{
    username: string;
    email: string;
    code: string;
    expiresAt: string;
  } | null>(null);

  // Subscription Modal
  const [subModal, setSubModal] = useState<{
    isOpen: boolean;
    user: any | null;
    tier: 'free' | 'premium';
    plan: string;
  }>({
    isOpen: false,
    user: null,
    tier: 'free',
    plan: 'monthly',
  });

  // Reset Usage Modal
  const [resetModal, setResetModal] = useState<{
    isOpen: boolean;
    user: any | null;
    features: { kuji: boolean; ai: boolean; planner: boolean; post: boolean };
  }>({
    isOpen: false,
    user: null,
    features: { kuji: true, ai: true, planner: true, post: true },
  });

  // Delete Confirm Modal
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchUsers = async (page = 1) => {
    setLoading(true);
    try {
      const res = await adminApi.getUsers({
        page,
        limit: 15,
        query: search,
        role: roleFilter,
        status: statusFilter,
        tier: tierFilter,
      });
      setUsers(res.data.users || []);
      setPendingCount(res.data.pendingCount || 0);
      if (typeof res.data.deletedCount === 'number') {
        setDeletedCount(res.data.deletedCount);
      }
      setPagination(res.data.pagination);
    } catch {
      showNotice('error', 'Failed to load user directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  useEffect(() => {
    if (subTab === 'active') {
      fetchUsers(1);
    }
  }, [roleFilter, statusFilter, tierFilter, subTab]);

  const handleApprove = async (u: any) => {
    setActionLoadingId(u.id);
    try {
      await adminApi.approveUser(u.id);
      showNotice('success', `Approved registration for @${u.username}`);
      await fetchUsers(pagination.page);
    } catch (err: any) {
      showNotice('error', err.response?.data?.error || 'Approval failed.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleReject = async (u: any) => {
    setActionLoadingId(u.id);
    try {
      await adminApi.rejectUser(u.id, 'Declined by administrator');
      showNotice('success', `Rejected registration for @${u.username}`);
      await fetchUsers(pagination.page);
    } catch (err: any) {
      showNotice('error', err.response?.data?.error || 'Rejection failed.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleStatusChange = async (u: any, status: any) => {
    setActionLoadingId(u.id);
    try {
      await adminApi.updateUserStatus(u.id, status);
      showNotice('success', `Updated @${u.username} status to ${status}`);
      await fetchUsers(pagination.page);
    } catch (err: any) {
      showNotice('error', err.response?.data?.error || 'Status update failed.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRoleChange = async (u: any, role: 'super_admin' | 'admin' | 'user') => {
    setActionLoadingId(u.id);
    try {
      await adminApi.updateUserRole(u.id, role);
      showNotice('success', `Updated @${u.username} role to ${role}`);
      await fetchUsers(pagination.page);
    } catch (err: any) {
      showNotice('error', err.response?.data?.error || 'Role update failed.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModal.user) return;
    setActionLoadingId(editModal.user.id);
    try {
      await adminApi.editUser(editModal.user.id, {
        name: editModal.name,
        username: editModal.username,
        email: editModal.email,
        country: editModal.country,
        bio: editModal.bio,
      });
      setEditModal({ ...editModal, isOpen: false });
      showNotice('success', 'User profile updated.');
      await fetchUsers(pagination.page);
    } catch (err: any) {
      showNotice('error', err.response?.data?.error || 'Failed to update user.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleIssueResetCode = async (u: any) => {
    setActionLoadingId(u.id);
    try {
      const res = await adminApi.issueResetCode(u.id);
      setRecoveryResult(res.data);
    } catch (err: any) {
      showNotice('error', err.response?.data?.error || 'Could not generate reset code.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pointsModal.user) return;
    const delta = parseInt(pointsModal.delta, 10);
    if (!delta || !pointsModal.reason.trim()) {
      showNotice('error', 'Enter non-zero points delta and reason.');
      return;
    }
    setActionLoadingId(pointsModal.user.id);
    try {
      await adminApi.adjustUserPoints(pointsModal.user.id, delta, pointsModal.reason.trim());
      setPointsModal({ ...pointsModal, isOpen: false });
      showNotice('success', `Adjusted points for @${pointsModal.user.username}`);
      await fetchUsers(pagination.page);
    } catch (err: any) {
      showNotice('error', err.response?.data?.error || 'Failed to adjust points.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleSaveSubscription = async () => {
    if (!subModal.user) return;
    setActionLoadingId(subModal.user.id);
    setSubModal({ ...subModal, isOpen: false });
    try {
      await adminApi.updateUserSubscription(subModal.user.id, {
        tier: subModal.tier,
        plan: subModal.tier === 'premium' ? subModal.plan : undefined,
      });
      showNotice('success', 'Subscription updated.');
      await fetchUsers(pagination.page);
    } catch (err: any) {
      showNotice('error', err.response?.data?.error || 'Failed to update subscription.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleExecuteReset = async () => {
    if (!resetModal.user) return;
    const selected = Object.entries(resetModal.features)
      .filter(([, active]) => active)
      .map(([f]) => f);
    setActionLoadingId(resetModal.user.id);
    setResetModal({ ...resetModal, isOpen: false });
    try {
      await adminApi.resetUserUsage(resetModal.user.id, selected);
      showNotice('success', 'Usage quotas reset.');
      await fetchUsers(pagination.page);
    } catch (err: any) {
      showNotice('error', err.response?.data?.error || 'Failed to reset usage.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setActionLoadingId(deleteTarget.id);
    try {
      const res = await adminApi.deleteUser(deleteTarget.id);
      setDeleteTarget(null);
      showNotice(
        'success',
        res.data?.message || `Moved @${deleteTarget.username} to Deleted Accounts.`
      );
      await fetchUsers(pagination.page);
    } catch (err: any) {
      showNotice('error', err.response?.data?.error || 'Failed to delete user.');
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Toast */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Users size={20} className="text-emerald-400" />
            <span>Users, Roles & Status Control</span>
            {pendingCount > 0 && (
              <button
                type="button"
                onClick={() => setStatusFilter('pending')}
                className="px-2.5 py-0.5 rounded-full bg-amber-500 text-black text-xs font-black"
              >
                {pendingCount} Pending
              </button>
            )}
          </h2>
          <p className="text-xs text-gray-400">
            New registrations are automatically approved. Manage profiles, roles (Super Admin / Admin / User), account statuses, points & subscriptions.
          </p>
        </div>

        {toast && (
          <div
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border ${
              toast.type === 'success'
                ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300'
                : 'bg-red-950/80 border-red-500/40 text-red-300'
            }`}
          >
            {toast.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
            <span>{toast.text}</span>
          </div>
        )}
      </div>

      {/* Sub-Tabs: Active Users vs Deleted Accounts */}
      <div className="flex items-center gap-2 border-b border-gray-800 pb-3">
        <button
          type="button"
          onClick={() => setSubTab('active')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
            subTab === 'active'
              ? 'bg-emerald-600 text-white shadow-md'
              : 'bg-[#161f30] text-gray-400 hover:text-white border border-gray-800'
          }`}
        >
          <Users size={14} />
          <span>Active Users</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('deleted')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
            subTab === 'deleted'
              ? 'bg-red-600 text-white shadow-md'
              : 'bg-[#161f30] text-gray-400 hover:text-white border border-gray-800'
          }`}
        >
          <Trash2 size={14} />
          <span>Deleted Accounts</span>
          {deletedCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-red-950 text-red-200 border border-red-400/40">
              {deletedCount}
            </span>
          )}
        </button>
      </div>

      {subTab === 'deleted' ? (
        <AdminDeletedAccountsView onCountChange={setDeletedCount} />
      ) : (
        <>
      {/* Filters */}
      <div className="p-4 bg-[#161f30] border border-gray-800 rounded-2xl flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 shadow-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchUsers(1);
          }}
          className="relative flex-1"
        >
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, username, email, country..."
            className="w-full pl-10 pr-4 py-2.5 bg-[#0f172a] border border-gray-700/80 rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500"
          />
        </form>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 bg-[#0f172a] border border-gray-700/80 rounded-xl px-2.5 py-1.5 text-xs">
            <span className="text-gray-400 text-[11px]">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-transparent text-white focus:outline-none text-xs font-medium"
            >
              <option value="all">All Statuses</option>
              <option value="approved">Approved</option>
              <option value="active">Active</option>
              <option value="rejected">Rejected</option>
              <option value="deactivated">Deactivated</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 bg-[#0f172a] border border-gray-700/80 rounded-xl px-2.5 py-1.5 text-xs">
            <Filter size={12} className="text-gray-400" />
            <span className="text-gray-400 text-[11px]">Role:</span>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="bg-transparent text-white focus:outline-none text-xs font-medium"
            >
              <option value="all">All Roles</option>
              <option value="super_admin">Super Admin</option>
              <option value="admin">Admin</option>
              <option value="user">Regular User</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 bg-[#0f172a] border border-gray-700/80 rounded-xl px-2.5 py-1.5 text-xs">
            <Crown size={12} className="text-amber-400" />
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              className="bg-transparent text-white focus:outline-none text-xs font-medium"
            >
              <option value="all">All Tiers</option>
              <option value="free">Free</option>
              <option value="premium">Premium</option>
            </select>
          </div>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-[#161f30] border border-gray-800 rounded-2xl shadow-lg overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-gray-400">Loading user accounts...</div>
        ) : users.length === 0 ? (
          <div className="p-12 text-center text-xs text-gray-500">No user accounts match these filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-gray-800 bg-[#0f172a] text-gray-400 text-[11px] uppercase tracking-wider font-semibold">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-3">Role</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Plan & Points</th>
                  <th className="py-3 px-3">Dates</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {users.map((u) => {
                  const isSelf = currentAdmin?.id === u.id;
                  const busy = actionLoadingId === u.id;
                  const isSuperAdminViewer = currentAdmin?.role === 'super_admin';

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
                              <span className="font-bold text-white truncate">
                                {u.name || u.username}
                              </span>
                              <span className="text-gray-400 text-[11px]">@{u.username}</span>
                              {isSelf && (
                                <span className="text-[10px] px-1.5 rounded bg-amber-500/20 text-amber-300 font-bold">
                                  You
                                </span>
                              )}
                            </div>
                            <span className="text-gray-400 text-[11px] block truncate">{u.email}</span>
                            {u.country && (
                              <span className="text-[10px] text-gray-500 flex items-center gap-1">
                                <Globe size={10} /> {u.country}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Role Selector */}
                      <td className="py-3.5 px-3">
                        {!isSelf && (isSuperAdminViewer || u.role !== 'super_admin') ? (
                          <select
                            disabled={busy}
                            value={u.role}
                            onChange={(e) => handleRoleChange(u, e.target.value as any)}
                            className="bg-[#0f172a] border border-gray-700 rounded-lg px-2 py-1 text-[11px] font-bold text-gray-200 focus:outline-none"
                          >
                            <option value="user">user</option>
                            <option value="admin">admin</option>
                            {isSuperAdminViewer && <option value="super_admin">super_admin</option>}
                          </select>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-950 text-amber-300 border border-amber-500/40">
                            <Shield size={10} /> {u.role}
                          </span>
                        )}
                      </td>

                      {/* Status Selector */}
                      <td className="py-3.5 px-3">
                        {u.status === 'pending' ? (
                          <div className="flex items-center gap-1">
                            <button
                              disabled={busy}
                              onClick={() => handleApprove(u)}
                              className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold flex items-center gap-1"
                            >
                              <UserCheck size={11} /> Approve
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => handleReject(u)}
                              className="px-2 py-1 rounded-lg bg-red-600/80 hover:bg-red-600 text-white text-[10px] font-bold flex items-center gap-1"
                            >
                              <UserX size={11} /> Reject
                            </button>
                          </div>
                        ) : !isSelf ? (
                          <select
                            disabled={busy}
                            value={u.status}
                            onChange={(e) => handleStatusChange(u, e.target.value)}
                            className={`rounded-lg px-2 py-1 text-[11px] font-bold border bg-[#0f172a] ${
                              u.status === 'approved' || u.status === 'active'
                                ? 'border-emerald-500/40 text-emerald-400'
                                : 'border-red-500/40 text-red-400'
                            }`}
                          >
                            <option value="approved">approved</option>
                            <option value="active">active</option>
                            <option value="deactivated">deactivated</option>
                            <option value="suspended">suspended</option>
                            <option value="rejected">rejected</option>
                          </select>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-950 text-emerald-400">
                            {u.status}
                          </span>
                        )}
                      </td>

                      {/* Subscription & Points */}
                      <td className="py-3.5 px-3">
                        <div className="text-[11px]">
                          {u.isPremium ? (
                            <span className="text-amber-300 font-bold uppercase">{u.subscription?.plan || 'PREMIUM'}</span>
                          ) : (
                            <span className="text-gray-400">Free</span>
                          )}
                          <div className="text-amber-200 font-semibold tabular-nums whitespace-nowrap">
                            {(u.availablePoints ?? u.rewardPoints ?? 0).toLocaleString()} pts
                          </div>
                        </div>
                      </td>

                      {/* Joined */}
                      <td className="py-3.5 px-3 text-[11px] text-gray-400">
                        <div>Joined {new Date(u.createdAt).toLocaleDateString()}</div>
                        <div className="text-[10px] text-gray-500 flex items-center gap-1">
                          <Clock size={10} />
                          {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : 'Never'}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() =>
                              setEditModal({
                                isOpen: true,
                                user: u,
                                name: u.name || u.username,
                                username: u.username,
                                email: u.email,
                                country: u.country || '',
                                bio: u.bio || '',
                              })
                            }
                            title="Edit user profile"
                            className="p-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 text-gray-300"
                          >
                            <Edit2 size={13} />
                          </button>

                          <button
                            onClick={() =>
                              setPointsModal({ isOpen: true, user: u, delta: '10', reason: '' })
                            }
                            title="Adjust reward points"
                            className="p-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 text-amber-300"
                          >
                            <Coins size={13} />
                          </button>

                          <button
                            onClick={() =>
                              setSubModal({
                                isOpen: true,
                                user: u,
                                tier: u.isPremium ? 'premium' : 'free',
                                plan: u.subscription?.plan || 'monthly',
                              })
                            }
                            title="Manage subscription"
                            className="p-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 text-amber-400"
                          >
                            <Crown size={13} />
                          </button>

                          <button
                            onClick={() =>
                              setResetModal({
                                isOpen: true,
                                user: u,
                                features: { kuji: true, ai: true, planner: true, post: true },
                              })
                            }
                            title="Reset free quota counters"
                            className="p-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 text-cyan-400"
                          >
                            <RotateCcw size={13} />
                          </button>

                          <button
                            onClick={() => handleIssueResetCode(u)}
                            title="Generate password recovery code"
                            className="p-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 text-indigo-300"
                          >
                            <KeyRound size={13} />
                          </button>

                          {!isSelf && (
                            <button
                              onClick={() => setDeleteTarget(u)}
                              title="Permanently delete account"
                              className="p-1.5 rounded-lg border border-gray-700 hover:bg-red-950/60 text-red-400"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="p-4 bg-[#0f172a] border-t border-gray-800 flex items-center justify-between text-xs text-gray-400">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} accounts)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => fetchUsers(pagination.page - 1)}
              disabled={pagination.page <= 1 || loading}
              className="p-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={() => fetchUsers(pagination.page + 1)}
              disabled={pagination.page >= pagination.totalPages || loading}
              className="p-1.5 rounded-lg border border-gray-700 hover:bg-gray-800 disabled:opacity-40"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>
        </>
      )}

      {/* Edit User Modal */}
      {editModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4">
          <form onSubmit={handleSaveEditUser} className="bg-[#161f30] border border-gray-700 rounded-3xl p-4 sm:p-6 max-w-md w-full text-white space-y-3 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Edit User @{editModal.user?.username}</h3>
              <button type="button" onClick={() => setEditModal({ ...editModal, isOpen: false })}><X size={16} /></button>
            </div>
            <input value={editModal.name} onChange={(e) => setEditModal({ ...editModal, name: e.target.value })} placeholder="Full Name" className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-xs" />
            <input value={editModal.username} onChange={(e) => setEditModal({ ...editModal, username: e.target.value })} placeholder="Username" className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-xs" />
            <input value={editModal.email} onChange={(e) => setEditModal({ ...editModal, email: e.target.value })} placeholder="Email" className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-xs" />
            <input value={editModal.country} onChange={(e) => setEditModal({ ...editModal, country: e.target.value })} placeholder="Country" className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-xs" />
            <textarea rows={2} value={editModal.bio} onChange={(e) => setEditModal({ ...editModal, bio: e.target.value })} placeholder="Bio" className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-xs" />
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => setEditModal({ ...editModal, isOpen: false })} className="flex-1 py-2 border border-gray-700 rounded-xl text-xs">Cancel</button>
              <button type="submit" className="flex-1 py-2 bg-emerald-600 rounded-xl text-xs font-bold">Save User</button>
            </div>
          </form>
        </div>
      )}

      {/* Adjust Points Modal */}
      {pointsModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4">
          <form onSubmit={handleAdjustPoints} className="bg-[#161f30] border border-amber-500/40 rounded-3xl p-4 sm:p-6 max-w-sm w-full text-white space-y-3 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Adjust Points: @{pointsModal.user?.username}</h3>
              <button type="button" onClick={() => setPointsModal({ ...pointsModal, isOpen: false })}><X size={16} /></button>
            </div>
            <p className="text-xs text-gray-400">Current balance: {(pointsModal.user?.rewardPoints || 0).toLocaleString()} pts. Use positive or negative integers.</p>
            <input type="number" required value={pointsModal.delta} onChange={(e) => setPointsModal({ ...pointsModal, delta: e.target.value })} placeholder="e.g. 500 or -100" className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-xs" />
            <input type="text" required value={pointsModal.reason} onChange={(e) => setPointsModal({ ...pointsModal, reason: e.target.value })} placeholder="Audit reason (required)" className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-xs" />
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => setPointsModal({ ...pointsModal, isOpen: false })} className="flex-1 py-2 border border-gray-700 rounded-xl text-xs">Cancel</button>
              <button type="submit" className="flex-1 py-2 bg-amber-500 text-black font-bold rounded-xl text-xs">Apply Points</button>
            </div>
          </form>
        </div>
      )}

      {/* Recovery Reset Code Result Modal */}
      {recoveryResult && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#161f30] border border-indigo-500/40 rounded-3xl p-4 sm:p-6 max-w-sm w-full text-white space-y-3 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Recovery Reset Code</h3>
              <button type="button" onClick={() => setRecoveryResult(null)}><X size={16} /></button>
            </div>
            <p className="text-xs text-gray-300">
              Share this 30-minute reset code with <strong>@{recoveryResult.username}</strong> ({recoveryResult.email}):
            </p>
            <div className="p-3 bg-[#0f172a] rounded-xl text-center font-mono text-2xl font-black tracking-wider sm:tracking-widest text-amber-400 border border-gray-700 tabular-nums">
              {recoveryResult.code}
            </div>
            <button onClick={() => setRecoveryResult(null)} className="w-full py-2 bg-indigo-600 rounded-xl text-xs font-bold">Done</button>
          </div>
        </div>
      )}

      {/* Subscription Modal */}
      {subModal.isOpen && subModal.user && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#161f30] border border-amber-500/40 rounded-3xl p-6 max-w-sm w-full text-white space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Subscription: @{subModal.user.username}</h3>
              <button onClick={() => setSubModal({ ...subModal, isOpen: false })}><X size={16} /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setSubModal({ ...subModal, tier: 'free' })} className={`py-2 rounded-xl text-xs font-bold border ${subModal.tier === 'free' ? 'border-emerald-500 bg-gray-800' : 'border-gray-700 text-gray-400'}`}>Free</button>
              <button type="button" onClick={() => setSubModal({ ...subModal, tier: 'premium' })} className={`py-2 rounded-xl text-xs font-bold border ${subModal.tier === 'premium' ? 'border-amber-500 bg-amber-500/20 text-amber-300' : 'border-gray-700 text-gray-400'}`}>Premium</button>
            </div>
            {subModal.tier === 'premium' && (
              <select value={subModal.plan} onChange={(e) => setSubModal({ ...subModal, plan: e.target.value })} className="w-full py-2 px-3 bg-[#0f172a] border border-gray-700 rounded-xl text-xs">
                <option value="monthly">Monthly (¥499/mo)</option>
                <option value="yearly">Yearly (¥4,491/yr)</option>
                <option value="lifetime">Lifetime VIP</option>
              </select>
            )}
            <div className="flex gap-2">
              <button onClick={() => setSubModal({ ...subModal, isOpen: false })} className="flex-1 py-2 border border-gray-700 rounded-xl text-xs">Cancel</button>
              <button onClick={handleSaveSubscription} className="flex-1 py-2 bg-amber-500 text-black font-bold rounded-xl text-xs">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Quota Modal */}
      {resetModal.isOpen && resetModal.user && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#161f30] border border-cyan-500/40 rounded-3xl p-6 max-w-sm w-full text-white space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Reset Quotas: @{resetModal.user.username}</h3>
              <button onClick={() => setResetModal({ ...resetModal, isOpen: false })}><X size={16} /></button>
            </div>
            <div className="space-y-2 text-xs">
              {(['kuji', 'ai', 'planner', 'post'] as const).map((k) => (
                <label key={k} className="flex items-center gap-2 p-2 bg-[#0f172a] rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={resetModal.features[k]}
                    onChange={(e) => setResetModal({ ...resetModal, features: { ...resetModal.features, [k]: e.target.checked } })}
                  />
                  <span className="capitalize">{k} quota counter</span>
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setResetModal({ ...resetModal, isOpen: false })} className="flex-1 py-2 border border-gray-700 rounded-xl text-xs">Cancel</button>
              <button onClick={handleExecuteReset} className="flex-1 py-2 bg-cyan-600 rounded-xl text-xs font-bold">Reset</button>
            </div>
          </div>
        </div>
      )}

      {/* Soft-Delete User Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#161f30] border border-amber-500/40 rounded-3xl p-6 max-w-sm w-full text-white space-y-4">
            <h3 className="font-bold text-sm text-amber-300">Move Account to Deleted Accounts?</h3>
            <p className="text-xs text-gray-300 leading-relaxed">
              <strong>@{deleteTarget.username}</strong> ({deleteTarget.email}) will be soft-deleted, signed out,
              and hidden along with their posts from all public feeds and Meal Planner recommendations. You can
              restore or permanently delete them anytime from the <strong>Deleted Accounts</strong> tab.
            </p>
            <div className="flex gap-2">
              <button onClick={() => setDeleteTarget(null)} className="flex-1 py-2 border border-gray-700 rounded-xl text-xs">Cancel</button>
              <button onClick={handleConfirmDelete} className="flex-1 py-2 bg-red-600 rounded-xl text-xs font-bold">Move to Trash</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
