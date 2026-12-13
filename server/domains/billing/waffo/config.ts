import { waffoConfigViewSchema, type PutWaffoConfigBody, type WaffoConfigView } from '@/shared/billing';

import { waffoProductConfig as waffoProductConfigTable } from '@/server/db';
import { getRedis } from '@/server/infra/cache';
import { db } from '@/server/infra/db';
import { createLogger } from '@/server/infra/logging/logger';

const configLogger = createLogger('WaffoProductConfig');
const CACHE_KEY = 'gloaming:billing:waffo-config:v1';
const CACHE_TTL_SECONDS = 60;
const SINGLETON_ID = 'default';

function toView(row: typeof waffoProductConfigTable.$inferSelect): WaffoConfigView {
  return {
    storeId: row.storeId,
    productProMonthly: row.productProMonthly,
    productProYearly: row.productProYearly,
    productMaxMonthly: row.productMaxMonthly,
    productMaxYearly: row.productMaxYearly,
    updatedAt: row.updatedAt,
  };
}

async function readCache(): Promise<WaffoConfigView | null> {
  try {
    const cached = await getRedis().get(CACHE_KEY);
    if (!cached) {
      return null;
    }
    const parsed = waffoConfigViewSchema.safeParse(JSON.parse(cached));
    return parsed.success ? parsed.data : null;
  } catch (error) {
    configLogger.warn({ err: error }, 'Waffo config cache read failed');
    return null;
  }
}

async function writeCache(view: WaffoConfigView): Promise<void> {
  try {
    await getRedis().set(CACHE_KEY, JSON.stringify(view), 'EX', CACHE_TTL_SECONDS);
  } catch (error) {
    configLogger.warn({ err: error }, 'Waffo config cache write failed');
  }
}

async function readFromDb(): Promise<WaffoConfigView | null> {
  try {
    const rows = await db.select().from(waffoProductConfigTable).limit(1);
    const row = rows[0];
    return row ? toView(row) : null;
  } catch (error) {
    configLogger.warn({ err: error }, 'Waffo config read failed');
    return null;
  }
}

/** Store and product IDs for hosted checkout; null until an admin saves them. */
export async function getWaffoConfig(): Promise<WaffoConfigView | null> {
  const cached = await readCache();
  if (cached) {
    return cached;
  }
  const view = await readFromDb();
  if (view) {
    await writeCache(view);
  }
  return view;
}

export async function invalidateWaffoConfigCache(): Promise<void> {
  try {
    await getRedis().del(CACHE_KEY);
  } catch (error) {
    configLogger.warn({ err: error }, 'Waffo config cache invalidation failed');
  }
}

export async function updateWaffoConfig(body: PutWaffoConfigBody, updatedBy: string): Promise<WaffoConfigView> {
  const now = new Date();
  const values = { ...body, updatedBy, updatedAt: now };
  await db
    .insert(waffoProductConfigTable)
    .values({ id: SINGLETON_ID, ...values })
    .onConflictDoUpdate({ target: waffoProductConfigTable.id, set: values });
  await invalidateWaffoConfigCache();
  return { ...body, updatedAt: now };
}
