import { eq } from 'drizzle-orm';
import { z } from 'zod';

import {
  billingCycleSchema,
  billingPlanIdSchema,
  planQuotasSchema,
  subscriptionProviderSchema,
  subscriptionStatusSchema,
  type BillingCycle,
  type BillingPlanId,
  type PlanQuotas,
  type SubscriptionProvider,
  type SubscriptionStatus,
} from '@/shared/billing';

import { subscription as subscriptionTable } from '@/server/db';
import { getRedis } from '@/server/infra/cache';
import { db } from '@/server/infra/db';
import { createLogger } from '@/server/infra/logging/logger';
import { inferBillingCycle } from './cycle.ts';
import { getPlanQuotas } from './plan-config.ts';
import { resolvePlanFromSubscription } from './plan-window.ts';

export type Entitlements = {
  plan: BillingPlanId;
  quotas: PlanQuotas;
  status: SubscriptionStatus | null;
  provider: SubscriptionProvider | null;
  cycle: BillingCycle | null;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
};

const entitlementLogger = createLogger('BillingEntitlements');
const CACHE_KEY_PREFIX = 'gloaming:billing:entitlements:v2:';
const CACHE_TTL_SECONDS = 60;

const cachedEntitlementsSchema = z.object({
  plan: billingPlanIdSchema,
  quotas: planQuotasSchema,
  status: subscriptionStatusSchema.nullable(),
  provider: subscriptionProviderSchema.nullable(),
  cycle: billingCycleSchema.nullable(),
  periodEnd: z.union([z.string(), z.date()]).nullable(),
  cancelAtPeriodEnd: z.boolean(),
});

function toCachePayload(entitlements: Entitlements): unknown {
  return {
    ...entitlements,
    periodEnd: entitlements.periodEnd ? entitlements.periodEnd.toISOString() : null,
  };
}

function fromCachePayload(payload: z.infer<typeof cachedEntitlementsSchema>): Entitlements {
  return {
    ...payload,
    periodEnd: payload.periodEnd ? new Date(payload.periodEnd) : null,
  };
}

async function freeEntitlements(): Promise<Entitlements> {
  const quotas = await getPlanQuotas();
  return {
    plan: 'free',
    quotas: quotas.free,
    status: null,
    provider: null,
    cycle: null,
    periodEnd: null,
    cancelAtPeriodEnd: false,
  };
}

async function readEntitlementsFromDb(userId: string): Promise<Entitlements> {
  let rows: (typeof subscriptionTable.$inferSelect)[];
  try {
    rows = await db.select().from(subscriptionTable).where(eq(subscriptionTable.userId, userId)).limit(1);
  } catch (error) {
    // Fail toward Free: an unreadable subscription must never grant paid perks.
    entitlementLogger.warn({ err: error, userId }, 'Subscription read failed; using Free');
    return freeEntitlements();
  }

  const row = rows[0];
  if (!row) {
    return freeEntitlements();
  }

  const plan = billingPlanIdSchema.safeParse(row.plan);
  const status = subscriptionStatusSchema.safeParse(row.status);
  const provider = subscriptionProviderSchema.safeParse(row.provider);
  if (!plan.success || !status.success || !provider.success) {
    entitlementLogger.warn(
      { userId, plan: row.plan, status: row.status, provider: row.provider },
      'Unrecognized subscription row',
    );
    return freeEntitlements();
  }

  const effective = resolvePlanFromSubscription(
    { plan: plan.data, status: status.data, currentPeriodEnd: row.currentPeriodEnd },
    new Date(),
  );
  const quotas = await getPlanQuotas();
  return {
    plan: effective.plan,
    quotas: quotas[effective.plan],
    status: status.data,
    provider: provider.data,
    cycle: inferBillingCycle(row.currentPeriodStart, row.currentPeriodEnd),
    periodEnd: effective.periodEnd,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
  };
}

/** Effective plan and quotas for a user, cached briefly to keep enforcement cheap. */
export async function getEntitlements(userId: string): Promise<Entitlements> {
  const cacheKey = `${CACHE_KEY_PREFIX}${userId}`;
  try {
    const cached = await getRedis().get(cacheKey);
    if (cached) {
      const parsed = cachedEntitlementsSchema.safeParse(JSON.parse(cached));
      if (parsed.success) {
        return fromCachePayload(parsed.data);
      }
    }
  } catch (error) {
    entitlementLogger.warn({ err: error, userId }, 'Entitlement cache read failed');
  }

  const entitlements = await readEntitlementsFromDb(userId);
  try {
    await getRedis().set(cacheKey, JSON.stringify(toCachePayload(entitlements)), 'EX', CACHE_TTL_SECONDS);
  } catch (error) {
    entitlementLogger.warn({ err: error, userId }, 'Entitlement cache write failed');
  }
  return entitlements;
}

export async function invalidateEntitlements(userId: string): Promise<void> {
  try {
    await getRedis().del(`${CACHE_KEY_PREFIX}${userId}`);
  } catch (error) {
    entitlementLogger.warn({ err: error, userId }, 'Entitlement cache invalidation failed');
  }
}
