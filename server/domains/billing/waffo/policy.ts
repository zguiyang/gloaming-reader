import { PLAN_DISPLAY_PRICES, type BillingCycle, type BillingPlanId } from '@/shared/billing';

const HOUR_MS = 3_600_000;
const IMMEDIATE_WINDOW_MS = 24 * HOUR_MS;
const NEXT_PERIOD_WINDOW_MS = HOUR_MS;

export type PlanChangeTimingDecision = { timing: 'immediate' | 'next_period' } | { error: 'period_ending' };

export function planSelectionPrice(plan: BillingPlanId, cycle: BillingCycle): number {
  if (plan === 'free') {
    return 0;
  }
  return cycle === 'yearly' ? PLAN_DISPLAY_PRICES[plan].yearlyUsd : PLAN_DISPLAY_PRICES[plan].monthlyUsd;
}

/**
 * Pick the hosted plan-change timing before submitting to Waffo. Waffo judges
 * upgrade/downgrade by the target price, so the same comparison is used here:
 * a higher target can apply immediately, a lower or equal target waits for the
 * next period. The final 24 hours default to next period when that window is
 * still open, because an immediate change would be rejected.
 */
export function decidePlanChangeTiming(input: {
  currentPlan: BillingPlanId;
  currentCycle: BillingCycle;
  targetPlan: BillingPlanId;
  targetCycle: BillingCycle;
  periodEnd: Date | null;
  now: Date;
}): PlanChangeTimingDecision {
  const currentPrice = planSelectionPrice(input.currentPlan, input.currentCycle);
  const targetPrice = planSelectionPrice(input.targetPlan, input.targetCycle);
  const isUpgrade = targetPrice > currentPrice;

  if (!input.periodEnd) {
    return { timing: isUpgrade ? 'immediate' : 'next_period' };
  }

  const remaining = input.periodEnd.getTime() - input.now.getTime();
  if (remaining <= 0) {
    return { error: 'period_ending' };
  }
  if (isUpgrade && remaining >= IMMEDIATE_WINDOW_MS) {
    return { timing: 'immediate' };
  }
  if (remaining < NEXT_PERIOD_WINDOW_MS) {
    return { error: 'period_ending' };
  }
  return { timing: 'next_period' };
}
