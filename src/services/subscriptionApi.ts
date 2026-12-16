import axios from 'axios';

export type PremiumPlanKey = 'monthly' | 'yearly';
export type SupportedPaymentMethod = 'auto' | 'card' | 'konbini';

export interface SubscriptionStatus {
  userId?: string;
  username?: string;
  tier: 'free' | 'premium';
  isPremium: boolean;
  role: 'user' | 'admin';
  subscription: {
    tier: 'free' | 'premium';
    plan: 'monthly' | 'yearly' | 'lifetime' | null;
    status?: 'active' | 'expired' | 'canceled' | 'none';
    isActive: boolean;
    expiresAt: string | null;
  };
  rewardPoints: number;
  reservedPoints: number;
  availablePoints: number;
  pointValueJpy: number;
  pointsConversionRate: {
    points: number;
    yen: number;
  };
  usage: {
    kuji?: number;
    ai?: number;
    planner?: number;
    post?: number;
    kujiUses: number;
    aiUses?: number;
    aiQuestions: number;
    plannerUses?: number;
    mealPlansCreated: number;
    monthlyPostCounts: Record<string, number>;
  };
  currentMonth: string;
  currentMonthPosts: number;
  remainingUses: {
    kuji: number;
    ai: number;
    planner: number;
    post: number;
  };
  limits: {
    kuji: number;
    ai: number;
    planner: number;
    post: number;
  };
}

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

export interface PricingPlanInfo {
  id: string;
  plan: PremiumPlanKey;
  name: string;
  originalPriceJpy: number;
  discountPercent: number;
  discountAmountJpy: number;
  finalPriceJpy: number;
  interval: 'month' | 'year';
  features: string[];
}

export interface PricingMetadata {
  currency: 'jpy';
  plans: Record<PremiumPlanKey, PricingPlanInfo>;
  pointsConversionRate: {
    points: number;
    yen: number;
    example: string;
  };
  supportedPaymentMethods: Array<{
    id: SupportedPaymentMethod;
    label: string;
    description: string;
  }>;
  paymentProvider: string;
  stripeConfigured: boolean;
}

export interface PointTransaction {
  id: string;
  userId: string;
  type: 'earn_post' | 'earn_quiz' | 'reserve' | 'release' | 'redeem' | 'admin_adjust' | 'refund';
  amount: number;
  yenValue: number;
  balanceAfter: number;
  reservedAfter: number;
  referenceId: string;
  description: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  amount: number;
  currency: string;
  plan: PremiumPlanKey;
  provider: string;
  paymentMethod?: string;
  status: 'succeeded' | 'failed' | 'pending' | 'expired';
  createdAt: string;
  originalPriceJpy?: number;
  discountAmountJpy?: number;
  pointsRedeemed?: number;
  pointsDiscountJpy?: number;
  checkoutSessionId?: string;
  reservationId?: string;
}

export interface CheckFeatureResult {
  allowed: boolean;
  feature: 'kuji' | 'ai' | 'planner' | 'post';
  isPremium: boolean;
  currentUsage: number;
  limit: number;
  remaining: number;
  message?: string;
  status?: SubscriptionStatus;
}

const subAxios = axios.create({
  baseURL: '/api/subscription',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Automatically inject consumer user JWT token
subAxios.interceptors.request.use((config) => {
  const token =
    localStorage.getItem('savoru_user_token') ||
    localStorage.getItem('accessToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const subscriptionApi = {
  getStatus: () => subAxios.get<SubscriptionStatus>('/status').then((r) => r.data),

  checkFeature: (feature: 'kuji' | 'ai' | 'planner' | 'post') =>
    subAxios.get<CheckFeatureResult>(`/check/${feature}`).then((r) => r.data),

  consumeFeature: (feature: 'kuji' | 'ai' | 'planner' | 'post') =>
    subAxios
      .post<{ success: boolean; feature: string; currentUsage: number; remaining: number }>(
        `/consume/${feature}`
      )
      .then((r) => r.data),

  getPricing: () => subAxios.get<PricingMetadata>('/pricing').then((r) => r.data),

  getQuote: (params: {
    plan: PremiumPlanKey;
    pointsToRedeem?: number;
    useAllPoints?: boolean;
  }) =>
    subAxios
      .post<{ quote: PremiumQuote; stripeConfigured: boolean }>('/quote', params)
      .then((r) => r.data),

  createCheckoutSession: (params: {
    plan: PremiumPlanKey;
    pointsToRedeem?: number;
    useAllPoints?: boolean;
    paymentMethod?: SupportedPaymentMethod;
    idempotencyKey?: string;
  }) =>
    subAxios
      .post<{
        mode: 'points' | 'stripe';
        activated?: boolean;
        paymentMethod?: string;
        checkoutUrl?: string;
        url?: string;
        sessionId?: string;
        reservationId?: string;
        quote: PremiumQuote;
        payment?: PaymentRecord;
        status?: SubscriptionStatus;
        message?: string;
      }>('/checkout', params)
      .then((r) => r.data),

  verifyCheckoutSession: (sessionId: string) =>
    subAxios
      .post<{
        state: 'paid' | 'expired' | 'pending';
        status: SubscriptionStatus;
        result?: any;
      }>('/checkout/verify', { sessionId })
      .then((r) => r.data),

  cancelCheckoutSession: (params: { sessionId?: string; reservationId?: string }) =>
    subAxios
      .post<{ released: boolean; restoredPoints?: number; status: SubscriptionStatus }>(
        '/checkout/cancel',
        params
      )
      .then((r) => r.data),

  getPointHistory: () =>
    subAxios
      .get<{
        rewardPoints: number;
        reservedPoints: number;
        availablePoints: number;
        pointValueJpy: number;
        transactions: PointTransaction[];
      }>('/points')
      .then((r) => r.data),

  getPaymentHistory: () =>
    subAxios.get<PaymentRecord[]>('/history').then((r) => r.data),

  cancelSubscription: () => subAxios.post('/cancel').then((r) => r.data),
};

export default subscriptionApi;
