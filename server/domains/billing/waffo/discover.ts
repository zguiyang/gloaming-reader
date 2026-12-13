import { z } from 'zod';

import {
  BILLING_CYCLES,
  PAID_PLAN_IDS,
  waffoStoreProductSchema,
  type BillingCycle,
  type PaidPlanId,
  type WaffoProductDiscovery,
  type WaffoStoreProduct,
} from '@/shared/billing';

import { getRedis } from '@/server/infra/cache';
import { createLogger } from '@/server/infra/logging/logger';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

import { getWaffoClient } from './client.ts';
import { getWaffoConfig } from './config.ts';
import { resolveWaffoPlanCycle } from './event-mapping.ts';

const discoveryLogger = createLogger('WaffoProductDiscovery');
const CACHE_TTL_SECONDS = 60;

const cacheKey = (storeId: string) => `gloaming:billing:waffo-products:v1:${storeId}`;

const PRODUCTS_QUERY = `query ($storeId: String!) {
  subscriptionProducts(storeId: $storeId, limit: 50) {
    id
    name
    status
    billingPeriod
    metadata
  }
}`;

type WaffoProductRow = {
  id: string;
  name: string;
  status: string;
  billingPeriod: string | null;
  metadata: unknown;
};

const cachedProductsSchema = z.array(waffoStoreProductSchema);

function metadataObject(raw: unknown): Record<string, string> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, string>;
  }
  if (typeof raw !== 'string' || !raw.trim()) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Classify active store products into app plan/cycle slots; unrecognized products keep nulls. */
function toStoreProducts(rows: WaffoProductRow[]): WaffoStoreProduct[] {
  const products: WaffoStoreProduct[] = [];
  for (const row of rows) {
    if (row.status !== 'active') {
      continue;
    }
    const resolved = resolveWaffoPlanCycle({
      productName: row.name,
      productMetadata: metadataObject(row.metadata),
      billingPeriod: row.billingPeriod ?? undefined,
    });
    products.push({
      productId: row.id,
      name: row.name,
      plan: resolved?.plan ?? null,
      cycle: resolved?.cycle ?? null,
    });
  }
  return products;
}

async function readCache(storeId: string): Promise<WaffoStoreProduct[] | null> {
  try {
    const cached = await getRedis().get(cacheKey(storeId));
    if (!cached) {
      return null;
    }
    const parsed = cachedProductsSchema.safeParse(JSON.parse(cached));
    return parsed.success ? parsed.data : null;
  } catch (error) {
    discoveryLogger.warn({ err: error }, 'Waffo product cache read failed');
    return null;
  }
}

async function writeCache(storeId: string, products: WaffoStoreProduct[]): Promise<void> {
  try {
    await getRedis().set(cacheKey(storeId), JSON.stringify(products), 'EX', CACHE_TTL_SECONDS);
  } catch (error) {
    discoveryLogger.warn({ err: error }, 'Waffo product cache write failed');
  }
}

async function fetchActiveProducts(storeId: string): Promise<WaffoStoreProduct[]> {
  const response = await getWaffoClient().graphql.query<{ subscriptionProducts: WaffoProductRow[] }>({
    query: PRODUCTS_QUERY,
    variables: { storeId },
  });
  const rows = response.data?.subscriptionProducts;
  if (!rows) {
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.BILLING.DISCOVERY_FAILED);
  }
  return toStoreProducts(rows);
}

/** Active products of the store, served from the short-lived Redis cache when warm. */
export async function listWaffoStoreProducts(storeId: string): Promise<WaffoStoreProduct[]> {
  const cached = await readCache(storeId);
  if (cached) {
    return cached;
  }
  const products = await fetchActiveProducts(storeId);
  await writeCache(storeId, products);
  return products;
}

/** Admin view: every active product plus the app pairs without exactly one sellable product. */
export async function discoverWaffoProducts(storeId: string): Promise<WaffoProductDiscovery> {
  const products = await listWaffoStoreProducts(storeId);
  const unresolved: WaffoProductDiscovery['unresolved'] = [];
  for (const plan of PAID_PLAN_IDS) {
    for (const cycle of BILLING_CYCLES) {
      const matches = products.filter((product) => product.plan === plan && product.cycle === cycle).length;
      if (matches !== 1) {
        unresolved.push({ plan, cycle, reason: matches === 0 ? 'missing' : 'ambiguous' });
      }
    }
  }
  return { storeId, fetchedAt: new Date().toISOString(), products, unresolved };
}

/** Resolve the product to charge for a plan/cycle pair, or fail as an unconfigured provider. */
export async function resolveWaffoProductId(plan: PaidPlanId, cycle: BillingCycle): Promise<string> {
  const config = await getWaffoConfig();
  if (!config) {
    throw new AppError(HTTP_STATUS.INTERNAL_ERROR, ERROR_CODES.BILLING.PROVIDER_NOT_CONFIGURED);
  }
  const products = await listWaffoStoreProducts(config.storeId);
  const matches = products.filter((product) => product.plan === plan && product.cycle === cycle);
  if (matches.length !== 1) {
    discoveryLogger.warn(
      { storeId: config.storeId, plan, cycle, matches: matches.length },
      'No unique Waffo product for plan/cycle',
    );
    throw new AppError(HTTP_STATUS.INTERNAL_ERROR, ERROR_CODES.BILLING.PROVIDER_NOT_CONFIGURED);
  }
  return matches[0].productId;
}
