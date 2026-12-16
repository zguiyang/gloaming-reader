import { randomUUID } from 'node:crypto';

import { eq, sql } from 'drizzle-orm';

import type { BillingPlanId, SubscriptionStatus } from '@/shared/billing';

import { subscription as subscriptionTable, user as userTable } from '@/server/db';
import { invalidateEntitlements } from '@/server/domains/billing/entitlements';
import { commonEnv } from '@/server/infra/config/env-common';
import { db } from '@/server/infra/db';
import { createLogger } from '@/server/infra/logging/logger';
import { currentWaffoMode, getWaffoClient, requireWaffoStoreId } from './client.ts';
import { parseWaffoDate, resolveWaffoPlanCycle } from './event-mapping.ts';

const reconcileLogger = createLogger('WaffoReconcile');

const PAGE_SIZE = 100;
const MAX_ORDERS = 5_000;

/** Provider order fields needed to repair local subscription state. */
export type ProviderSubscriptionOrder = {
  id: string;
  buyerEmail: string;
  status: string;
  testMode: boolean;
  merchantProvidedBuyerIdentity: string | null;
  metadata: Record<string, string> | null;
  billingPeriod: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  supersededByOrderId: string | null;
  createdAt: string;
  subscriptionProduct: { name: string } | null;
};

export type ReconcileSummary = {
  scanned: number;
  granted: number;
  updated: number;
  expired: number;
  skipped: number;
};

const OPEN_PROVIDER_STATUSES = new Set(['active', 'trialing', 'canceling', 'past_due']);
const TERMINAL_PROVIDER_STATUSES = new Set(['canceled', 'closed', 'expired']);

/** Provider order status → local subscription status; `pending` is pre-payment (null = no grant). */
export function mapProviderOrderStatus(
  status: string,
): { status: SubscriptionStatus; cancelAtPeriodEnd: boolean } | null {
  switch (status) {
    case 'active':
      return { status: 'active', cancelAtPeriodEnd: false };
    case 'trialing':
      return { status: 'trialing', cancelAtPeriodEnd: false };
    case 'canceling':
      return { status: 'canceled', cancelAtPeriodEnd: true };
    case 'past_due':
      return { status: 'past_due', cancelAtPeriodEnd: false };
    case 'canceled':
    case 'closed':
    case 'expired':
      return { status: 'expired', cancelAtPeriodEnd: false };
    default:
      return null;
  }
}

/**
 * The order that should drive the local row: an open order not superseded by a
 * plan change, newest first. Terminal orders never win.
 */
export function selectCurrentProviderOrder(orders: ProviderSubscriptionOrder[]): ProviderSubscriptionOrder | null {
  const open = orders
    .filter((order) => OPEN_PROVIDER_STATUSES.has(order.status) && !order.supersededByOrderId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return open[0] ?? null;
}

const ORDERS_QUERY = `query ($storeId: String!, $limit: Int!, $offset: Int!) {
  subscriptionOrders(storeId: $storeId, limit: $limit, offset: $offset) {
    id
    buyerEmail
    status
    testMode
    merchantProvidedBuyerIdentity
    metadata
    billingPeriod
    currentPeriodStart
    currentPeriodEnd
    supersededByOrderId
    createdAt
    subscriptionProduct { name }
  }
}`;

async function fetchAllOrders(storeId: string): Promise<ProviderSubscriptionOrder[]> {
  const client = getWaffoClient();
  const orders: ProviderSubscriptionOrder[] = [];
  for (let offset = 0; offset < MAX_ORDERS; offset += PAGE_SIZE) {
    const result = await client.graphql.query<{ subscriptionOrders: ProviderSubscriptionOrder[] }>({
      query: ORDERS_QUERY,
      variables: { storeId, limit: PAGE_SIZE, offset },
    });
    if (result.errors?.length) {
      throw new Error(`Waffo reconciliation query failed: ${result.errors.map((e) => e.message).join('; ')}`);
    }
    const page = result.data?.subscriptionOrders ?? [];
    orders.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return orders;
}

async function resolveOrderUserId(order: ProviderSubscriptionOrder): Promise<string | null> {
  const identity = order.merchantProvidedBuyerIdentity?.trim();
  if (identity) {
    const [byId] = await db.select({ id: userTable.id }).from(userTable).where(eq(userTable.id, identity)).limit(1);
    if (byId) return byId.id;
  }
  const email = order.buyerEmail?.trim();
  if (!email) return null;
  const [byEmail] = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(sql`lower(${userTable.email}) = lower(${email})`)
    .limit(1);
  return byEmail?.id ?? null;
}

/**
 * Repair local subscription state from the provider's order list: grants missed
 * activations, syncs status/period drift, and expires subscriptions whose
 * provider order reached a terminal state. Manual/mor rows are never touched.
 * Refund revocation stays webhook-driven; order status alone cannot see refunds.
 */
export async function reconcileWaffoSubscriptions(): Promise<ReconcileSummary> {
  const summary: ReconcileSummary = { scanned: 0, granted: 0, updated: 0, expired: 0, skipped: 0 };
  if (!commonEnv.BILLING_ENABLED) {
    return summary;
  }
  const storeId = await requireWaffoStoreId();
  const expectTestMode = currentWaffoMode() === 'test';
  const orders = (await fetchAllOrders(storeId)).filter((order) => order.testMode === expectTestMode);
  summary.scanned = orders.length;

  const byUser = new Map<string, ProviderSubscriptionOrder[]>();
  for (const order of orders) {
    const userId = await resolveOrderUserId(order);
    if (!userId) {
      summary.skipped += 1;
      continue;
    }
    const list = byUser.get(userId) ?? [];
    list.push(order);
    byUser.set(userId, list);
  }

  for (const [userId, userOrders] of byUser) {
    const [row] = await db.select().from(subscriptionTable).where(eq(subscriptionTable.userId, userId)).limit(1);
    if (row && row.provider !== 'waffo') {
      summary.skipped += userOrders.length;
      continue;
    }

    const current = selectCurrentProviderOrder(userOrders);
    if (current) {
      const mapped = mapProviderOrderStatus(current.status);
      const resolved = resolveWaffoPlanCycle({
        productName: current.subscriptionProduct?.name,
        orderMetadata: current.metadata ?? undefined,
        billingPeriod: current.billingPeriod ?? undefined,
      });
      if (!mapped || !resolved) {
        reconcileLogger.warn(
          { userId, orderId: current.id, status: current.status },
          'Reconcile: plan/status unresolved',
        );
        summary.skipped += 1;
        continue;
      }
      const periodStart = parseWaffoDate(current.currentPeriodStart ?? undefined);
      const periodEnd = parseWaffoDate(current.currentPeriodEnd ?? undefined);
      const plan: BillingPlanId = resolved.plan;

      const needsGrant =
        !row || row.plan === 'free' || row.providerSubscriptionId !== current.id || row.status === 'expired';
      if (needsGrant) {
        const values = {
          plan,
          status: mapped.status,
          provider: 'waffo',
          providerCustomerId: current.merchantProvidedBuyerIdentity ?? null,
          providerSubscriptionId: current.id,
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: mapped.cancelAtPeriodEnd,
          updatedAt: new Date(),
        };
        await db
          .insert(subscriptionTable)
          .values({ id: randomUUID(), userId, ...values })
          .onConflictDoUpdate({ target: subscriptionTable.userId, set: values });
        summary.granted += 1;
        await invalidateEntitlements(userId);
        reconcileLogger.info({ userId, orderId: current.id, plan }, 'Reconcile: granted from provider state');
        continue;
      }

      const drift =
        row.status !== mapped.status ||
        row.cancelAtPeriodEnd !== mapped.cancelAtPeriodEnd ||
        row.plan !== plan ||
        (periodEnd !== null && row.currentPeriodEnd?.getTime() !== periodEnd.getTime());
      if (drift) {
        await db
          .update(subscriptionTable)
          .set({
            plan,
            status: mapped.status,
            cancelAtPeriodEnd: mapped.cancelAtPeriodEnd,
            ...(periodEnd !== null ? { currentPeriodEnd: periodEnd } : {}),
            updatedAt: new Date(),
          })
          .where(eq(subscriptionTable.userId, userId));
        summary.updated += 1;
        await invalidateEntitlements(userId);
        reconcileLogger.info({ userId, orderId: current.id }, 'Reconcile: synced drift');
      }
      continue;
    }

    // No open order: expire only when a terminal provider order matches the
    // local row. Users with no provider orders at all are left untouched so a
    // query problem can never mass-revoke paid accounts.
    if (row && row.status !== 'expired' && row.providerSubscriptionId) {
      const terminal = userOrders.find(
        (order) => order.id === row.providerSubscriptionId && TERMINAL_PROVIDER_STATUSES.has(order.status),
      );
      if (terminal) {
        await db
          .update(subscriptionTable)
          .set({ status: 'expired', cancelAtPeriodEnd: false, updatedAt: new Date() })
          .where(eq(subscriptionTable.userId, userId));
        summary.expired += 1;
        await invalidateEntitlements(userId);
        reconcileLogger.info({ userId, orderId: terminal.id }, 'Reconcile: expired terminal order');
      }
    }
  }

  return summary;
}
