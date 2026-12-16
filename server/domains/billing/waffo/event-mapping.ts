import { WebhookEventType } from '@waffo/pancake-ts';

import {
  billingCycleSchema,
  paidPlanIdSchema,
  type BillingCycle,
  type BillingPlanId,
  type PaidPlanId,
  type SubscriptionStatus,
} from '@/shared/billing';

const DAY_MS = 86_400_000;

export type WaffoSubscriptionEventData = {
  orderId?: string;
  productName?: string;
  productMetadata?: Record<string, string>;
  orderMetadata?: Record<string, string>;
  billingPeriod?: string;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  /** Display-string amount actually refunded; only on refund.* events. */
  refundedAmount?: string;
  /** Server-injected buyer identity from the checkout session; absent on store-direct purchases. */
  merchantProvidedBuyerIdentity?: string;
};

export type ExistingWaffoSubscription = {
  plan: BillingPlanId;
  status: SubscriptionStatus;
  providerSubscriptionId: string | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
};

export type WaffoSubscriptionMutation =
  | {
      kind: 'upsert';
      plan: BillingPlanId;
      status: 'active';
      currentPeriodStart: Date;
      currentPeriodEnd: Date;
      cancelAtPeriodEnd: false;
    }
  | {
      kind: 'update';
      status: SubscriptionStatus;
      currentPeriodEnd?: Date;
      cancelAtPeriodEnd?: boolean;
    }
  | { kind: 'none'; reason: string };

function metadataValue(data: WaffoSubscriptionEventData, key: 'plan' | 'cycle'): string | undefined {
  return data.productMetadata?.[key] ?? data.orderMetadata?.[key];
}

function cycleFromBillingPeriod(value: string | undefined): BillingCycle | null {
  const parsed = billingCycleSchema.safeParse(value?.toLowerCase());
  return parsed.success ? parsed.data : null;
}

function planCycleFromProductName(productName: string | undefined): {
  plan: PaidPlanId;
  cycle: BillingCycle | null;
} | null {
  const name = productName?.toLowerCase() ?? '';
  const plan: PaidPlanId | null = /\bmax\b/.test(name) ? 'max' : /\bpro\b/.test(name) ? 'pro' : null;
  if (!plan) {
    return null;
  }
  const cycle: BillingCycle | null = /annual|year/.test(name) ? 'yearly' : /month/.test(name) ? 'monthly' : null;
  return { plan, cycle };
}

/** Resolve the paid plan and cycle from product/order metadata, then name and billing period. */
export function resolveWaffoPlanCycle(data: WaffoSubscriptionEventData): {
  plan: PaidPlanId;
  cycle: BillingCycle | null;
} | null {
  const metaPlan = paidPlanIdSchema.safeParse(metadataValue(data, 'plan')?.toLowerCase());
  const metaCycle = billingCycleSchema.safeParse(metadataValue(data, 'cycle')?.toLowerCase());
  const fromName = planCycleFromProductName(data.productName);

  if (metaPlan.success) {
    return {
      plan: metaPlan.data,
      cycle: metaCycle.success
        ? metaCycle.data
        : (cycleFromBillingPeriod(data.billingPeriod) ?? fromName?.cycle ?? null),
    };
  }
  if (fromName) {
    return {
      plan: fromName.plan,
      cycle: fromName.cycle ?? cycleFromBillingPeriod(data.billingPeriod),
    };
  }
  return null;
}

/** Waffo sends date-only period bounds; parse them as local midnight to keep the calendar date. */
export function parseWaffoDate(value: string | undefined): Date | null {
  if (!value) {
    return null;
  }
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function defaultPeriodEnd(now: Date, cycle: BillingCycle | null): Date {
  return new Date(now.getTime() + (cycle === 'yearly' ? 365 : 30) * DAY_MS);
}

function orderMatches(data: WaffoSubscriptionEventData, existing: ExistingWaffoSubscription | null): boolean {
  return Boolean(existing && data.orderId && existing.providerSubscriptionId === data.orderId);
}

/**
 * An activation-style upsert would replace a different, still-active paid
 * subscription. That is only legitimate when the order originated from a
 * server-created checkout for this exact user (the injected buyer identity
 * matches). Store-direct purchases resolve users by email fallback and must
 * not be able to overwrite someone else's paid plan — for example buying a
 * cheap plan with a victim's email and then refunding it.
 */
export function isUnverifiedOverwrite(
  data: WaffoSubscriptionEventData,
  existing: ExistingWaffoSubscription | null,
  resolvedUserId: string,
): boolean {
  if (!existing || existing.plan === 'free') return false;
  if (existing.status !== 'active' && existing.status !== 'trialing') return false;
  if (data.orderId && data.orderId === existing.providerSubscriptionId) return false;
  return data.merchantProvidedBuyerIdentity !== resolvedUserId;
}

/**
 * Translate one verified Waffo event into a local subscription mutation.
 * Terminal events from a superseded order (for example the old side of a plan
 * change) must not overwrite the new subscription.
 */
export function mapWaffoSubscriptionEvent(
  eventType: string,
  data: WaffoSubscriptionEventData,
  existing: ExistingWaffoSubscription | null,
  now: Date,
): WaffoSubscriptionMutation {
  switch (eventType) {
    case WebhookEventType.SubscriptionActivated:
    case WebhookEventType.SubscriptionRenewed:
    case WebhookEventType.SubscriptionRecovered:
    case WebhookEventType.SubscriptionPlanChanged: {
      const resolved = resolveWaffoPlanCycle(data);
      const plan =
        resolved?.plan ?? (eventType === WebhookEventType.SubscriptionPlanChanged ? undefined : existing?.plan);
      if (!plan) {
        return { kind: 'none', reason: 'plan_unresolved' };
      }
      return {
        kind: 'upsert',
        plan,
        status: 'active',
        currentPeriodStart: parseWaffoDate(data.currentPeriodStart) ?? now,
        currentPeriodEnd: parseWaffoDate(data.currentPeriodEnd) ?? defaultPeriodEnd(now, resolved?.cycle ?? null),
        cancelAtPeriodEnd: false,
      };
    }

    case WebhookEventType.SubscriptionCanceling: {
      if (!orderMatches(data, existing)) {
        return { kind: 'none', reason: 'order_mismatch' };
      }
      return {
        kind: 'update',
        status: 'canceled',
        currentPeriodEnd: parseWaffoDate(data.currentPeriodEnd) ?? existing!.currentPeriodEnd ?? undefined,
        cancelAtPeriodEnd: true,
      };
    }

    case WebhookEventType.SubscriptionUncanceled: {
      if (!orderMatches(data, existing)) {
        return { kind: 'none', reason: 'order_mismatch' };
      }
      return {
        kind: 'update',
        status: 'active',
        currentPeriodEnd: parseWaffoDate(data.currentPeriodEnd) ?? existing!.currentPeriodEnd ?? undefined,
        cancelAtPeriodEnd: false,
      };
    }

    case WebhookEventType.SubscriptionCanceled: {
      if (!orderMatches(data, existing)) {
        return { kind: 'none', reason: 'order_mismatch' };
      }
      return {
        kind: 'update',
        status: 'expired',
        currentPeriodEnd: parseWaffoDate(data.currentPeriodEnd) ?? existing!.currentPeriodEnd ?? undefined,
        cancelAtPeriodEnd: false,
      };
    }

    case WebhookEventType.SubscriptionPastDue: {
      if (!orderMatches(data, existing)) {
        return { kind: 'none', reason: 'order_mismatch' };
      }
      return {
        kind: 'update',
        status: 'past_due',
        currentPeriodEnd: parseWaffoDate(data.currentPeriodEnd) ?? existing!.currentPeriodEnd ?? undefined,
      };
    }

    // A refund or chargeback against the current order revokes the paid plan
    // immediately (the public refund policy ends the plan when the refund is
    // issued). Prorated credits from a plan change target the superseded order
    // and fail `orderMatches`, so they cannot revoke the new subscription.
    case WebhookEventType.RefundSucceeded:
    case WebhookEventType.ChargebackFiled: {
      if (!orderMatches(data, existing)) {
        return { kind: 'none', reason: 'order_mismatch' };
      }
      return {
        kind: 'update',
        status: 'expired',
        currentPeriodEnd: now,
        cancelAtPeriodEnd: false,
      };
    }

    default:
      return { kind: 'none', reason: 'state_unchanged' };
  }
}
