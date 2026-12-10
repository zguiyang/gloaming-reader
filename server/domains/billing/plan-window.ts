import type { BillingPlanId, SubscriptionStatus } from '@/shared/billing';

export type SubscriptionPlanInput = {
  plan: BillingPlanId;
  status: SubscriptionStatus;
  currentPeriodEnd: Date | null;
};

export type EffectiveBillingPlan = {
  plan: BillingPlanId;
  periodEnd: Date | null;
};

const FREE_PLAN: EffectiveBillingPlan = { plan: 'free', periodEnd: null };

/**
 * Map a stored subscription row to the plan that applies right now.
 *
 * A paid plan stays effective while the paid period is open: `active` and
 * `trialing` without an end date are open-ended; `past_due` and `canceled`
 * keep the paid perks only until `currentPeriodEnd`. Everything else falls
 * back to Free.
 */
export function resolvePlanFromSubscription(row: SubscriptionPlanInput | null, now: Date): EffectiveBillingPlan {
  if (!row || row.plan === 'free') {
    return FREE_PLAN;
  }

  const periodEnd = row.currentPeriodEnd;
  const periodIsOpen = periodEnd === null || periodEnd.getTime() > now.getTime();

  switch (row.status) {
    case 'active':
    case 'trialing':
      return periodIsOpen ? { plan: row.plan, periodEnd } : FREE_PLAN;
    case 'past_due':
    case 'canceled':
      return periodEnd !== null && periodEnd.getTime() > now.getTime() ? { plan: row.plan, periodEnd } : FREE_PLAN;
    case 'expired':
      return FREE_PLAN;
  }
}
