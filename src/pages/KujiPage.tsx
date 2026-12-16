import { useState, useMemo, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Gift,
  JapaneseYen,
  RotateCcw,
  ChevronRight,
  Crown,
  Lock,
  UtensilsCrossed,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import SoundToggle from '../components/SoundToggle';
import KujiParticles from '../components/KujiParticles';
import { PremiumBanner } from '../components/PremiumBanner';
import PremiumModal from '../components/PremiumModal';
import { subscriptionApi, SubscriptionStatus } from '../services/subscriptionApi';
import { kujiService, KujiDishDto } from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { useSocialEvent } from '../context/AuthContext';

export type KujiPrize = KujiDishDto;

// Web Audio API synthesizer for realistic mechanical & reveal sound effects
function playSound(type: 'shake' | 'S' | 'A' | 'normal' | 'click') {
  const isSoundOn = localStorage.getItem('soundEnabled') !== 'false';
  if (!isSoundOn) return;

  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();

    if (type === 'click') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } else if (type === 'shake') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(260, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } else if (type === 'S') {
      const freqs = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.09);
        gain.gain.setValueAtTime(0, ctx.currentTime + idx * 0.09);
        gain.gain.linearRampToValueAtTime(0.22, ctx.currentTime + idx * 0.09 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.09 + 0.9);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + idx * 0.09);
        osc.stop(ctx.currentTime + idx * 0.09 + 0.95);
      });
    } else if (type === 'A') {
      const freqs = [440.0, 554.37, 659.25, 880.0];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.08);
        gain.gain.setValueAtTime(0, ctx.currentTime + idx * 0.08);
        gain.gain.linearRampToValueAtTime(0.2, ctx.currentTime + idx * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.08 + 0.65);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + idx * 0.08);
        osc.stop(ctx.currentTime + idx * 0.08 + 0.7);
      });
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.3);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    }
  } catch {
    // AudioContext blocked or not allowed, ignore silently
  }
}

export default function KujiPage() {
  const [budget, setBudget] = useState('1000');
  const [allDishes, setAllDishes] = useState<KujiDishDto[]>([]);
  const [budgetTiers, setBudgetTiers] = useState<string[]>([]);
  const [poolLoading, setPoolLoading] = useState(true);
  const [drawError, setDrawError] = useState<string | null>(null);
  const [brokenResultImage, setBrokenResultImage] = useState(false);

  const [result, setResult] = useState<KujiPrize | null>(null);
  const [stage, setStage] = useState<'idle' | 'shaking' | 'revealing'>('idle');
  const [lastDrawnHistory, setLastDrawnHistory] = useState<KujiPrize[]>([]);
  const [subStatus, setSubStatus] = useState<SubscriptionStatus | null>(null);
  const [showPremiumModal, setShowPremiumModal] = useState(false);

  const loadSubscription = useCallback(async () => {
    try {
      const data = await subscriptionApi.getStatus();
      setSubStatus(data);
    } catch {
      // guest fallback
    }
  }, []);

  const loadKujiPool = useCallback(async () => {
    try {
      const res = await kujiService.getDishes();
      const dishes = res.data.dishes || [];
      const tiers = res.data.budgetTiers || [];
      setAllDishes(dishes);
      setBudgetTiers(tiers);
      setBudget((prev) => {
        if (tiers.length > 0 && !tiers.includes(prev)) {
          return tiers.includes('1000') ? '1000' : tiers[0];
        }
        return prev;
      });
    } catch {
      // keep existing state
    } finally {
      setPoolLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSubscription();
    loadKujiPool();
  }, [loadSubscription, loadKujiPool]);

  useSocialEvent('cms:updated', (payload) => {
    if (!payload?.section || payload.section === 'kuji') {
      loadKujiPool();
    }
  });

  const { t } = useTranslation();
  const { formatNumber } = useLanguage();

  // Active prizes matched to the selected or nearest available budget tier
  const currentPrizes = useMemo(() => {
    if (allDishes.length === 0) return [];
    const exact = allDishes.filter((d) => String(d.budgetTier) === String(budget));
    if (exact.length > 0) return exact;
    const numericBudget = Number(String(budget).replace(/[^\d]/g, '')) || 1000;
    const sortedTiers = budgetTiers
      .map((tVal) => Number(tVal))
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b);
    let matchedTier = sortedTiers[0];
    for (const tierNum of sortedTiers) {
      if (tierNum <= numericBudget) matchedTier = tierNum;
    }
    const matched = allDishes.filter((d) => Number(d.budgetTier) === matchedTier);
    return matched.length > 0 ? matched : allDishes;
  }, [allDishes, budget, budgetTiers]);

  // Trigger draw logic using real DB catalog & quota enforcement
  const handleDraw = async (forcedPrize?: KujiPrize) => {
    if (stage !== 'idle') return;
    if (allDishes.length === 0) {
      setDrawError('No active Food Kuji dishes are available right now.');
      return;
    }

    setDrawError(null);
    setBrokenResultImage(false);

    if (subStatus && !subStatus.isPremium && (subStatus.remainingUses?.kuji ?? 0) <= 0) {
      setShowPremiumModal(true);
      return;
    }

    try {
      const consumeRes = await subscriptionApi.consumeFeature('kuji');
      if (subStatus && !subStatus.isPremium) {
        setSubStatus({
          ...subStatus,
          remainingUses: {
            ...subStatus.remainingUses,
            kuji: consumeRes.remaining,
          },
          usage: {
            ...subStatus.usage,
            kujiUses: consumeRes.currentUsage,
          },
        });
      }
    } catch (err: any) {
      if (err.response?.status === 403 || err.response?.data?.error === 'QUOTA_EXCEEDED') {
        setShowPremiumModal(true);
        return;
      }
    }

    playSound('click');
    setStage('shaking');
    setResult(null);

    const shakeInterval = setInterval(() => {
      playSound('shake');
    }, 380);

    let drawnPrize: KujiPrize | null = forcedPrize || null;
    if (!drawnPrize) {
      try {
        const res = await kujiService.draw(budget);
        drawnPrize = res.data.prize;
      } catch (err: any) {
        clearInterval(shakeInterval);
        setStage('idle');
        setDrawError(err.response?.data?.error || 'Could not draw a Food Kuji dish right now.');
        return;
      }
    }

    setTimeout(() => {
      clearInterval(shakeInterval);
      if (!drawnPrize) {
        setStage('idle');
        return;
      }

      setResult(drawnPrize);
      setLastDrawnHistory((prev) => [drawnPrize!, ...prev.slice(0, 4)]);
      setStage('revealing');

      if (drawnPrize.rarity === 'S') {
        playSound('S');
      } else if (drawnPrize.rarity === 'A') {
        playSound('A');
      } else {
        playSound('normal');
      }
    }, 2400);
  };

  const rarityColorBadge = (rarity: string) => {
    switch (rarity) {
      case 'S':
        return 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 text-black shadow-[0_0_15px_rgba(250,204,21,0.6)] font-black';
      case 'A':
        return 'bg-gradient-to-r from-red-500 to-amber-500 text-white shadow-[0_0_12px_rgba(239,68,68,0.5)] font-bold';
      case 'B':
        return 'bg-gradient-to-r from-blue-500 to-indigo-600 text-white font-semibold';
      default:
        return 'bg-gray-700 text-gray-200';
    }
  };

  const quickTiers = budgetTiers.length > 0 ? budgetTiers : ['500', '1000', '1500', '2000', '3000', '5000'];

  return (
    <div className="min-h-[calc(100dvh-10rem)] w-full bg-[#070709] text-white p-4 sm:p-6 lg:p-8 rounded-3xl flex flex-col items-center justify-start relative overflow-hidden">
      {/* Background Japanese pattern & atmospheric glow */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-950/25 via-[#070709] to-black opacity-80 pointer-events-none" />
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header & Controls */}
      <div className="z-10 w-full flex flex-col items-center">
        <div className="w-full flex flex-wrap justify-between items-center gap-2 mb-6">
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 bg-red-950/80 border border-red-700/60 rounded-full text-xs text-red-300 tracking-normal sm:tracking-wider font-semibold">
              🎌 SAVORU KUJI • TEAM PINNACLE
            </span>
          </div>
          <div className="flex items-center gap-3">
            <SoundToggle />
          </div>
        </div>

        {/* Hero Title */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-6 px-1"
        >
          <div className="inline-flex items-center justify-center gap-1.5 sm:gap-2 mb-2">
            <Sparkles className="text-amber-400 animate-pulse flex-shrink-0" size={18} />
            <h1 className="text-xl sm:text-3xl font-serif font-black tracking-normal sm:tracking-wide leading-snug bg-gradient-to-r from-amber-200 via-yellow-400 to-amber-500 bg-clip-text text-transparent">
              「予算別フードくじ」 • {t('kuji.title')}
            </h1>
            <Sparkles className="text-amber-400 animate-pulse flex-shrink-0" size={18} />
          </div>
          <p className="text-gray-400 text-xs sm:text-sm font-normal leading-relaxed">
            {t('kuji.subtitle')}
          </p>
        </motion.div>

        {/* Subscription & Lifetime Quota Badge */}
        <PremiumBanner
          remaining={subStatus?.remainingUses?.kuji ?? 5}
          limit={5}
          featureName="Food Kuji"
          isPremium={subStatus?.isPremium ?? false}
          onUpgrade={() => setShowPremiumModal(true)}
        />

        {/* 3D-Style Interactive Kuji Box Chamber */}
        <div className="w-full relative mb-8 flex flex-col items-center">
          <motion.div
            animate={
              stage === 'shaking'
                ? {
                    rotate: [-3, 3, -4, 4, -2, 2, 0],
                    x: [-6, 6, -8, 8, -4, 4, 0],
                    y: [-2, 2, -3, 3, 0],
                  }
                : { y: [0, -6, 0] }
            }
            transition={
              stage === 'shaking'
                ? { repeat: Infinity, duration: 0.22, ease: 'easeInOut' }
                : { repeat: Infinity, duration: 3.5, ease: 'easeInOut' }
            }
            className="w-56 h-56 sm:w-64 sm:h-64 relative rounded-3xl bg-gradient-to-b from-[#241215] via-[#1a0f12] to-[#0d0708] border-2 border-amber-500/80 shadow-[0_0_60px_rgba(217,119,6,0.25)] flex flex-col items-center justify-center p-4 overflow-hidden"
          >
            {/* Shimenawa / Torii Japanese Accent Ribbons */}
            <div className="absolute top-0 inset-x-0 h-3 bg-gradient-to-r from-amber-600 via-yellow-400 to-amber-600 shadow-sm" />
            <div className="absolute inset-2 border border-amber-500/30 rounded-2xl pointer-events-none" />

            {/* Glowing Chamber Core */}
            <div className="relative flex flex-col items-center justify-center text-center">
              <motion.div
                animate={
                  stage === 'shaking'
                    ? { scale: [1, 1.25, 1], rotate: [0, 15, -15, 0] }
                    : { scale: 1 }
                }
                transition={{ repeat: Infinity, duration: 0.3 }}
                className="w-24 h-24 rounded-full bg-gradient-to-tr from-red-600/40 via-amber-500/30 to-yellow-400/50 flex items-center justify-center border border-amber-400/50 shadow-inner mb-2"
              >
                <Gift size={48} className="text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.8)]" />
              </motion.div>

              <span className="text-xs uppercase tracking-wide sm:tracking-widest text-amber-300/90 font-bold">
                {stage === 'shaking' ? '「運命の瞬間…」' : 'KUJI LOTTERY BOX'}
              </span>
              <span className="text-[11px] text-gray-400 mt-1 tabular-nums whitespace-nowrap">
                {stage === 'shaking'
                  ? 'Drawing your fortune...'
                  : `Active Pool: ¥${Number(budget || 0).toLocaleString()} (${currentPrizes.length} dishes)`}
              </span>
            </div>

            {/* Corner Japanese Gold Studs */}
            <div className="absolute top-2 left-2 w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_6px_#fbbf24]" />
            <div className="absolute top-2 right-2 w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_6px_#fbbf24]" />
            <div className="absolute bottom-2 left-2 w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_6px_#fbbf24]" />
            <div className="absolute bottom-2 right-2 w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_6px_#fbbf24]" />
          </motion.div>

          {/* Machine Pedestal */}
          <div className="w-48 h-3 bg-gradient-to-r from-transparent via-amber-600/40 to-transparent blur-sm -mt-1" />
        </div>

        {/* Budget Selection Section (Full-Width Clean Card) */}
        <div className="w-full mb-6">
          <div className="w-full bg-[#111115]/90 border border-gray-800 rounded-2xl p-5 shadow-xl backdrop-blur-md flex flex-col justify-between">
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                <label className="text-sm font-semibold text-gray-200 flex items-center gap-2 flex-wrap">
                  <span>予算を入力（円）</span>
                  <span className="text-xs font-normal text-amber-400/80">{t('kuji.budgetLabel')}</span>
                </label>
                <span className="text-xs text-gray-400">{t('kuji.budgetAvailable')}</span>
              </div>

              <div className="relative mb-4">
                <JapaneseYen className="absolute start-3.5 top-1/2 -translate-y-1/2 text-amber-400" size={18} />
                <input
                  type="number"
                  min="100"
                  step="100"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="e.g. 1000"
                  className="w-full ps-10 pe-4 py-3 bg-[#191920] border border-amber-600/50 rounded-xl text-lg font-bold text-amber-100 placeholder-gray-600 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20 transition"
                />
              </div>
            </div>

            {/* Dynamic Quick-Select Buttons from DB Tiers */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-1">
              {quickTiers.map((val) => {
                const isSelected = budget === val;
                return (
                  <button
                    key={val}
                    onClick={() => {
                      playSound('click');
                      setBudget(val);
                    }}
                    className={`min-h-[40px] py-2 px-1.5 rounded-xl text-xs font-bold border transition tabular-nums whitespace-nowrap ${
                      isSelected
                        ? 'bg-gradient-to-r from-amber-500 to-red-600 text-white border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.4)] ring-1 ring-amber-300/60'
                        : 'bg-[#18181f] border-gray-800 text-gray-300 hover:border-amber-500/50 hover:bg-[#20202a]'
                    }`}
                  >
                    ¥{formatNumber(Number(val))}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {drawError && (
          <div className="w-full mb-4 p-3 rounded-xl bg-red-950/70 border border-red-600/50 text-xs text-red-200 text-center">
            {drawError}
          </div>
        )}

        {!poolLoading && allDishes.length === 0 ? (
          <div className="w-full p-6 rounded-2xl bg-[#111115] border border-gray-800 text-center space-y-2 mb-4">
            <UtensilsCrossed size={28} className="mx-auto text-amber-400/60" />
            <p className="text-sm font-bold text-gray-200">No Food Kuji dishes active right now</p>
            <p className="text-xs text-gray-400">
              An administrator can add or enable dishes in Admin Panel → Content & Events → Food Kuji.
            </p>
          </div>
        ) : subStatus && !subStatus.isPremium && (subStatus.remainingUses?.kuji ?? 5) <= 0 ? (
          <button
            type="button"
            onClick={() => setShowPremiumModal(true)}
            className="w-full py-3.5 px-4 sm:px-5 rounded-2xl text-sm sm:text-base font-black tracking-normal text-center leading-snug text-white bg-gradient-to-r from-red-700 via-amber-700 to-amber-600 hover:from-red-600 hover:to-amber-500 shadow-[0_0_25px_rgba(239,68,68,0.4)] border border-amber-400/50 transition flex items-center justify-center gap-2 mb-4"
          >
            <Lock size={18} className="text-amber-200 flex-shrink-0" />
            <span>{t('kuji.quotaExhausted')}</span>
            <Crown size={18} className="text-amber-300 fill-amber-300 flex-shrink-0" />
          </button>
        ) : (
          <motion.button
            whileHover={{ scale: stage === 'idle' && allDishes.length > 0 ? 1.02 : 1 }}
            whileTap={{ scale: stage === 'idle' && allDishes.length > 0 ? 0.98 : 1 }}
            onClick={() => handleDraw()}
            disabled={stage !== 'idle' || poolLoading || allDishes.length === 0}
            className="w-full py-3.5 px-4 rounded-2xl text-sm font-black tracking-normal leading-snug text-white bg-gradient-to-r from-red-600 via-amber-600 to-yellow-500 hover:from-red-500 hover:to-amber-400 shadow-[0_0_30px_rgba(239,68,68,0.4)] border border-amber-300/40 disabled:opacity-50 disabled:cursor-not-allowed transition flex items-center justify-center gap-2 mb-4"
          >
            {stage === 'shaking' ? (
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin flex-shrink-0" />
                <span>「抽選中…」 {t('kuji.drawing')}</span>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-1.5 text-center">
                <Sparkles size={18} className="text-yellow-200 flex-shrink-0" />
                <span>「予算に合ったフードくじを引く」 ({t('kuji.drawButton')})</span>
                <ChevronRight size={18} className="flex-shrink-0" />
              </div>
            )}
          </motion.button>
        )}

        {/* Quick Test Triggers for S and A Tier Particles */}
        {currentPrizes.length > 0 && (
          <div className="w-full flex flex-wrap items-center justify-center gap-2 pt-2 pb-4 text-xs">
            <span className="text-gray-500 font-medium w-full text-center">Quick Preview Particles:</span>
            <button
              onClick={() =>
                handleDraw(currentPrizes.find((p) => p.rarity === 'S') || currentPrizes[0])
              }
              disabled={stage !== 'idle'}
              className="px-3 py-1.5 rounded-lg bg-yellow-950/60 border border-yellow-500/50 text-yellow-300 hover:bg-yellow-900/50 transition font-bold disabled:opacity-40"
            >
              ⭐ Test S-Tier Reveal
            </button>
            <button
              onClick={() =>
                handleDraw(
                  currentPrizes.find((p) => p.rarity === 'A') ||
                    currentPrizes[1] ||
                    currentPrizes[0]
                )
              }
              disabled={stage !== 'idle'}
              className="px-3 py-1.5 rounded-lg bg-red-950/60 border border-red-500/50 text-red-300 hover:bg-red-900/50 transition font-bold disabled:opacity-40"
            >
              🔥 Test A-Tier Reveal
            </button>
          </div>
        )}

        {/* Recent Draws History */}
        {lastDrawnHistory.length > 0 && (
          <div className="w-full mt-4 p-4 bg-[#111115]/70 border border-gray-800/80 rounded-xl">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-2">Recent Draws</h4>
            <div className="flex flex-wrap gap-2">
              {lastDrawnHistory.map((h, i) => (
                <div
                  key={i}
                  className="flex items-center gap-1.5 px-2.5 py-1 bg-[#1a1a22] border border-gray-700/60 rounded-lg text-xs"
                >
                  <span className={`px-1.5 py-0.2 rounded text-[10px] font-black ${rarityColorBadge(h.rarity)}`}>
                    {h.rarity}
                  </span>
                  <span className="text-gray-300">{h.name}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Cinematic Prize Reveal Modal with Unique Particle Animation for S and A Tiers */}
      <AnimatePresence>
        {result && stage === 'revealing' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="z-50 fixed inset-0 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <KujiParticles tier={result.rarity} />

            <motion.div
              initial={{ opacity: 0, scale: 0.35, rotateY: 90 }}
              animate={{ opacity: 1, scale: 1, rotateY: 0 }}
              exit={{ opacity: 0, scale: 0.8, y: 20 }}
              transition={{ type: 'spring', damping: 20, stiffness: 220 }}
              className={`relative z-30 bg-gradient-to-b from-[#1c1215] via-[#151013] to-[#0d0a0b] p-4 sm:p-7 rounded-3xl border-2 text-center max-w-[400px] sm:max-w-lg w-full shadow-[0_0_80px_rgba(0,0,0,0.9)] overflow-hidden tracking-normal ${
                result.rarity === 'S'
                  ? 'border-yellow-400 shadow-[0_0_60px_rgba(250,204,21,0.5)]'
                  : result.rarity === 'A'
                  ? 'border-red-500 shadow-[0_0_45px_rgba(239,68,68,0.4)]'
                  : 'border-blue-500/70 shadow-[0_0_30px_rgba(59,130,246,0.3)]'
              }`}
            >
              {/* Top Banner Ribbon */}
              <div className="mb-4 flex flex-col items-center">
                {result.rarity === 'S' && (
                  <motion.div
                    initial={{ y: -20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    className="mb-2 px-3.5 sm:px-4 py-1 rounded-full bg-gradient-to-r from-yellow-500 via-amber-300 to-yellow-500 text-black text-[11px] sm:text-xs font-black tracking-wide sm:tracking-widest uppercase shadow-[0_0_15px_#facc15]"
                  >
                    ✨ S-TIER LEGENDARY DROP ✨
                  </motion.div>
                )}

                {result.rarity === 'A' && (
                  <motion.div
                    initial={{ y: -20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    className="mb-2 px-3.5 sm:px-4 py-1 rounded-full bg-gradient-to-r from-red-600 to-amber-500 text-white text-[11px] sm:text-xs font-black tracking-wide sm:tracking-widest uppercase shadow-[0_0_12px_#ef4444]"
                  >
                    🔥 A-TIER SUPER RARE DROP 🔥
                  </motion.div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className={`px-3 py-1 rounded-full text-xs font-black ${rarityColorBadge(result.rarity)}`}>
                    TIER {result.rarity}
                  </span>
                  <span className="text-xs text-amber-400 font-bold px-2 py-0.5 rounded bg-amber-950/60 border border-amber-600/40 tabular-nums whitespace-nowrap">
                    {result.price}
                  </span>
                  {result.category && (
                    <span className="text-xs text-gray-200 font-semibold px-2 py-0.5 rounded bg-white/10 border border-white/15">
                      {result.category}
                    </span>
                  )}
                </div>
              </div>

              {/* Dish Image (with Emoji Fallback) */}
              <motion.div
                initial={{ scale: 0, rotate: -45 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ delay: 0.15, type: 'spring', stiffness: 260 }}
                className="w-28 h-28 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-amber-500/20 to-red-600/20 border border-amber-400/40 flex items-center justify-center text-5xl shadow-inner overflow-hidden"
              >
                {result.image && !brokenResultImage ? (
                  <img
                    src={result.image}
                    alt={result.name}
                    onError={() => setBrokenResultImage(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{result.emoji || '🍱'}</span>
                )}
              </motion.div>

              {/* Japanese & English Names */}
              <h3 className="text-sm font-serif text-amber-300/90 mb-1">{result.jpName}</h3>
              <h2 className="text-2xl font-black mb-3 text-white leading-tight">
                {result.name}
              </h2>

              <p className="text-xs text-gray-300 mb-6 px-2 leading-relaxed font-light">
                {result.description}
              </p>

              {/* Modal Buttons */}
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={() => {
                    playSound('click');
                    setStage('idle');
                    setResult(null);
                  }}
                  className="flex-1 py-3 px-4 rounded-xl font-bold text-black bg-gradient-to-r from-amber-300 to-yellow-400 hover:from-amber-200 hover:to-yellow-300 transition shadow-[0_0_15px_rgba(250,204,21,0.3)] text-sm"
                >
                  Accept & Claim
                </button>
                <button
                  onClick={() => {
                    playSound('click');
                    setStage('idle');
                    setResult(null);
                    setTimeout(() => handleDraw(), 100);
                  }}
                  className="py-3 px-4 rounded-xl font-bold text-gray-200 bg-[#221c22] border border-gray-700 hover:bg-[#2c242c] transition flex items-center justify-center gap-1.5 text-sm"
                >
                  <RotateCcw size={15} />
                  <span>Draw Again</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <PremiumModal
        isOpen={showPremiumModal}
        onClose={() => setShowPremiumModal(false)}
        featureName="Food Kuji"
        onUpgraded={() => {
          loadSubscription();
        }}
      />
    </div>
  );
}
