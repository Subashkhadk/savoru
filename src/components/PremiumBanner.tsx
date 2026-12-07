import React from 'react';
import { Crown, Gift, Lock } from 'lucide-react';

interface PremiumBannerProps {
  remaining: number;
  limit: number;
  featureName: string;
  isPremium: boolean;
  onUpgrade: () => void;
  monthlyReset?: boolean;
}

export const PremiumBanner: React.FC<PremiumBannerProps> = ({
  remaining,
  limit,
  featureName,
  isPremium,
  onUpgrade,
  monthlyReset = false,
}) => {
  if (isPremium) {
    return (
      <div className="w-full mb-4 p-3 bg-gradient-to-r from-amber-500/20 via-yellow-500/10 to-amber-500/20 border border-amber-400/50 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-amber-200 text-xs shadow-md tracking-normal">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Crown size={16} className="text-amber-400 flex-shrink-0" />
          <span className="font-bold whitespace-nowrap">Premium Active</span>
          <span className="text-amber-300/80 truncate">• Unlimited {featureName}</span>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-amber-400/30 text-amber-300 text-[10px] font-black uppercase flex-shrink-0">
          PRO
        </span>
      </div>
    );
  }

  const isExhausted = remaining <= 0;

  return (
    <div
      className={`w-full mb-4 p-3.5 ${
        isExhausted ? 'bg-red-900/20 border-red-500/50' : 'bg-[#14141c]/90 border-gray-800'
      } border rounded-2xl flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 shadow-md tracking-normal`}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div
          className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
            !isExhausted ? 'bg-amber-500/20 text-amber-400' : 'bg-red-500/20 text-red-400'
          }`}
        >
          {!isExhausted ? <Gift size={16} /> : <Lock size={16} />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-gray-200 leading-snug tabular-nums">
            {!isExhausted
              ? `${remaining}/${limit} Free ${monthlyReset ? 'Monthly' : 'Lifetime'} Uses Remaining`
              : `Free ${monthlyReset ? 'Monthly' : 'Lifetime'} Quota Exhausted (${limit}/${limit} used)`}
          </div>
          <div className="text-[11px] text-gray-400 leading-snug mt-0.5">
            {!isExhausted
              ? `Free tier includes ${limit} ${monthlyReset ? 'monthly' : 'lifetime'} uses`
              : `Unlock unlimited access with SAVORU Premium`}
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={onUpgrade}
        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black text-xs font-black shadow-md transition flex items-center justify-center gap-1.5 flex-shrink-0 min-h-[38px] whitespace-nowrap"
      >
        <Crown size={13} />
        <span>Upgrade</span>
      </button>
    </div>
  );
};
