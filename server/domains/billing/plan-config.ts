import {
  BILLING_PLAN_IDS,
  billingPlanConfigListSchema,
  billingPlanIdSchema,
  DEFAULT_PLAN_QUOTAS,
  planQuotasSchema,
  type BillingPlanId,
  type PlanQuotaConfig,
  type PlanQuotas,
  type PutPlanConfigsBody,
} from '@/shared/billing';

import { planQuotaConfig as planQuotaConfigTable } from '@/server/db';
import { getRedis } from '@/server/infra/cache';
import { db } from '@/server/infra/db';
import { createLogger } from '@/server/infra/logging/logger';

export type PlanConfigMap = Record<BillingPlanId, PlanQuotaConfig>;

const planConfigLogger = createLogger('BillingPlanConfig');
const CACHE_KEY = 'gloaming:billing:plan-config:v1';
const CACHE_TTL_SECONDS = 60;

function defaultPlanConfigMap(): PlanConfigMap {
  const entries = BILLING_PLAN_IDS.map(
    (plan) =>
      [plan, { plan, quotas: { ...DEFAULT_PLAN_QUOTAS[plan] }, updatedAt: null } satisfies PlanQuotaConfig] as const,
  );
  return Object.fromEntries(entries) as PlanConfigMap;
}

function toConfigMap(plans: PlanQuotaConfig[]): PlanConfigMap {
  const map = defaultPlanConfigMap();
  for (const entry of plans) {
    map[entry.plan] = entry;
  }
  return map;
}

async function readCache(): Promise<PlanConfigMap | null> {
  try {
    const cached = await getRedis().get(CACHE_KEY);
    if (!cached) {
      return null;
    }
    const parsed = billingPlanConfigListSchema.safeParse(JSON.parse(cached));
    return parsed.success ? toConfigMap(parsed.data.plans) : null;
  } catch (error) {
    planConfigLogger.warn({ err: error }, 'Plan config cache read failed');
    return null;
  }
}

async function writeCache(map: PlanConfigMap): Promise<void> {
  try {
    await getRedis().set(CACHE_KEY, JSON.stringify({ plans: Object.values(map) }), 'EX', CACHE_TTL_SECONDS);
  } catch (error) {
    planConfigLogger.warn({ err: error }, 'Plan config cache write failed');
  }
}

async function readPlanConfigMapFromDb(): Promise<PlanConfigMap> {
  const map = defaultPlanConfigMap();
  let rows: (typeof planQuotaConfigTable.$inferSelect)[];
  try {
    rows = await db.select().from(planQuotaConfigTable);
  } catch (error) {
    planConfigLogger.warn({ err: error }, 'Plan config read failed; using defaults');
    return map;
  }

  for (const row of rows) {
    const plan = billingPlanIdSchema.safeParse(row.planId);
    if (!plan.success) {
      continue;
    }
    const quotas = planQuotasSchema.safeParse({
      aiMessagesPerDay: row.aiMessagesPerDay,
      ttsCharactersPerDay: row.ttsCharactersPerDay,
      ttsCharactersPerMonth: row.ttsCharactersPerMonth,
      maxBooks: row.maxBooks,
    });
    if (!quotas.success) {
      planConfigLogger.warn({ planId: row.planId }, 'Ignoring out-of-bounds plan quota row');
      continue;
    }
    map[plan.data] = { plan: plan.data, quotas: quotas.data, updatedAt: row.updatedAt };
  }
  return map;
}

/** All three plan configs; missing rows or an unavailable database fall back to defaults. */
export async function getPlanConfigMap(): Promise<PlanConfigMap> {
  const cached = await readCache();
  if (cached) {
    return cached;
  }
  const map = await readPlanConfigMapFromDb();
  await writeCache(map);
  return map;
}

export async function getPlanQuotas(): Promise<Record<BillingPlanId, PlanQuotas>> {
  const map = await getPlanConfigMap();
  return {
    free: map.free.quotas,
    pro: map.pro.quotas,
    max: map.max.quotas,
  };
}

export async function invalidatePlanConfigCache(): Promise<void> {
  try {
    await getRedis().del(CACHE_KEY);
  } catch (error) {
    planConfigLogger.warn({ err: error }, 'Plan config cache invalidation failed');
  }
}

/** Replace all three plan configs in one transaction and drop the cache. */
export async function updatePlanConfigs(body: PutPlanConfigsBody, updatedBy: string): Promise<PlanConfigMap> {
  const now = new Date();
  await db.transaction(async (tx) => {
    for (const entry of body.plans) {
      const values = {
        aiMessagesPerDay: entry.quotas.aiMessagesPerDay,
        ttsCharactersPerDay: entry.quotas.ttsCharactersPerDay,
        ttsCharactersPerMonth: entry.quotas.ttsCharactersPerMonth,
        maxBooks: entry.quotas.maxBooks,
        updatedBy,
        updatedAt: now,
      };
      await tx
        .insert(planQuotaConfigTable)
        .values({ planId: entry.plan, ...values })
        .onConflictDoUpdate({ target: planQuotaConfigTable.planId, set: values });
    }
  });
  await invalidatePlanConfigCache();

  const map = defaultPlanConfigMap();
  for (const entry of body.plans) {
    map[entry.plan] = { plan: entry.plan, quotas: entry.quotas, updatedAt: now };
  }
  return map;
}
