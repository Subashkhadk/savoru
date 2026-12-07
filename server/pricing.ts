export type PremiumPlanKey = 'monthly' | 'yearly';
export type SupportedPaymentMethod = 'auto' | 'card' | 'konbini';

export const POINTS_TO_YEN_RATE = 1; // 1 Point = ¥1 (100 Points = ¥100)
export const POST_PUBLISH_REWARD_POINTS = 1; // +1 Point per newly published post
export const RESERVATION_TTL_MINUTES = 30;
export const KONBINI_EXPIRES_AFTER_DAYS = 3;

export interface PremiumPlanPricing {
  id: string;
  plan: PremiumPlanKey;
  name: string;
  originalPriceJpy: number;
  discountPercent: number;
  discountAmountJpy: number;
  finalPriceJpy: number;
  interval: 'month' | 'year';
  stripePriceId: string;
  features: string[];
}

export const PRICING_PLANS: Record<PremiumPlanKey, PremiumPlanPricing> = {
  monthly: {
    id: 'plan_monthly',
    plan: 'monthly',
    name: 'SAVORU Premium Monthly',
    originalPriceJpy: 499,
    discountPercent: 0,
    discountAmountJpy: 0,
    finalPriceJpy: 499,
    interval: 'month',
    stripePriceId: process.env.STRIPE_PRICE_MONTHLY || '',
    features: [
      'Unlimited Food Kuji 予算別フードくじ spins',
      'Unlimited SAVORU AI culinary queries & pairings',
      'Unlimited Weekly Meal Planning & recipe scheduling',
      'Unlimited Community dish posting (no 5/month cap)',
      'Verified Gold Gourmet badge on profile & reviews',
    ],
  },
  yearly: {
    id: 'plan_yearly',
    plan: 'yearly',
    name: 'SAVORU Premium Yearly',
    originalPriceJpy: 5988, // ¥499 x 12 months
    discountPercent: 25,
    discountAmountJpy: 1497, // 25% of ¥5,988
    finalPriceJpy: 4491, // ¥5,988 - ¥1,497
    interval: 'year',
    stripePriceId: process.env.STRIPE_PRICE_YEARLY || '',
    features: [
      'Everything in Monthly plan',
      '25% Direct Yearly Discount (Save ¥1,497 vs monthly)',
      'Priority access to new regional food map pins',
      'Exclusive S-Tier Kuji prize drop chances',
      'Direct recipe export to PDF & grocery list',
    ],
  },
};

export interface PremiumQuote {
  plan: PremiumPlanKey;
  planName: string;
  currency: 'jpy';
  originalPriceJpy: number;
  discountPercent: number;
  discountAmountJpy: number;
  discountedPriceJpy: number;
  availablePoints: number;
  maxRedeemablePoints: number;
  pointsToRedeem: number;
  pointsDiscountJpy: number;
  remainingAmountJpy: number;
  finalCheckoutTotalJpy: number;
  paymentType: 'full_points' | 'partial_points' | 'external_only';
  conversionRate: {
    points: number;
    yen: number;
  };
}

export class PricingValidationError extends Error {
  public code: string;
  public statusCode: number;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function calculatePremiumQuote(input: {
  plan: PremiumPlanKey;
  availablePoints: number;
  requestedPoints?: number;
  useAllPoints?: boolean;
}): PremiumQuote {
  const planConfig = PRICING_PLANS[input.plan];
  if (!planConfig) {
    throw new PricingValidationError('INVALID_PLAN', 'Plan must be "monthly" or "yearly".');
  }

  const safeAvailablePoints = Math.max(0, Math.floor(Number(input.availablePoints) || 0));

  // Rule: Apply 25% discount ONLY to yearly package BEFORE calculating point redemption.
  // Monthly never receives the yearly discount. Never apply 25% twice.
  const originalPriceJpy = planConfig.originalPriceJpy;
  const discountPercent = input.plan === 'yearly' ? planConfig.discountPercent : 0;
  const discountAmountJpy = input.plan === 'yearly' ? planConfig.discountAmountJpy : 0;
  const discountedPriceJpy = originalPriceJpy - discountAmountJpy;

  const maxRedeemablePoints = Math.min(safeAvailablePoints, discountedPriceJpy);

  let pointsToRedeem = 0;

  if (input.useAllPoints) {
    pointsToRedeem = maxRedeemablePoints;
  } else if (input.requestedPoints !== undefined && input.requestedPoints !== null) {
    const parsed = Number(input.requestedPoints);
    if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
      throw new PricingValidationError(
        'INVALID_POINTS',
        'Points to redeem must be a whole non-negative number.'
      );
    }
    if (parsed > safeAvailablePoints) {
      throw new PricingValidationError(
        'INSUFFICIENT_POINTS',
        `You requested ${parsed.toLocaleString()} points, but only ${safeAvailablePoints.toLocaleString()} points are available.`
      );
    }
    if (parsed > discountedPriceJpy) {
      throw new PricingValidationError(
        'POINTS_EXCEED_TOTAL',
        `Cannot redeem more than ${discountedPriceJpy.toLocaleString()} points for this plan.`
      );
    }
    pointsToRedeem = parsed;
  }

  const pointsDiscountJpy = pointsToRedeem * POINTS_TO_YEN_RATE;
  const remainingAmountJpy = Math.max(0, discountedPriceJpy - pointsDiscountJpy);

  let paymentType: 'full_points' | 'partial_points' | 'external_only' = 'external_only';
  if (remainingAmountJpy === 0 && pointsToRedeem > 0) {
    paymentType = 'full_points';
  } else if (pointsToRedeem > 0 && remainingAmountJpy > 0) {
    paymentType = 'partial_points';
  }

  return {
    plan: input.plan,
    planName: planConfig.name,
    currency: 'jpy',
    originalPriceJpy,
    discountPercent,
    discountAmountJpy,
    discountedPriceJpy,
    availablePoints: safeAvailablePoints,
    maxRedeemablePoints,
    pointsToRedeem,
    pointsDiscountJpy,
    remainingAmountJpy,
    finalCheckoutTotalJpy: remainingAmountJpy,
    paymentType,
    conversionRate: {
      points: 1,
      yen: POINTS_TO_YEN_RATE,
    },
  };
}
