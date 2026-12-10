import type { BillingCycle } from '@/shared/billing';

const DAY_MS = 86_400_000;

/** Infer the billing cycle from stored period bounds; null when unavailable or unrecognized. */
export function inferBillingCycle(start: Date | null, end: Date | null): BillingCycle | null {
  if (!start || !end) {
    return null;
  }
  const days = (end.getTime() - start.getTime()) / DAY_MS;
  if (days >= 300) {
    return 'yearly';
  }
  if (days >= 20) {
    return 'monthly';
  }
  return null;
}
