import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Crown,
  Gift,
  Bot,
  Calendar,
  Share2,
  ShieldCheck,
  CreditCard,
  Coins,
  Store,
  Wallet,
  AlertCircle,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import {
  subscriptionApi,
  PremiumPlanKey,
  SupportedPaymentMethod,
  SubscriptionStatus,
  PricingMetadata,
} from '../services/subscriptionApi';

interface PremiumModalProps {
  isOpen: boolean;
  onClose: () => void;
  featureName?: 'Food Kuji' | 'Savoru AI' | 'Meal Planner' | 'Post' | string;
  onUpgraded?: () => void;
}

type PointsMode = 'none' | 'all' | 'custom';

export const PremiumModal: React.FC<PremiumModalProps> = ({
  isOpen,
  onClose,
  featureName = 'this feature',
  onUpgraded,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<PremiumPlanKey>('yearly');
  const [pointsMode, setPointsMode] = useState<PointsMode>('none');
  const [customPointsInput, setCustomPointsInput] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<SupportedPaymentMethod>('auto');

  const [statusData, setStatusData] = useState<SubscriptionStatus | null>(null);
  const [pricingData, setPricingData] = useState<PricingMetadata | null>(null);
  const [loadingInit, setLoadingInit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setFeedback(null);

    const loadModalData = async () => {
      try {
        setLoadingInit(true);
        const [statusRes, pricingRes] = await Promise.all([
          subscriptionApi.getStatus(),
          subscriptionApi.getPricing(),
        ]);
        if (!active) return;
        setStatusData(statusRes);
        setPricingData(pricingRes);

        const avail = statusRes?.availablePoints || 0;
        if (avail > 0) {
          setPointsMode('all');
          setCustomPointsInput(String(avail));
        } else {
          setPointsMode('none');
          setCustomPointsInput('0');
        }
      } catch {
        // Keep safe defaults
      } finally {
        if (active) setLoadingInit(false);
      }
    };

    loadModalData();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      active = false;
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const availablePoints = statusData?.availablePoints ?? 0;
  const reservedPoints = statusData?.reservedPoints ?? 0;
  const stripeConfigured = pricingData?.stripeConfigured ?? false;

  // Authoritative JPY pricing matching backend server/pricing.ts
  const planPricing = useMemo(() => {
    if (selectedPlan === 'yearly') {
      return {
        planName: 'SAVORU Premium Yearly',
        originalPriceJpy: pricingData?.plans?.yearly?.originalPriceJpy ?? 5988,
        discountPercent: pricingData?.plans?.yearly?.discountPercent ?? 25,
        discountAmountJpy: pricingData?.plans?.yearly?.discountAmountJpy ?? 1497,
        discountedPriceJpy: pricingData?.plans?.yearly?.finalPriceJpy ?? 4491,
        intervalLabel: 'year',
      };
    }
    return {
      planName: 'SAVORU Premium Monthly',
      originalPriceJpy: pricingData?.plans?.monthly?.originalPriceJpy ?? 499,
      discountPercent: 0,
      discountAmountJpy: 0,
      discountedPriceJpy: pricingData?.plans?.monthly?.finalPriceJpy ?? 499,
      intervalLabel: 'month',
    };
  }, [selectedPlan, pricingData]);

  const maxRedeemablePoints = Math.min(availablePoints, planPricing.discountedPriceJpy);

  const parsedCustomPoints = useMemo(() => {
    if (customPointsInput.trim() === '') return 0;
    const num = Number(customPointsInput);
    if (!Number.isFinite(num) || num < 0) return -1;
    return Math.floor(num);
  }, [customPointsInput]);

  const pointsValidationError = useMemo(() => {
    if (pointsMode !== 'custom') return null;
    if (parsedCustomPoints < 0) return 'Enter a valid whole number of points (0 or higher).';
    if (parsedCustomPoints > availablePoints) {
      return `You only have ${availablePoints.toLocaleString()} available points.`;
    }
    if (parsedCustomPoints > planPricing.discountedPriceJpy) {
      return `Maximum redeemable for this plan is ${planPricing.discountedPriceJpy.toLocaleString()} points (¥${planPricing.discountedPriceJpy.toLocaleString()}).`;
    }
    return null;
  }, [pointsMode, parsedCustomPoints, availablePoints, planPricing.discountedPriceJpy]);

  const pointsToRedeem = useMemo(() => {
    if (pointsMode === 'none') return 0;
    if (pointsMode === 'all') return maxRedeemablePoints;
    if (pointsValidationError || parsedCustomPoints < 0) return 0;
    return Math.min(parsedCustomPoints, maxRedeemablePoints);
  }, [pointsMode, maxRedeemablePoints, pointsValidationError, parsedCustomPoints]);

  // 1 Point = ¥1, applied AFTER the 25% yearly discount (if yearly)
  const pointsYenValue = pointsToRedeem * 1;
  const remainingAmountJpy = Math.max(0, planPricing.discountedPriceJpy - pointsYenValue);

  if (!isOpen) return null;

  const isAuthenticated = Boolean(
    localStorage.getItem('savoru_user_token') ||
      localStorage.getItem('accessToken')
  );

  const handleCheckout = async () => {
    setFeedback(null);

    if (!isAuthenticated) {
      setFeedback({
        type: 'error',
        text: 'Please sign in to your SAVORU account before purchasing Premium or redeeming reward points.',
      });
      return;
    }

    if (pointsValidationError) {
      setFeedback({ type: 'error', text: pointsValidationError });
      return;
    }

    try {
      setSubmitting(true);

      // First verify quote on backend so client and server agree 100%
      await subscriptionApi.getQuote({
        plan: selectedPlan,
        pointsToRedeem,
        useAllPoints: pointsMode === 'all',
      });

      const res = await subscriptionApi.createCheckoutSession({
        plan: selectedPlan,
        pointsToRedeem,
        useAllPoints: pointsMode === 'all',
        paymentMethod: remainingAmountJpy === 0 ? 'auto' : paymentMethod,
        idempotencyKey: `chk-${selectedPlan}-${pointsToRedeem}-${Date.now()}`,
      });

      if (res.mode === 'points' && res.activated) {
        setFeedback({
          type: 'success',
          text:
            res.message ||
            `Premium activated! Redeemed ${pointsToRedeem.toLocaleString()} points (¥${pointsYenValue.toLocaleString()}).`,
        });
        if (res.status) {
          setStatusData(res.status);
        }
        if (onUpgraded) {
          onUpgraded();
        }
        setTimeout(() => {
          onClose();
        }, 1600);
        return;
      }

      if (res.checkoutUrl || res.url) {
        window.location.href = (res.checkoutUrl || res.url)!;
        return;
      }

      setFeedback({
        type: 'error',
        text: 'Checkout session did not return a payment URL. No points were deducted.',
      });
    } catch (err: any) {
      console.error('Subscription checkout error:', err);
      const errMsg =
        err.response?.data?.message ||
        err.response?.data?.error ||
        'Unable to process checkout. Please try again.';
      setFeedback({ type: 'error', text: errMsg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="savoru-premium-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 pt-[max(0.625rem,env(safe-area-inset-top))] pb-[max(0.625rem,env(safe-area-inset-bottom))]"
      style={{ letterSpacing: 'normal', wordSpacing: 'normal' }}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-xs transition-opacity animate-in fade-in"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="relative box-border w-full max-w-[440px] sm:max-w-xl md:max-w-2xl bg-white text-gray-900 text-left font-sans tracking-normal leading-normal rounded-2xl sm:rounded-3xl shadow-2xl border border-amber-200 overflow-hidden z-10 animate-in zoom-in-95 duration-200 flex flex-col max-h-[calc(100dvh-1.25rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] sm:max-h-[92dvh]">
        {/* Decorative Top Banner */}
        <div className="shrink-0 relative bg-gradient-to-r from-[#17382f] via-[#1f4b3e] to-amber-700 px-4 py-4 sm:p-5 text-white text-center">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="absolute top-3 end-3 sm:top-4 sm:end-4 p-2 rounded-full bg-black/25 hover:bg-black/45 text-white/90 hover:text-white transition min-w-[36px] min-h-[36px] flex items-center justify-center"
          >
            <X size={18} />
          </button>

          <div className="inline-flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-amber-400 to-amber-200 text-black shadow-lg shadow-amber-500/30 mb-2 ring-4 ring-white/20">
            <Crown size={22} className="fill-black/20" />
          </div>

          <h2
            id="savoru-premium-modal-title"
            className="text-lg sm:text-xl font-black tracking-normal leading-tight text-white px-8"
          >
            SAVORU Premium Membership
          </h2>
          <p className="text-xs leading-relaxed tracking-normal text-gray-200 mt-1 max-w-md mx-auto">
            Unlock unlimited access to <span className="text-amber-300 font-semibold">{featureName}</span>, Savoru AI, Food Kuji, Meal Planner & Community Posts.
          </p>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 min-h-0 p-3.5 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] overflow-y-auto overscroll-contain space-y-4 tracking-normal leading-normal text-left">
          {feedback && (
            <div
              className={`p-3 rounded-xl text-xs leading-relaxed flex items-start gap-2 border ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : feedback.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
              ) : (
                <AlertCircle size={16} className="text-red-600 flex-shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <p className="break-words">{feedback.text}</p>
                {!isAuthenticated && (
                  <a
                    href="#/auth"
                    onClick={onClose}
                    className="inline-block mt-1 font-bold underline text-amber-700"
                  >
                    Go to Sign In / Register →
                  </a>
                )}
              </div>
            </div>
          )}

          {/* 1. Package Selection */}
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-wide text-gray-600 mb-2.5">
              1. Select Premium Package
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Monthly Package: ¥499/mo, NO discount */}
              <button
                type="button"
                onClick={() => setSelectedPlan('monthly')}
                className={`min-w-0 p-3.5 sm:p-4 rounded-2xl border-2 text-left transition relative ${
                  selectedPlan === 'monthly'
                    ? 'border-[var(--color-brand-primary)] bg-emerald-50/40 shadow-xs'
                    : 'border-gray-200 hover:border-gray-300 bg-white'
                }`}
              >
                <div className="text-xs font-bold text-gray-500 uppercase tracking-normal">
                  Monthly Premium
                </div>
                <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tracking-normal">
                  <span className="text-2xl font-black text-gray-900 tabular-nums whitespace-nowrap">
                    ¥{pricingData?.plans?.monthly?.finalPriceJpy?.toLocaleString() ?? '499'}
                  </span>
                  <span className="text-xs text-gray-500 whitespace-nowrap">/ month</span>
                </div>
                <div className="text-xs text-gray-600 mt-1.5 leading-snug tracking-normal">
                  Full monthly price • No discount
                </div>
                <div className="text-xs text-amber-700 font-semibold mt-1 leading-snug tracking-normal">
                  Or <span className="tabular-nums whitespace-nowrap">499 pts</span> for full point payment
                </div>
              </button>

              {/* Yearly Package: ¥5,988 -> 25% OFF -> ¥4,491 (Save ¥1,497) */}
              <button
                type="button"
                onClick={() => setSelectedPlan('yearly')}
                className={`min-w-0 p-3.5 sm:p-4 rounded-2xl border-2 text-left transition relative ${
                  selectedPlan === 'yearly'
                    ? 'border-amber-500 bg-amber-50/50 shadow-xs'
                    : 'border-gray-200 hover:border-gray-300 bg-white'
                }`}
              >
                {/* In-flow on small mobile so it never overlaps title; floating pill on sm+ desktop */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1 sm:mb-0">
                  <div className="text-xs font-bold text-gray-500 uppercase tracking-normal">
                    Yearly Premium
                  </div>
                  <span className="sm:absolute sm:-top-2.5 sm:right-3 inline-flex items-center px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-red-500 text-white text-[10px] font-extrabold uppercase tracking-normal whitespace-nowrap shadow-xs">
                    25% OFF • Save{' '}
                    <span className="ms-1 tabular-nums">
                      ¥{(pricingData?.plans?.yearly?.discountAmountJpy ?? 1497).toLocaleString()}
                    </span>
                  </span>
                </div>

                <div className="mt-1 sm:mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tracking-normal">
                  <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
                    <span className="text-2xl font-black text-gray-900 tabular-nums">
                      ¥{(pricingData?.plans?.yearly?.finalPriceJpy ?? 4491).toLocaleString()}
                    </span>
                    <span className="text-xs text-gray-500">/ year</span>
                  </span>
                  <span className="text-xs text-gray-400 line-through tabular-nums whitespace-nowrap">
                    ¥{(pricingData?.plans?.yearly?.originalPriceJpy ?? 5988).toLocaleString()}
                  </span>
                </div>

                <div className="text-xs text-emerald-700 font-semibold mt-1.5 leading-snug tracking-normal">
                  Save{' '}
                  <span className="tabular-nums whitespace-nowrap">
                    ¥{(pricingData?.plans?.yearly?.discountAmountJpy ?? 1497).toLocaleString()}
                  </span>{' '}
                  (
                  <span className="tabular-nums whitespace-nowrap">¥374/mo</span> equivalent)
                </div>
                <div className="text-xs text-amber-700 font-semibold mt-1 leading-snug tracking-normal">
                  Or <span className="tabular-nums whitespace-nowrap">4,491 pts</span> for full point payment
                </div>
              </button>
            </div>
          </div>

          {/* 2. Reward Points Redemption */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50/60 border border-amber-200/80 space-y-3 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Coins size={16} />
                </div>
                <div className="min-w-0 flex-1 space-y-1 tracking-normal">
                  <div className="text-xs sm:text-[13px] font-extrabold text-gray-900 leading-snug">
                    Redeem Reward Points
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-700 font-medium">
                    <span className="whitespace-nowrap tabular-nums">1 Point = ¥1</span>
                    <span aria-hidden="true" className="text-gray-400">•</span>
                    <span className="whitespace-nowrap tabular-nums">100 Points = ¥100</span>
                  </div>
                  <div className="text-xs text-gray-600 leading-snug">
                    <span>Available: </span>
                    <span className="font-bold text-amber-800 tabular-nums whitespace-nowrap">
                      {loadingInit ? '...' : `${availablePoints.toLocaleString()} pts`}
                    </span>{' '}
                    <span className="tabular-nums whitespace-nowrap">
                      (= ¥{availablePoints.toLocaleString()})
                    </span>
                    {reservedPoints > 0 && (
                      <span className="block sm:inline sm:ml-1.5 text-amber-700 text-[11px]">
                        ({reservedPoints.toLocaleString()} pts reserved in pending checkout)
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white border border-amber-200 text-amber-800 self-start flex-shrink-0 whitespace-nowrap tracking-normal">
                +1 pt per published post
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPointsMode('none');
                  setCustomPointsInput('0');
                }}
                className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold border transition tracking-normal text-center whitespace-nowrap ${
                  pointsMode === 'none'
                    ? 'bg-gray-900 text-white border-gray-900'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                }`}
              >
                Don't Use Points
              </button>

              <button
                type="button"
                disabled={availablePoints <= 0}
                onClick={() => {
                  setPointsMode('all');
                  setCustomPointsInput(String(maxRedeemablePoints));
                }}
                className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold border transition disabled:opacity-40 tracking-normal text-center whitespace-nowrap tabular-nums ${
                  pointsMode === 'all'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                }`}
              >
                Use All ({maxRedeemablePoints.toLocaleString()} pts)
              </button>

              <button
                type="button"
                disabled={availablePoints <= 0}
                onClick={() => {
                  setPointsMode('custom');
                  if (customPointsInput === '0' && availablePoints > 0) {
                    setCustomPointsInput(String(Math.min(100, maxRedeemablePoints)));
                  }
                }}
                className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold border transition disabled:opacity-40 tracking-normal text-center whitespace-nowrap ${
                  pointsMode === 'custom'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                }`}
              >
                Custom Points
              </button>
            </div>

            {pointsMode === 'custom' && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="number"
                    min={0}
                    max={maxRedeemablePoints}
                    step={1}
                    value={customPointsInput}
                    onChange={(e) => setCustomPointsInput(e.target.value)}
                    placeholder="Enter points to redeem"
                    className="min-w-0 flex-1 px-3 py-2 min-h-[42px] rounded-xl text-[16px] sm:text-sm bg-white border border-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-400 font-bold text-gray-900 tabular-nums tracking-normal"
                  />
                  <button
                    type="button"
                    onClick={() => setCustomPointsInput(String(maxRedeemablePoints))}
                    className="shrink-0 min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 transition whitespace-nowrap tabular-nums"
                  >
                    Max ({maxRedeemablePoints.toLocaleString()})
                  </button>
                </div>
                {pointsValidationError && (
                  <p className="text-xs text-red-600 font-semibold leading-snug">{pointsValidationError}</p>
                )}
              </div>
            )}
          </div>

          {/* 3. Checkout Breakdown Summary */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-2.5 text-xs sm:text-[13px] tracking-normal leading-snug min-w-0">
            <div className="font-bold uppercase tracking-wide text-gray-600 text-[11px] pb-1.5 border-b border-gray-200">
              Checkout Summary
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-gray-700">
              <span className="text-left">Selected Package</span>
              <span className="font-bold text-gray-900 text-right">{planPricing.planName}</span>
            </div>

            <div className="flex items-start justify-between gap-x-3 text-gray-700">
              <span className="min-w-0 flex-1 text-left">Original Price</span>
              <span className="shrink-0 font-semibold text-gray-900 text-right tabular-nums whitespace-nowrap">
                ¥{planPricing.originalPriceJpy.toLocaleString()}
              </span>
            </div>

            <div className="flex items-start justify-between gap-x-3 text-gray-700">
              <span className="min-w-0 flex-1 text-left">
                Applicable Discount{' '}
                {planPricing.discountPercent > 0 ? `(${planPricing.discountPercent}% Direct Yearly)` : '(None on Monthly)'}
              </span>
              <span
                className={`shrink-0 text-right tabular-nums whitespace-nowrap ${
                  planPricing.discountAmountJpy > 0 ? 'font-bold text-emerald-700' : 'text-gray-400'
                }`}
              >
                {planPricing.discountAmountJpy > 0
                  ? `-¥${planPricing.discountAmountJpy.toLocaleString()}`
                  : '¥0'}
              </span>
            </div>

            {planPricing.discountAmountJpy > 0 && (
              <div className="flex items-start justify-between gap-x-3 text-gray-700">
                <span className="min-w-0 flex-1 text-left">Price After Yearly Discount</span>
                <span className="shrink-0 font-bold text-gray-900 text-right tabular-nums whitespace-nowrap">
                  ¥{planPricing.discountedPriceJpy.toLocaleString()}
                </span>
              </div>
            )}

            <div className="flex items-start justify-between gap-x-3 text-gray-700">
              <span className="min-w-0 flex-1 text-left">Available Points</span>
              <span className="shrink-0 font-semibold text-gray-900 text-right tabular-nums whitespace-nowrap">
                {availablePoints.toLocaleString()} pts
              </span>
            </div>

            <div className="flex items-start justify-between gap-x-3 text-gray-700">
              <span className="min-w-0 flex-1 text-left">Points to Redeem</span>
              <span className="shrink-0 font-bold text-amber-700 text-right tabular-nums whitespace-nowrap">
                {pointsToRedeem.toLocaleString()} pts
              </span>
            </div>

            <div className="flex items-start justify-between gap-x-3 text-gray-700">
              <span className="min-w-0 flex-1 text-left">
                Yen Value of Redeemed Points <span className="whitespace-nowrap">(1 pt = ¥1)</span>
              </span>
              <span
                className={`shrink-0 text-right tabular-nums whitespace-nowrap ${
                  pointsYenValue > 0 ? 'font-bold text-amber-700' : 'text-gray-400'
                }`}
              >
                {pointsYenValue > 0 ? `-¥${pointsYenValue.toLocaleString()}` : '¥0'}
              </span>
            </div>

            <div className="flex items-start justify-between gap-x-3 text-gray-700 pt-2 border-t border-gray-200">
              <span className="min-w-0 flex-1 text-left">Remaining Payment Amount</span>
              <span className="shrink-0 font-bold text-gray-900 text-right tabular-nums whitespace-nowrap">
                ¥{remainingAmountJpy.toLocaleString()}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm font-black text-gray-900 pt-1">
              <span className="text-left">Final Checkout Total</span>
              <span className="text-base sm:text-lg text-[var(--color-brand-primary)] text-right tabular-nums whitespace-nowrap">
                ¥{remainingAmountJpy.toLocaleString()}
                {pointsToRedeem > 0 && (
                  <span className="text-xs font-semibold text-amber-700 ml-1.5 whitespace-nowrap">
                    (+ {pointsToRedeem.toLocaleString()} pts)
                  </span>
                )}
              </span>
            </div>
          </div>

          {/* 4. Payment Method Selector (Only when remaining > ¥0) */}
          {remainingAmountJpy > 0 ? (
            <div className="space-y-2 min-w-0">
              <div className="text-xs font-bold uppercase tracking-wide text-gray-600">
                2. Select Payment Method
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('auto')}
                  className={`min-w-0 p-3 rounded-xl border text-left transition flex items-start gap-2.5 ${
                    paymentMethod === 'auto'
                      ? 'border-[var(--color-brand-primary)] bg-emerald-50/40'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <Wallet size={16} className="text-emerald-700 mt-0.5 flex-shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-gray-900">All Supported</div>
                    <div className="text-[11px] text-gray-500 leading-snug">Card, Konbini, PayPay</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('card')}
                  className={`min-w-0 p-3 rounded-xl border text-left transition flex items-start gap-2.5 ${
                    paymentMethod === 'card'
                      ? 'border-[var(--color-brand-primary)] bg-emerald-50/40'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <CreditCard size={16} className="text-blue-700 mt-0.5 flex-shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-gray-900">Visa / Cards</div>
                    <div className="text-[11px] text-gray-500 leading-snug">Visa, Mastercard, JCB</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('konbini')}
                  className={`min-w-0 p-3 rounded-xl border text-left transition flex items-start gap-2.5 ${
                    paymentMethod === 'konbini'
                      ? 'border-[var(--color-brand-primary)] bg-emerald-50/40'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <Store size={16} className="text-amber-700 mt-0.5 flex-shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-gray-900">Konbini (コンビニ)</div>
                    <div className="text-[11px] text-gray-500 leading-snug">7-Eleven, Lawson, FamilyMart</div>
                  </div>
                </button>
              </div>

              {!stripeConfigured && !loadingInit && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2 leading-relaxed">
                  <AlertCircle size={15} className="text-amber-600 flex-shrink-0 mt-0.5" />
                  <span className="min-w-0">
                    Stripe payment keys are not configured on this server. External card/Konbini charges cannot be completed until configured, or redeem 100% of the plan with reward points.
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2 leading-relaxed">
              <Sparkles size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
              <span className="min-w-0">
                <strong>Full Point Payment Selected:</strong> Pay 100% with{' '}
                <span className="tabular-nums whitespace-nowrap">
                  {pointsToRedeem.toLocaleString()} reward points
                </span>{' '}
                (<span className="tabular-nums whitespace-nowrap">¥0</span> external charge).
              </span>
            </div>
          )}

          {/* Compact Feature Benefits */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-gray-700 tracking-normal">
            <div className="min-w-0 p-2.5 bg-gray-50 rounded-xl flex items-center gap-1.5 border border-gray-100">
              <Gift size={14} className="text-amber-600 flex-shrink-0" />
              <span className="truncate">Unlimited Kuji</span>
            </div>
            <div className="min-w-0 p-2.5 bg-gray-50 rounded-xl flex items-center gap-1.5 border border-gray-100">
              <Bot size={14} className="text-emerald-600 flex-shrink-0" />
              <span className="truncate">Unlimited AI</span>
            </div>
            <div className="min-w-0 p-2.5 bg-gray-50 rounded-xl flex items-center gap-1.5 border border-gray-100">
              <Calendar size={14} className="text-indigo-600 flex-shrink-0" />
              <span className="truncate">Unlimited Planner</span>
            </div>
            <div className="min-w-0 p-2.5 bg-gray-50 rounded-xl flex items-center gap-1.5 border border-gray-100">
              <Share2 size={14} className="text-purple-600 flex-shrink-0" />
              <span className="truncate">Unlimited Posts</span>
            </div>
          </div>

          {/* Primary Action Button */}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleCheckout}
              disabled={submitting || Boolean(pointsValidationError)}
              className="w-full min-h-[48px] py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 hover:from-amber-600 hover:to-amber-800 text-white font-black text-sm leading-snug text-center shadow-lg shadow-amber-500/25 transition flex items-center justify-center gap-2 disabled:opacity-50 tracking-normal"
            >
              {submitting ? (
                <span>Processing Checkout...</span>
              ) : remainingAmountJpy === 0 ? (
                <>
                  <Coins size={18} className="flex-shrink-0" />
                  <span>
                    Redeem{' '}
                    <span className="tabular-nums whitespace-nowrap">
                      {pointsToRedeem.toLocaleString()} Points
                    </span>{' '}
                    — Activate Premium (<span className="tabular-nums whitespace-nowrap">¥0</span> due)
                  </span>
                </>
              ) : (
                <>
                  <Crown size={18} className="flex-shrink-0" />
                  <span>
                    Proceed to Checkout —{' '}
                    <span className="tabular-nums whitespace-nowrap">
                      ¥{remainingAmountJpy.toLocaleString()}
                    </span>
                    {pointsToRedeem > 0 && (
                      <span className="whitespace-nowrap">
                        {' '}
                        (after -{pointsToRedeem.toLocaleString()} pts)
                      </span>
                    )}
                  </span>
                </>
              )}
            </button>

            <div className="flex items-start sm:items-center justify-center gap-2 text-[11px] text-gray-500 leading-relaxed text-left sm:text-center">
              <ShieldCheck size={14} className="text-emerald-600 flex-shrink-0 mt-0.5 sm:mt-0" />
              <span>
                Reserved points are only deducted after verified payment confirmation and restored automatically if payment fails or expires.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PremiumModal;
