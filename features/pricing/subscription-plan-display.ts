import type { EntitlementPlanId } from '@/shared/billing';

/** Internal unlimited tier is admin-only; never show it on chrome for ordinary accounts. */
export function resolveSubscriptionPlanForBadge(
  plan: EntitlementPlanId | null | undefined,
  isAdmin: boolean,
): EntitlementPlanId | null {
  if (!plan) {
    return null;
  }
  if (plan === 'unlimited' && !isAdmin) {
    return null;
  }
  return plan;
}
