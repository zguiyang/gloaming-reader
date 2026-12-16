import { randomUUID } from 'node:crypto';

import { eq, sql } from 'drizzle-orm';
import type { WebhookEvent, WebhookEventData } from '@waffo/pancake-ts';

import { billingEvent as billingEventTable, subscription as subscriptionTable, user as userTable } from '@/server/db';
import { db, type DbTransaction } from '@/server/infra/db';
import { createLogger } from '@/server/infra/logging/logger';
import { invalidateEntitlements } from '@/server/domains/billing/entitlements';
import { currentWaffoMode, getWaffoClient, requireWaffoStoreId } from './client.ts';
import { isUnverifiedOverwrite, mapWaffoSubscriptionEvent, type ExistingWaffoSubscription } from './event-mapping.ts';

const webhookLogger = createLogger('WaffoWebhook');

export type WaffoWebhookResult =
  | { status: 'accepted'; outcome: 'processed' | 'duplicate' | 'ignored' }
  | { status: 'invalid_signature' }
  | { status: 'wrong_target' };

async function resolveUserId(tx: DbTransaction, data: WebhookEventData): Promise<string | null> {
  const identity = data.merchantProvidedBuyerIdentity?.trim();
  if (identity) {
    const byId = await tx.select({ id: userTable.id }).from(userTable).where(eq(userTable.id, identity)).limit(1);
    if (byId[0]) {
      return byId[0].id;
    }
  }

  const email = data.buyerEmail?.trim();
  if (!email) {
    return null;
  }
  const rows = await tx
    .select({ id: userTable.id })
    .from(userTable)
    .where(sql`lower(${userTable.email}) = lower(${email})`)
    .limit(1);
  return rows[0]?.id ?? null;
}

function toExistingSubscription(row: typeof subscriptionTable.$inferSelect): ExistingWaffoSubscription {
  return {
    plan: row.plan as ExistingWaffoSubscription['plan'],
    status: row.status as ExistingWaffoSubscription['status'],
    providerSubscriptionId: row.providerSubscriptionId,
    currentPeriodStart: row.currentPeriodStart,
    currentPeriodEnd: row.currentPeriodEnd,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
  };
}

async function applyVerifiedEvent(event: WebhookEvent<WebhookEventData>): Promise<{
  outcome: 'processed' | 'duplicate' | 'ignored';
  userId: string | null;
  reason?: string;
}> {
  const now = new Date();
  const externalEventId = `${event.mode}:${event.storeId}:${event.eventType}:${event.eventId}`;

  const result = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(billingEventTable)
      .values({
        id: randomUUID(),
        provider: 'waffo',
        externalEventId,
        eventType: event.eventType,
        payload: event,
      })
      .onConflictDoNothing()
      .returning({ id: billingEventTable.id });

    const eventRow = inserted[0];
    if (!eventRow) {
      return { outcome: 'duplicate' as const, userId: null };
    }

    const userId = await resolveUserId(tx, event.data);
    if (!userId) {
      await tx.update(billingEventTable).set({ processedAt: now }).where(eq(billingEventTable.id, eventRow.id));
      return { outcome: 'ignored' as const, userId: null, reason: 'user_unresolved' };
    }

    const rows = await tx.select().from(subscriptionTable).where(eq(subscriptionTable.userId, userId)).limit(1);
    const existing = rows[0] ? toExistingSubscription(rows[0]) : null;
    const mutation = mapWaffoSubscriptionEvent(event.eventType, event.data, existing, now);

    if (mutation.kind === 'upsert' && isUnverifiedOverwrite(event.data, existing, userId)) {
      await tx.update(billingEventTable).set({ processedAt: now }).where(eq(billingEventTable.id, eventRow.id));
      return { outcome: 'ignored' as const, userId, reason: 'order_unverified' };
    }

    if (mutation.kind === 'upsert') {
      const updateValues = {
        plan: mutation.plan,
        status: 'active' as const,
        provider: 'waffo',
        providerCustomerId: event.data.merchantProvidedBuyerIdentity ?? null,
        providerSubscriptionId: event.data.orderId ?? existing?.providerSubscriptionId ?? null,
        currentPeriodStart: mutation.currentPeriodStart,
        currentPeriodEnd: mutation.currentPeriodEnd,
        cancelAtPeriodEnd: false,
        updatedAt: now,
      };
      await tx
        .insert(subscriptionTable)
        .values({ id: randomUUID(), userId, ...updateValues })
        .onConflictDoUpdate({ target: subscriptionTable.userId, set: updateValues });
    } else if (mutation.kind === 'update' && rows[0]) {
      const updateValues: Partial<typeof subscriptionTable.$inferInsert> = {
        status: mutation.status,
        updatedAt: now,
      };
      if (mutation.currentPeriodEnd) {
        updateValues.currentPeriodEnd = mutation.currentPeriodEnd;
      }
      if (mutation.cancelAtPeriodEnd !== undefined) {
        updateValues.cancelAtPeriodEnd = mutation.cancelAtPeriodEnd;
      }
      await tx.update(subscriptionTable).set(updateValues).where(eq(subscriptionTable.userId, userId));
    }

    await tx.update(billingEventTable).set({ processedAt: now }).where(eq(billingEventTable.id, eventRow.id));

    if (mutation.kind === 'none') {
      return { outcome: 'ignored' as const, userId, reason: mutation.reason };
    }
    return { outcome: 'processed' as const, userId };
  });

  if (result.userId) {
    await invalidateEntitlements(result.userId);
  }
  return result;
}

export async function handleWaffoWebhook(rawBody: string, signature: string | null): Promise<WaffoWebhookResult> {
  const client = getWaffoClient();

  let event: WebhookEvent<WebhookEventData>;
  try {
    event = client.webhooks.verify<WebhookEventData>(rawBody, signature, {
      environment: currentWaffoMode(),
    });
  } catch {
    webhookLogger.warn('Webhook signature verification failed');
    return { status: 'invalid_signature' };
  }

  const storeId = await requireWaffoStoreId();
  if (event.storeId !== storeId || event.mode !== currentWaffoMode()) {
    webhookLogger.warn(
      { eventId: event.eventId, eventType: event.eventType, storeId: event.storeId, mode: event.mode },
      'Webhook target mismatch',
    );
    return { status: 'wrong_target' };
  }

  const result = await applyVerifiedEvent(event);
  webhookLogger.info(
    {
      eventId: event.eventId,
      eventType: event.eventType,
      outcome: result.outcome,
      reason: result.reason,
    },
    'Waffo webhook handled',
  );
  return { status: 'accepted', outcome: result.outcome };
}
