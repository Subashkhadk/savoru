import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { db, FREE_LIMITS, isUserApprovedStatus } from './store';
import { requireAuth, getStatusRejectionPayload, AuthenticatedRequest } from './auth';
import { StripeService } from './stripeService';
import { emitSocialEvent } from './realtime';
import {
  PRICING_PLANS,
  POINTS_TO_YEN_RATE,
  PremiumPlanKey,
  SupportedPaymentMethod,
  PricingValidationError,
  calculatePremiumQuote,
} from './pricing';

const router = Router();

// Middleware: Extract optional user from Bearer token
function getUserIdFromRequest(req: Request): string {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    try {
      const JWT_SECRET = process.env.JWT_SECRET || 'savoru-secret-jwt-key-2026-production';
      const decoded = jwt.verify(token, JWT_SECRET) as any;
      if (decoded && decoded.userId) {
        return decoded.userId;
      }
    } catch {
      // invalid token
    }
  }

  // Fallback to guest identifier if passed via header
  const guestHeader = req.headers['x-savoru-guest-id'] as string;
  if (guestHeader) {
    return guestHeader;
  }

  return 'guest';
}

// ==========================================
// 1. GET SUBSCRIPTION STATUS & POINT BALANCES
// ==========================================
router.get('/status', (req: Request, res: Response) => {
  try {
    const userId = getUserIdFromRequest(req);
    const status = db.getUserSubscriptionStatus(userId);
    return res.json(status);
  } catch (error: any) {
    console.error('Subscription status error:', error);
    return res.status(500).json({ error: 'Failed to retrieve subscription status.' });
  }
});

// ==========================================
// 2. CHECK FEATURE USAGE (DRY RUN)
// ==========================================
router.get('/check/:feature', (req: Request, res: Response) => {
  try {
    const feature = req.params.feature as 'kuji' | 'ai' | 'planner' | 'post';
    if (!['kuji', 'ai', 'planner', 'post'].includes(feature)) {
      return res.status(400).json({ error: 'Invalid feature specified.' });
    }

    const userId = getUserIdFromRequest(req);
    const check = db.canUseFeature(userId, feature);
    return res.json(check);
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to check feature quota.' });
  }
});

// ==========================================
// 3. ATOMICALLY CONSUME FEATURE USAGE
// ==========================================
router.post('/consume/:feature', async (req: Request, res: Response) => {
  try {
    const feature = req.params.feature as 'kuji' | 'ai' | 'planner' | 'post';
    if (!['kuji', 'ai', 'planner', 'post'].includes(feature)) {
      return res.status(400).json({ error: 'Invalid feature specified.' });
    }

    const userId = getUserIdFromRequest(req);
    if (userId === 'guest') {
      return res.status(401).json({
        error: 'AUTH_REQUIRED',
        message: 'Please sign in or create an account to use this feature and track your usage.',
      });
    }

    const user = await db.findOrFetchUserById(userId);
    if (!user) {
      return res.status(401).json({ error: 'AUTH_REQUIRED', message: 'Account not found. Please sign in.' });
    }
    if (!isUserApprovedStatus(user.status)) {
      return res.status(403).json(getStatusRejectionPayload(user));
    }

    const result = db.recordFeatureUse(userId, feature);
    await db.flush();
    if (!result.success) {
      return res.status(403).json(result);
    }

    return res.json(result);
  } catch (error: any) {
    console.error(`Error consuming ${req.params.feature}:`, error);
    return res.status(500).json({ error: 'Failed to record feature usage.' });
  }
});

// ==========================================
// 4. PRICING & POINT CONVERSION METADATA
// ==========================================
router.get('/pricing', (_req: Request, res: Response) => {
  return res.json({
    currency: 'jpy',
    plans: PRICING_PLANS,
    freeLimits: FREE_LIMITS,
    pointsConversionRate: {
      points: 1,
      yen: POINTS_TO_YEN_RATE,
      example: '100 Points = ¥100',
    },
    supportedPaymentMethods: [
      {
        id: 'auto',
        label: 'All Supported Methods (Visa/Card, Konbini, PayPay)',
        description: 'Choose from Visa/cards, Japanese Konbini, and provider methods at checkout',
      },
      {
        id: 'card',
        label: 'Visa & Credit / Debit Card',
        description: 'Visa, Mastercard, American Express, JCB',
      },
      {
        id: 'konbini',
        label: 'Japanese Konbini (コンビニ決済)',
        description: 'Pay in cash at 7-Eleven, Lawson, FamilyMart, or Ministop',
      },
    ],
    paymentProvider: StripeService.isConfigured() ? 'stripe' : 'unconfigured',
    stripeConfigured: StripeService.isConfigured(),
  });
});

// ==========================================
// 5. AUTHORITATIVE CHECKOUT QUOTE PREVIEW
// ==========================================
router.post('/quote', (req: Request, res: Response) => {
  try {
    const { plan, pointsToRedeem, useAllPoints } = req.body;
    if (plan !== 'monthly' && plan !== 'yearly') {
      return res.status(400).json({ error: 'INVALID_PLAN', message: 'Plan must be "monthly" or "yearly".' });
    }

    const userId = getUserIdFromRequest(req);
    const availablePoints = userId !== 'guest' ? db.getAvailablePoints(userId) : 0;

    const quote = calculatePremiumQuote({
      plan: plan as PremiumPlanKey,
      availablePoints,
      requestedPoints: pointsToRedeem,
      useAllPoints: Boolean(useAllPoints),
    });

    return res.json({
      quote,
      stripeConfigured: StripeService.isConfigured(),
    });
  } catch (error: any) {
    if (error instanceof PricingValidationError) {
      return res.status(error.statusCode).json({ error: error.code, message: error.message });
    }
    return res.status(400).json({ error: 'QUOTE_ERROR', message: error.message || 'Invalid quote parameters.' });
  }
});

// ==========================================
// 6. REWARD POINTS HISTORY & RESERVATIONS
// ==========================================
router.get('/points', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const status = db.getUserSubscriptionStatus(userId);
    return res.json({
      rewardPoints: status.rewardPoints,
      reservedPoints: status.reservedPoints,
      availablePoints: status.availablePoints,
      pointValueJpy: status.pointValueJpy,
      pointsConversionRate: status.pointsConversionRate,
      transactions: db.getPointTransactions(userId).slice(0, 50),
      reservations: db.getPointReservations(userId).slice(0, 20),
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to retrieve reward points ledger.' });
  }
});

// ==========================================
// 7. PREMIUM CHECKOUT (FULL POINTS OR PARTIAL/EXTERNAL STRIPE)
// ==========================================
router.post('/checkout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  let reservationId: string | undefined;

  try {
    const {
      plan,
      pointsToRedeem,
      useAllPoints,
      paymentMethod = 'auto',
      successUrl,
      cancelUrl,
      idempotencyKey,
    } = req.body;

    if (plan !== 'monthly' && plan !== 'yearly') {
      return res.status(400).json({ error: 'INVALID_PLAN', message: 'Plan must be "monthly" or "yearly".' });
    }

    const validMethods: SupportedPaymentMethod[] = ['auto', 'card', 'konbini'];
    const resolvedMethod: SupportedPaymentMethod = validMethods.includes(paymentMethod)
      ? paymentMethod
      : 'auto';

    const user = req.user!;
    const availablePoints = db.getAvailablePoints(user.id);

    const quote = calculatePremiumQuote({
      plan: plan as PremiumPlanKey,
      availablePoints,
      requestedPoints: pointsToRedeem,
      useAllPoints: Boolean(useAllPoints),
    });

    // A. FULL POINT PAYMENT (¥0 remaining)
    if (quote.remainingAmountJpy === 0) {
      const result = db.redeemFullPointsForPremium({
        userId: user.id,
        plan: plan as PremiumPlanKey,
        idempotencyKey,
      });

      emitSocialEvent(
        'points:updated',
        {
          userId: user.id,
          rewardPoints: result.status.rewardPoints,
          availablePoints: result.status.availablePoints,
          isPremium: result.status.isPremium,
        },
        { userIds: [user.id] }
      );

      await db.flush();

      return res.json({
        mode: 'points',
        paymentMethod: 'points',
        activated: true,
        alreadyProcessed: result.alreadyProcessed,
        quote,
        payment: result.payment,
        status: result.status,
        message: `Premium (${plan}) activated using ${quote.pointsToRedeem.toLocaleString()} reward points (¥${quote.pointsDiscountJpy.toLocaleString()}).`,
      });
    }

    // B. EXTERNAL OR PARTIAL POINT PAYMENT (Remaining JPY > ¥0)
    if (!StripeService.isConfigured()) {
      return res.status(503).json({
        error: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
        message:
          'External payment provider (Stripe) is not configured in this environment. Set STRIPE_SECRET_KEY to process Visa/Card and Konbini payments, or pay 100% with reward points. No points were deducted.',
        quote,
      });
    }

    // Reserve points before invoking Stripe so concurrent requests cannot double-spend the same points
    if (quote.pointsToRedeem > 0) {
      const reservation = db.createPointReservation({
        userId: user.id,
        plan: plan as PremiumPlanKey,
        pointsToRedeem: quote.pointsToRedeem,
        originalPriceJpy: quote.originalPriceJpy,
        discountAmountJpy: quote.discountAmountJpy,
        discountedPriceJpy: quote.discountedPriceJpy,
        remainingAmountJpy: quote.remainingAmountJpy,
        paymentMethod: resolvedMethod,
      });
      reservationId = reservation?.id;
    }

    const host = req.get('host') || 'localhost:3000';
    const protocol = req.protocol;
    const defaultSuccessUrl = `${protocol}://${host}/#/profile?subscription=success&plan=${plan}&session_id={CHECKOUT_SESSION_ID}`;
    const defaultCancelUrl = `${protocol}://${host}/#/profile?subscription=canceled&session_id={CHECKOUT_SESSION_ID}`;

    const session = await StripeService.createCheckoutSession({
      user,
      plan: plan as PremiumPlanKey,
      quote,
      paymentMethod: resolvedMethod,
      reservationId,
      successUrl: successUrl || defaultSuccessUrl,
      cancelUrl: cancelUrl || defaultCancelUrl,
    });

    if (reservationId) {
      db.attachSessionToReservation(reservationId, session.id);
    }
    await db.flush();

    return res.json({
      mode: 'stripe',
      url: session.url,
      checkoutUrl: session.url || undefined,
      sessionId: session.id,
      reservationId,
      quote,
    });
  } catch (error: any) {
    // Always restore reserved points if checkout session creation fails
    if (reservationId) {
      db.releasePointReservation({
        reservationId,
        reason: 'stripe_error',
      });
      await db.flush();
    }

    if (error instanceof PricingValidationError) {
      return res.status(error.statusCode).json({ error: error.code, message: error.message });
    }

    console.error('Checkout error:', error);
    return res.status(500).json({
      error: 'CHECKOUT_FAILED',
      message: error.message || 'Failed to initiate checkout. Any reserved points have been restored.',
    });
  }
});

// ==========================================
// 8. VERIFY / RECONCILE STRIPE SESSION ON RETURN
// ==========================================
router.post('/checkout/verify', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { sessionId } = req.body;
    if (!sessionId || typeof sessionId !== 'string') {
      return res.status(400).json({ error: 'sessionId is required.' });
    }

    if (!StripeService.isConfigured()) {
      return res.status(503).json({ error: 'PAYMENT_PROVIDER_NOT_CONFIGURED' });
    }

    const reconciliation = await StripeService.reconcileSessionStatus(sessionId, req.user!.id);
    await db.flush();
    return res.json({
      ...reconciliation,
      status: db.getUserSubscriptionStatus(req.user!.id),
    });
  } catch (error: any) {
    console.error('Checkout verify error:', error);
    return res.status(400).json({ error: error.message || 'Failed to verify checkout session.' });
  }
});

// ==========================================
// 9. CANCEL PENDING CHECKOUT & RESTORE RESERVED POINTS
// ==========================================
router.post('/checkout/cancel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { sessionId, reservationId } = req.body;
    const userId = req.user!.id;

    if (sessionId && StripeService.isConfigured()) {
      const result = await StripeService.expireAndReleaseSession(sessionId, userId);
      await db.flush();
      return res.json({
        ...result,
        status: db.getUserSubscriptionStatus(userId),
      });
    }

    if (reservationId) {
      const existing = db.getPointReservationById(reservationId);
      if (!existing || existing.userId !== userId) {
        return res.status(404).json({ error: 'Reservation not found.' });
      }
      const releaseResult = db.releasePointReservation({
        reservationId,
        reason: 'canceled',
      });
      await db.flush();
      return res.json({
        released: releaseResult.released,
        restoredPoints: releaseResult.restoredPoints,
        status: db.getUserSubscriptionStatus(userId),
      });
    }

    return res.status(400).json({ error: 'sessionId or reservationId is required.' });
  } catch (error: any) {
    return res.status(400).json({ error: error.message || 'Failed to cancel checkout reservation.' });
  }
});

// ==========================================
// 10. STRIPE WEBHOOK HANDLER (RAW BODY REQUIRED)
// ==========================================
router.post('/webhook', async (req: Request, res: Response) => {
  const sig = req.headers['stripe-signature'] as string;
  const rawPayload = (req as any).rawBody || req.body;
  try {
    const result = await StripeService.handleWebhookEvent(rawPayload, sig);
    await db.flush();
    return res.json(result);
  } catch (err: any) {
    console.error('Stripe webhook verification error:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }
});

// ==========================================
// 11. USER SUBSCRIPTION CANCEL
// ==========================================
router.post('/cancel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    if (user.subscription?.tier !== 'premium') {
      return res.status(400).json({ error: 'No active Premium subscription found to cancel.' });
    }

    const updated = db.setUserSubscription(user.id, {
      status: 'canceled',
      canceledAt: new Date().toISOString(),
    });
    await db.flush();

    return res.json({
      message: 'Subscription marked as canceled. You retain Premium access until current period expires.',
      subscription: updated?.subscription,
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to cancel subscription.' });
  }
});

// ==========================================
// 12. PAYMENT HISTORY
// ==========================================
router.get('/history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const history = db.getPayments(req.user!.id);
  return res.json(history);
});

export default router;
