import React, { useState, useEffect } from 'react';
import {
  Crown,
  Coins,
  CreditCard,
  AlertTriangle,
  RefreshCw,
  RotateCcw,
  TrendingUp,
  CheckCircle,
  X,
  PlusCircle,
  ShieldAlert,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';

type SubTab = 'payments' | 'ledger' | 'holders';

export default function AdminPremiumPointsView() {
  const [subTab, setSubTab] = useState<SubTab>('payments');
  const [subData, setSubData] = useState<any>(null);
  const [pointsData, setPointsData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Refund modal
  const [refundTarget, setRefundTarget] = useState<any | null>(null);
  const [refundReason, setRefundReason] = useState('Customer requested refund');
  const [busy, setBusy] = useState(false);

  // Adjust points modal
  const [adjustTarget, setAdjustTarget] = useState<any | null>(null);
  const [adjustDelta, setAdjustDelta] = useState<string>('100');
  const [adjustReason, setAdjustReason] = useState('Community culinary bonus');

  const showMsg = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4500);
  };

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [subRes, ptsRes] = await Promise.all([
        adminApi.getSubscriptionAnalytics(),
        adminApi.getPointsOverview(),
      ]);
      setSubData(subRes.data);
      setPointsData(ptsRes.data);
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to load monetization analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setBusy(true);
    try {
      await adminApi.refundPayment(refundTarget.id, refundReason.trim() || 'Admin refund');
      setRefundTarget(null);
      showMsg('success', `Refunded payment ${refundTarget.id} and restored any redeemed points.`);
      fetchAll();
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Refund failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const numeric = Number(adjustDelta);
    if (!Number.isFinite(numeric) || numeric === 0 || !adjustReason.trim()) {
      showMsg('error', 'Enter a non-zero integer delta and a clear reason.');
      return;
    }
    setBusy(true);
    try {
      await adminApi.adjustUserPoints(adjustTarget.id, numeric, adjustReason.trim());
      setAdjustTarget(null);
      showMsg('success', `Adjusted points (${numeric >= 0 ? '+' : ''}${numeric}) for @${adjustTarget.username}.`);
      fetchAll();
    } catch (err: any) {
      showMsg('error', err.response?.data?.error || 'Failed to adjust points.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 bg-[#161f30] border border-gray-800 rounded-2xl" />
          ))}
        </div>
        <div className="h-72 bg-[#161f30] border border-gray-800 rounded-2xl" />
      </div>
    );
  }

  const analytics = subData?.analytics || {};
  const payments: any[] = subData?.recentPayments || [];
  const ptsSummary = pointsData?.summary || {};
  const transactions: any[] = pointsData?.transactions || [];
  const suspicious: any[] = pointsData?.suspiciousActivity || [];
  const topHolders: any[] = pointsData?.topHolders || [];

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center justify-between ${
            banner.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-600/50 text-emerald-200'
              : 'bg-red-950/60 border-red-600/50 text-red-200'
          }`}
        >
          <span>{banner.text}</span>
          <button onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Header + Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-white leading-snug">Premium Subscriptions, Revenue & Points Ledger</h2>
          <p className="text-xs text-gray-400 leading-relaxed mt-0.5">
            Monthly <span className="tabular-nums whitespace-nowrap">¥499</span> fixed • Yearly{' '}
            <span className="tabular-nums whitespace-nowrap">¥4,491</span> (25% off{' '}
            <span className="tabular-nums whitespace-nowrap">¥5,988</span> applied before points) •{' '}
            <span className="tabular-nums whitespace-nowrap">1 Point = ¥1</span>
          </p>
        </div>
        <button
          onClick={fetchAll}
          className="px-3.5 py-2 bg-[#161f30] border border-gray-800 rounded-xl text-xs text-gray-300 hover:text-white flex items-center gap-1.5 self-start flex-shrink-0"
        >
          <RefreshCw size={13} />
          <span>Refresh Ledger</span>
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="min-w-0 p-4 bg-[#161f30] border border-gray-800 rounded-2xl space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-gray-400 text-xs">
            <span>Total Paid Revenue</span>
            <TrendingUp size={16} className="text-emerald-400 flex-shrink-0" />
          </div>
          <p className="text-2xl font-black text-white tabular-nums whitespace-nowrap">
            ¥{(analytics.totalRevenueJpy || 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-emerald-400 tabular-nums">
            Est. MRR: ¥{(analytics.estimatedMrrJpy || 0).toLocaleString()}/mo
          </p>
        </div>

        <div className="min-w-0 p-4 bg-[#161f30] border border-gray-800 rounded-2xl space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-gray-400 text-xs">
            <span>Active Premium Members</span>
            <Crown size={16} className="text-amber-400 flex-shrink-0" />
          </div>
          <p className="text-2xl font-black text-white tabular-nums">
            {analytics.premiumCount || 0}{' '}
            <span className="text-xs font-normal text-gray-400">/ {analytics.totalUsers || 0} users</span>
          </p>
          <p className="text-[11px] text-amber-300 tabular-nums">
            Monthly: {analytics.monthlyPremiumUsers || 0} • Yearly: {analytics.yearlyPremiumUsers || 0} •{' '}
            {analytics.conversionRate || 0}% conv
          </p>
        </div>

        <div className="min-w-0 p-4 bg-[#161f30] border border-gray-800 rounded-2xl space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-gray-400 text-xs">
            <span>Circulating Points</span>
            <Coins size={16} className="text-amber-300 flex-shrink-0" />
          </div>
          <p className="text-2xl font-black text-white tabular-nums">
            {(ptsSummary.totalPointsBalance || 0).toLocaleString()} pts
          </p>
          <p className="text-[11px] text-gray-400 tabular-nums">
            Liability value: ¥{(ptsSummary.totalPointsBalance || 0).toLocaleString()}
          </p>
        </div>

        <div className="min-w-0 p-4 bg-[#161f30] border border-gray-800 rounded-2xl space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-gray-400 text-xs">
            <span>Points Velocity</span>
            <CreditCard size={16} className="text-blue-400 flex-shrink-0" />
          </div>
          <p className="text-lg font-black text-white tabular-nums">
            +{(ptsSummary.totalPointsEarned || 0).toLocaleString()} / -
            {(ptsSummary.totalPointsRedeemed || 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-blue-300 tabular-nums">Earned vs Redeemed (1 pt = ¥1)</p>
        </div>
      </div>

      {/* Pricing Rules Box */}
      <div className="p-4 bg-[#0f172a] border border-amber-500/30 rounded-2xl grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="min-w-0">
          <span className="text-[10px] font-bold uppercase text-gray-400">Monthly Plan</span>
          <p className="text-white font-bold text-sm mt-0.5 tabular-nums whitespace-nowrap">¥499 / month</p>
          <p className="text-gray-400 text-[11px] leading-snug">No yearly discount applied. Supports full/partial points.</p>
        </div>
        <div className="min-w-0">
          <span className="text-[10px] font-bold uppercase text-amber-400">Yearly Plan (25% OFF)</span>
          <p className="text-white font-bold text-sm mt-0.5 tabular-nums flex flex-wrap items-baseline gap-x-1.5">
            <span className="whitespace-nowrap">¥4,491 / year</span>
            <span className="line-through text-gray-500 font-normal whitespace-nowrap">¥5,988</span>
          </p>
          <p className="text-emerald-400 text-[11px] leading-snug">
            Save <span className="tabular-nums whitespace-nowrap">¥1,497</span> — discount applied BEFORE point redemption.
          </p>
        </div>
        <div className="min-w-0">
          <span className="text-[10px] font-bold uppercase text-blue-400">Reward Conversion Rule</span>
          <p className="text-white font-bold text-sm mt-0.5 tabular-nums">+1 pt per original post • 1 pt = ¥1</p>
          <p className="text-gray-400 text-[11px] leading-snug">Anti-duplicate lock prevents editing/repost point farming.</p>
        </div>
      </div>

      {/* Suspicious Point Activity Monitor */}
      <div className="p-4 bg-[#161f30] border border-gray-800 rounded-2xl">
        <div className="flex items-center gap-2 mb-3">
          <ShieldAlert size={16} className={suspicious.length > 0 ? 'text-amber-400' : 'text-emerald-400'} />
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">
            Suspicious Point Activity Alerts ({suspicious.length})
          </h3>
        </div>
        {suspicious.length === 0 ? (
          <p className="text-xs text-gray-400 flex items-center gap-2">
            <CheckCircle size={14} className="text-emerald-400" />
            <span>No abnormal point spikes or rapid farming patterns detected.</span>
          </p>
        ) : (
          <div className="space-y-2">
            {suspicious.map((alert: any, idx: number) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/40 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2 text-amber-200">
                  <AlertTriangle size={14} className="text-amber-400 flex-shrink-0" />
                  <span>
                    <strong>@{alert.username || alert.userId}</strong> — {alert.reason}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-amber-300">{alert.points} pts</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-800 pb-3 flex-wrap">
        <button
          onClick={() => setSubTab('payments')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
            subTab === 'payments'
              ? 'bg-emerald-600 text-white'
              : 'bg-[#161f30] text-gray-400 border border-gray-800 hover:text-white'
          }`}
        >
          Payments & Refunds ({payments.length})
        </button>
        <button
          onClick={() => setSubTab('ledger')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
            subTab === 'ledger'
              ? 'bg-amber-500 text-black'
              : 'bg-[#161f30] text-gray-400 border border-gray-800 hover:text-white'
          }`}
        >
          Points Ledger ({transactions.length})
        </button>
        <button
          onClick={() => setSubTab('holders')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
            subTab === 'holders'
              ? 'bg-blue-600 text-white'
              : 'bg-[#161f30] text-gray-400 border border-gray-800 hover:text-white'
          }`}
        >
          Top Point Holders ({topHolders.length})
        </button>
      </div>

      {/* PAYMENTS TABLE */}
      {subTab === 'payments' && (
        <div className="bg-[#161f30] border border-gray-800 rounded-2xl overflow-hidden shadow-lg">
          {payments.length === 0 ? (
            <div className="p-10 text-center text-xs text-gray-400">No subscription payment records yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-gray-800 bg-[#0f172a] text-gray-400 text-[11px] uppercase tracking-wider">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Plan & Method</th>
                    <th className="py-3 px-4">Paid / Points</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800/60">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-gray-800/20">
                      <td className="py-3 px-4">
                        <p className="font-bold text-white">@{p.username}</p>
                        <p className="text-[11px] text-gray-400">{p.userEmail}</p>
                      </td>
                      <td className="py-3 px-4">
                        <span className="capitalize font-semibold text-white">{p.plan}</span>
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-gray-300 uppercase">
                          {p.paymentMethod || p.provider}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-emerald-400">¥{(p.amount || 0).toLocaleString()}</p>
                        {(p.pointsRedeemed || 0) > 0 && (
                          <p className="text-[10px] text-amber-300">+{p.pointsRedeemed} pts redeemed</p>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            p.status === 'succeeded'
                              ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                              : p.status === 'refunded'
                              ? 'bg-purple-950 text-purple-300 border border-purple-500/30'
                              : p.status === 'pending'
                              ? 'bg-amber-950 text-amber-300 border border-amber-500/30'
                              : 'bg-red-950 text-red-400 border border-red-500/30'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-gray-400 text-[11px]">
                        {new Date(p.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {p.status === 'succeeded' ? (
                          <button
                            onClick={() => setRefundTarget(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-700/60 text-red-300 hover:bg-red-950/50 text-xs font-semibold transition"
                          >
                            <RotateCcw size={12} />
                            <span>Refund</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-gray-500">{p.refundReason || '—'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* POINTS LEDGER */}
      {subTab === 'ledger' && (
        <div className="bg-[#161f30] border border-gray-800 rounded-2xl overflow-hidden shadow-lg">
          {transactions.length === 0 ? (
            <div className="p-10 text-center text-xs text-gray-400">No point ledger entries yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-gray-800 bg-[#0f172a] text-gray-400 text-[11px] uppercase tracking-wider">
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">User ID</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Balance After</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800/60">
                  {transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-gray-800/20">
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300 text-[10px] font-mono uppercase">
                          {tx.type}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-gray-300 font-mono text-[11px]">{tx.userId}</td>
                      <td
                        className={`py-3 px-4 font-bold ${
                          tx.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} pts
                      </td>
                      <td className="py-3 px-4 text-white">{tx.balanceAfter} pts</td>
                      <td className="py-3 px-4 text-gray-300">{tx.description}</td>
                      <td className="py-3 px-4 text-gray-500 text-[11px]">
                        {new Date(tx.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TOP HOLDERS */}
      {subTab === 'holders' && (
        <div className="bg-[#161f30] border border-gray-800 rounded-2xl overflow-hidden shadow-lg">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-gray-800 bg-[#0f172a] text-gray-400 text-[11px] uppercase tracking-wider">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Total Balance</th>
                  <th className="py-3 px-4">Reserved</th>
                  <th className="py-3 px-4">Available</th>
                  <th className="py-3 px-4 text-right">Adjust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {topHolders.map((h) => (
                  <tr key={h.id} className="hover:bg-gray-800/20">
                    <td className="py-3 px-4">
                      <p className="font-bold text-white">@{h.username}</p>
                      <p className="text-[11px] text-gray-400">{h.email}</p>
                    </td>
                    <td className="py-3 px-4 font-bold text-amber-300">{h.rewardPoints} pts</td>
                    <td className="py-3 px-4 text-gray-400">{h.reservedPoints} pts</td>
                    <td className="py-3 px-4 font-bold text-emerald-400">{h.availablePoints} pts</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => {
                          setAdjustTarget(h);
                          setAdjustDelta('50');
                          setAdjustReason('Bonus reward');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-300 hover:bg-blue-600/30 text-xs font-semibold"
                      >
                        <PlusCircle size={12} />
                        <span>Adjust</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Refund Confirmation Modal */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleRefund}
            className="bg-[#161f30] border border-red-800/60 rounded-3xl p-6 max-w-md w-full text-white space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-red-300">Issue Refund & Revoke Subscription</h3>
              <button type="button" onClick={() => setRefundTarget(null)} className="text-gray-400 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-gray-300">
              Refund payment <strong>{refundTarget.id}</strong> for @{refundTarget.username} (¥
              {refundTarget.amount?.toLocaleString()}, {refundTarget.pointsRedeemed || 0} pts redeemed). Any redeemed
              points will be returned to the user balance.
            </p>
            <div>
              <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Refund Reason</label>
              <input
                type="text"
                required
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 py-2 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl text-xs"
              >
                {busy ? 'Refunding...' : 'Confirm Refund'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Adjust Points Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleAdjustPoints}
            className="bg-[#161f30] border border-gray-700 rounded-3xl p-6 max-w-md w-full text-white space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Adjust Points: @{adjustTarget.username}</h3>
              <button type="button" onClick={() => setAdjustTarget(null)} className="text-gray-400 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">
                Points Delta (negative to deduct)
              </label>
              <input
                type="number"
                required
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] text-gray-400 uppercase font-semibold mb-1">Audit Reason</label>
              <input
                type="text"
                required
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                className="w-full px-3 py-2 bg-[#0f172a] border border-gray-700 rounded-xl text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="flex-1 py-2 border border-gray-700 rounded-xl text-xs hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 py-2 bg-amber-500 hover:bg-amber-400 text-black font-bold rounded-xl text-xs"
              >
                {busy ? 'Applying...' : 'Apply Adjustment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
