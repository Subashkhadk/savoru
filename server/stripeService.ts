import Stripe from 'stripe';
import { db, User } from './store';
import {
  PRICING_PLANS,
  KONBINI_EXPIRES_AFTER_DAYS,
  PremiumPlanKey,
  PremiumQuote,
  SupportedPaymentMethod,
} from './pricing';

export { PRICING_PLANS };

const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
export const stripeClient = stripeSecretKey
  ? new Stripe(stripeSecretKey, { apiVersion: '2025-02-24.acacia' as any })
  : null;

export const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || '';

function isZeroDecimalCurrency(currency: string | null | undefined): boolean {
  const zeroDecimal = new Set([
    'bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga',
    'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf',
  ]);
  return zeroDecimal.has((currency || 'jpy').toLowerCase());
}

function formatStripeAmount(amountSmallestUnit: number | null | undefined, currency: string | null | undefined): number {
  const raw = Number(amountSmallestUnit || 0);
  return isZeroDecimalCurrency(currency) ? raw : raw / 100;
}

export class StripeService {
  public static isConfigured(): boolean {
    return Boolean(stripeClient);
  }

  public static async createCheckoutSession(params: {
    user: User;
    plan: PremiumPlanKey;
    quote: PremiumQuote;
    paymentMethod: SupportedPaymentMethod;
    reservationId?: string;
    successUrl: string;
    cancelUrl: string;
  }) {
    if (!stripeClient) {
      throw new Error(
        'Stripe is not configured. Please set STRIPE_SECRET_KEY in your environment.'
      );
    }

    const planConfig = PRICING_PLANS[params.plan];
    if (!planConfig) {
      throw new Error('Invalid plan selected.');
    }

    const amountToChargeJpy = params.quote.remainingAmountJpy;
    if (amountToChargeJpy <= 0) {
      throw new Error('Remaining checkout amount must be greater than ¥0 for external payment.');
    }

    // Use subscription mode ONLY when paying full card price with 0 redeemed points.
    // Konbini, PayPay/other one-time methods, and partial-point payments MUST use mode: 'payment'.
    const canUseRecurringSubscription =
      params.paymentMethod === 'card' && params.quote.pointsToRedeem === 0;

    const descriptionParts = [
      `${planConfig.name} (${params.plan === 'yearly' ? '25% Yearly Discount Applied' : 'Monthly Plan'})`,
    ];
    if (params.quote.pointsToRedeem > 0) {
      descriptionParts.push(
        `Redeemed ${params.quote.pointsToRedeem.toLocaleString()} pts (-¥${params.quote.pointsDiscountJpy.toLocaleString()})`
      );
    }

    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      mode: canUseRecurringSubscription ? 'subscription' : 'payment',
      customer_email: params.user.email,
      client_reference_id: params.user.id,
      metadata: {
        userId: params.user.id,
        username: params.user.username,
        plan: params.plan,
        reservationId: params.reservationId || '',
        pointsToRedeem: String(params.quote.pointsToRedeem),
        originalPriceJpy: String(params.quote.originalPriceJpy),
        discountAmountJpy: String(params.quote.discountAmountJpy),
        remainingAmountJpy: String(amountToChargeJpy),
        preferredPaymentMethod: params.paymentMethod,
      },
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
    };

    if (canUseRecurringSubscription && planConfig.stripePriceId) {
      sessionParams.line_items = [{ price: planConfig.stripePriceId, quantity: 1 }];
    } else if (canUseRecurringSubscription) {
      sessionParams.line_items = [
        {
          price_data: {
            currency: 'jpy',
            product_data: {
              name: planConfig.name,
              description: descriptionParts.join(' • '),
            },
            unit_amount: amountToChargeJpy, // JPY is zero-decimal in Stripe
            recurring: { interval: planConfig.interval },
          },
          quantity: 1,
        },
      ];
    } else {
      sessionParams.line_items = [
        {
          price_data: {
            currency: 'jpy',
            product_data: {
              name: planConfig.name,
              description: descriptionParts.join(' • '),
            },
            unit_amount: amountToChargeJpy, // JPY is zero-decimal in Stripe
          },
          quantity: 1,
        },
      ];
    }

    if (params.paymentMethod === 'card') {
      sessionParams.allowed_payment_method_types = ['card'];
    } else if (params.paymentMethod === 'konbini') {
      sessionParams.allowed_payment_method_types = ['konbini'];
      sessionParams.payment_method_options = {
        konbini: {
          expires_after_days: KONBINI_EXPIRES_AFTER_DAYS,
        },
      };
    } else {
      // 'auto': let Stripe dynamically offer all configured JPY methods (Visa/Card, Konbini, PayPay, Link, etc.)
      // Keep payment_method_options for konbini if Stripe enables it.
      sessionParams.payment_method_options = {
        konbini: {
          expires_after_days: KONBINI_EXPIRES_AFTER_DAYS,
        },
      };
    }

    const session = await stripeClient.checkout.sessions.create(sessionParams);
    return session;
  }

  public static async expireAndReleaseSession(sessionId: string, expectedUserId: string) {
    if (!stripeClient) {
      return { released: false, status: 'stripe_not_configured' };
    }

    const session = await stripeClient.checkout.sessions.retrieve(sessionId);
    const sessionUserId = session.client_reference_id || session.metadata?.userId;
    if (sessionUserId && sessionUserId !== expectedUserId) {
      throw new Error('Checkout session does not belong to current user.');
    }

    if (session.payment_status === 'paid') {
      return { released: false, status: 'already_paid' };
    }

    if (session.status === 'open') {
      await stripeClient.checkout.sessions.expire(sessionId);
    }

    const releaseResult = db.releasePointReservation({
      reservationId: session.metadata?.reservationId || undefined,
      checkoutSessionId: session.id,
      reason: 'canceled',
    });

    return {
      released: releaseResult.released,
      restoredPoints: releaseResult.restoredPoints,
      status: 'canceled',
    };
  }

  public static async reconcileSessionStatus(sessionId: string, expectedUserId: string) {
    if (!stripeClient) {
      throw new Error('Stripe is not configured.');
    }

    const session = await stripeClient.checkout.sessions.retrieve(sessionId);
    const sessionUserId = session.client_reference_id || session.metadata?.userId;
    if (sessionUserId && sessionUserId !== expectedUserId) {
      throw new Error('Checkout session does not belong to current user.');
    }

    const plan: PremiumPlanKey = session.metadata?.plan === 'yearly' ? 'yearly' : 'monthly';
    const reservationId = session.metadata?.reservationId || undefined;
    const currency = session.currency || 'jpy';
    const amountPaid = formatStripeAmount(session.amount_total, currency);

    if (session.payment_status === 'paid') {
      const result = db.confirmExternalCheckoutPayment({
        userId: expectedUserId,
        plan,
        checkoutSessionId: session.id,
        reservationId,
        amountPaidJpy: amountPaid,
        currency,
        paymentMethod: session.metadata?.preferredPaymentMethod || session.payment_method_types?.[0] || 'card',
        paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : undefined,
        stripeCustomerId: typeof session.customer === 'string' ? session.customer : undefined,
        stripeSubscriptionId: typeof session.subscription === 'string' ? session.subscription : undefined,
      });
      return { state: 'paid' as const, result };
    }

    if (session.status === 'expired') {
      const releaseResult = db.releasePointReservation({
        reservationId,
        checkoutSessionId: session.id,
        reason: 'expired',
        recordFailedPayment: {
          userId: expectedUserId,
          plan,
          amountJpy: amountPaid,
          currency,
          paymentMethod: session.metadata?.preferredPaymentMethod || 'card',
        },
      });
      return { state: 'expired' as const, result: releaseResult };
    }

    return {
      state: 'pending' as const,
      paymentStatus: session.payment_status,
      sessionStatus: session.status,
    };
  }

  public static async createCustomerPortalSession(params: {
    stripeCustomerId: string;
    returnUrl: string;
  }) {
    if (!stripeClient) {
      throw new Error('Stripe is not configured.');
    }

    return await stripeClient.billingPortal.sessions.create({
      customer: params.stripeCustomerId,
      return_url: params.returnUrl,
    });
  }

  public static async handleWebhookEvent(payload: Buffer | string, signature: string) {
    if (!stripeClient || !STRIPE_WEBHOOK_SECRET) {
      throw new Error('Stripe webhooks not configured.');
    }

    const event = stripeClient.webhooks.constructEvent(payload, signature, STRIPE_WEBHOOK_SECRET);

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.client_reference_id || session.metadata?.userId;
        const plan: PremiumPlanKey = session.metadata?.plan === 'yearly' ? 'yearly' : 'monthly';
        const reservationId = session.metadata?.reservationId || undefined;
        const currency = session.currency || 'jpy';
        const amountPaid = formatStripeAmount(session.amount_total, currency);

        if (userId) {
          if (session.payment_status === 'paid' || session.payment_status === 'no_payment_required') {
            db.confirmExternalCheckoutPayment({
              userId,
              plan,
              checkoutSessionId: session.id,
              reservationId,
              amountPaidJpy: amountPaid,
              currency,
              paymentMethod: session.metadata?.preferredPaymentMethod || session.payment_method_types?.[0] || 'card',
              paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : undefined,
              stripeCustomerId: typeof session.customer === 'string' ? session.customer : undefined,
              stripeSubscriptionId: typeof session.subscription === 'string' ? session.subscription : undefined,
            });
          } else {
            // Asynchronous method (e.g. Konbini voucher generated, payment_status === 'unpaid'):
            // Keep points reserved & record pending transaction until async_payment_succeeded arrives.
            const user = db.getUserById(userId);
            const alreadyLogged = db.getPayments(userId).some(
              (p) => p.checkoutSessionId === session.id
            );
            if (user && !alreadyLogged) {
              const planPricing = PRICING_PLANS[plan];
              const pointsRedeemed = Number(session.metadata?.pointsToRedeem || 0);
              db.addPayment({
                id: `pay-pend-${Date.now()}-${session.id.slice(-6)}`,
                userId,
                userEmail: user.email,
                username: user.username,
                amount: amountPaid,
                currency: currency.toLowerCase(),
                plan,
                provider: 'stripe',
                paymentMethod: session.metadata?.preferredPaymentMethod || 'konbini',
                status: 'pending',
                createdAt: new Date().toISOString(),
                originalPriceJpy: planPricing.originalPriceJpy,
                discountAmountJpy: planPricing.discountAmountJpy,
                pointsRedeemed,
                pointsDiscountJpy: pointsRedeemed,
                checkoutSessionId: session.id,
                reservationId,
                stripePaymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : undefined,
              });
            }
          }
        }
        break;
      }

      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.client_reference_id || session.metadata?.userId;
        const plan: PremiumPlanKey = session.metadata?.plan === 'yearly' ? 'yearly' : 'monthly';
        const reservationId = session.metadata?.reservationId || undefined;
        const currency = session.currency || 'jpy';
        const amountPaid = formatStripeAmount(session.amount_total, currency);

        if (userId) {
          db.confirmExternalCheckoutPayment({
            userId,
            plan,
            checkoutSessionId: session.id,
            reservationId,
            amountPaidJpy: amountPaid,
            currency,
            paymentMethod: 'konbini',
            paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : undefined,
            stripeCustomerId: typeof session.customer === 'string' ? session.customer : undefined,
            stripeSubscriptionId: typeof session.subscription === 'string' ? session.subscription : undefined,
          });
        }
        break;
      }

      case 'checkout.session.async_payment_failed':
      case 'checkout.session.expired': {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.client_reference_id || session.metadata?.userId;
        const plan: PremiumPlanKey = session.metadata?.plan === 'yearly' ? 'yearly' : 'monthly';
        const reservationId = session.metadata?.reservationId || undefined;
        const currency = session.currency || 'jpy';
        const amountJpy = formatStripeAmount(session.amount_total, currency);

        db.releasePointReservation({
          reservationId,
          checkoutSessionId: session.id,
          reason: event.type === 'checkout.session.expired' ? 'expired' : 'failed',
          recordFailedPayment: userId
            ? {
                userId,
                plan,
                amountJpy,
                currency,
                paymentMethod: session.metadata?.preferredPaymentMethod || 'konbini',
              }
            : undefined,
        });
        break;
      }

      case 'payment_intent.payment_failed': {
        const intent = event.data.object as Stripe.PaymentIntent;
        const reservationId = intent.metadata?.reservationId;
        if (reservationId) {
          db.releasePointReservation({
            reservationId,
            reason: 'failed',
          });
        }
        break;
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice;
        // Skip initial invoice already fulfilled via checkout.session.completed
        if (invoice.billing_reason === 'subscription_create') {
          break;
        }
        const customerId = invoice.customer as string;
        const user = db.getUsers().find((u) => u.subscription?.stripeCustomerId === customerId);

        if (user && user.subscription) {
          const plan: PremiumPlanKey =
            user.subscription.plan === 'yearly' ? 'yearly' : 'monthly';
          const expiresAt = new Date();
          if (plan === 'yearly') {
            expiresAt.setFullYear(expiresAt.getFullYear() + 1);
          } else {
            expiresAt.setMonth(expiresAt.getMonth() + 1);
          }

          db.setUserSubscription(user.id, {
            tier: 'premium',
            status: 'active',
            expiresAt: expiresAt.toISOString(),
          });

          const currency = invoice.currency || 'jpy';
          const planPricing = PRICING_PLANS[plan];

          db.addPayment({
            id: `pay-${Date.now()}-${invoice.id.slice(-6)}`,
            userId: user.id,
            userEmail: user.email,
            username: user.username,
            amount: formatStripeAmount(invoice.amount_paid, currency),
            currency: currency.toLowerCase(),
            plan,
            provider: 'stripe',
            paymentMethod: 'card',
            status: 'succeeded',
            createdAt: new Date().toISOString(),
            originalPriceJpy: planPricing.originalPriceJpy,
            discountAmountJpy: planPricing.discountAmountJpy,
            pointsRedeemed: 0,
            pointsDiscountJpy: 0,
            receiptUrl: invoice.hosted_invoice_url || undefined,
          });
        }
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId = subscription.customer as string;
        const user = db.getUsers().find((u) => u.subscription?.stripeCustomerId === customerId);

        if (user) {
          db.setUserSubscription(user.id, {
            tier: 'free',
            status: 'canceled',
            canceledAt: new Date().toISOString(),
          });
        }
        break;
      }
    }

    return { received: true, type: event.type };
  }
}
