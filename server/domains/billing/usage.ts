import type { BillingUsageState, QuotaUsage } from '@/shared/billing';

import { getQuotaConsumption, type QuotaConsumption } from '@/server/infra/quota';

import { countUserShelfBooks } from './books.ts';
import { getEntitlements } from './entitlements.ts';

function toWindowUsage(consumption: QuotaConsumption | null, limit: number, now: number): QuotaUsage {
  return {
    used: consumption?.consumedPoints ?? 0,
    limit,
    resetAt: consumption ? new Date(now + consumption.msBeforeNext) : null,
  };
}

/** Plan limits plus current consumption of every metered window, for /usage. */
export async function getUserUsage(userId: string): Promise<BillingUsageState> {
  const [entitlements, aiDaily, ttsDaily, ttsMonthly, shelfBooks] = await Promise.all([
    getEntitlements(userId),
    getQuotaConsumption('aiDaily', userId),
    getQuotaConsumption('ttsDaily', userId),
    getQuotaConsumption('ttsMonthly', userId),
    countUserShelfBooks(userId),
  ]);
  const now = Date.now();
  const { quotas } = entitlements;

  return {
    plan: entitlements.plan,
    aiDaily: toWindowUsage(aiDaily, quotas.aiMessagesPerDay, now),
    ttsDaily: toWindowUsage(ttsDaily, quotas.ttsCharactersPerDay, now),
    ttsMonthly: toWindowUsage(ttsMonthly, quotas.ttsCharactersPerMonth, now),
    books: { used: shelfBooks, limit: quotas.maxBooks, resetAt: null },
  };
}
