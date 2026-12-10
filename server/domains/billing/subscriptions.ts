import { randomUUID } from 'node:crypto';

import { desc, eq, ilike, or } from 'drizzle-orm';

import type {
  BillingCycle,
  BillingPlanId,
  BillingSubscriptionState,
  GrantSubscriptionBody,
  PaidPlanId,
  SubscriptionAdminList,
  SubscriptionAdminRow,
  SubscriptionProvider,
  SubscriptionStatus,
  SubscriptionView,
} from '@/shared/billing';

import { subscription as subscriptionTable, user as userTable } from '@/server/db';
import { db } from '@/server/infra/db';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError, NotFoundError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';
import { getEntitlements, invalidateEntitlements } from './entitlements.ts';

const SUBSCRIPTION_LIST_LIMIT = 50;

const adminUserSelection = {
  id: userTable.id,
  name: userTable.name,
  email: userTable.email,
  username: userTable.username,
};

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function toSubscriptionView(row: typeof subscriptionTable.$inferSelect): SubscriptionView {
  return {
    id: row.id,
    userId: row.userId,
    plan: row.plan as BillingPlanId,
    status: row.status as SubscriptionStatus,
    provider: row.provider as SubscriptionProvider,
    currentPeriodStart: row.currentPeriodStart,
    currentPeriodEnd: row.currentPeriodEnd,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function findUserByLogin(login: string) {
  const pattern = escapeLikePattern(login.trim());
  const rows = await db
    .select(adminUserSelection)
    .from(userTable)
    .where(or(ilike(userTable.email, pattern), ilike(userTable.username, pattern)))
    .limit(1);
  return rows[0] ?? null;
}

async function selectAdminRowByUserId(userId: string): Promise<SubscriptionAdminRow> {
  const rows = await db
    .select({ subscription: subscriptionTable, user: adminUserSelection })
    .from(subscriptionTable)
    .innerJoin(userTable, eq(subscriptionTable.userId, userTable.id))
    .where(eq(subscriptionTable.userId, userId))
    .limit(1);
  const row = rows[0];
  if (!row) {
    throw new AppError(HTTP_STATUS.INTERNAL_ERROR, ERROR_CODES.INTERNAL_SERVER_ERROR);
  }
  return { subscription: toSubscriptionView(row.subscription), user: row.user };
}

/** Admin list, most recently updated first, with an optional email/username/name search. */
export async function listSubscriptions(query?: string): Promise<SubscriptionAdminList> {
  const search = query?.trim();
  const where = search
    ? or(
        ilike(userTable.email, `%${escapeLikePattern(search)}%`),
        ilike(userTable.username, `%${escapeLikePattern(search)}%`),
        ilike(userTable.name, `%${escapeLikePattern(search)}%`),
      )
    : undefined;

  const rows = await db
    .select({ subscription: subscriptionTable, user: adminUserSelection })
    .from(subscriptionTable)
    .innerJoin(userTable, eq(subscriptionTable.userId, userTable.id))
    .where(where)
    .orderBy(desc(subscriptionTable.updatedAt))
    .limit(SUBSCRIPTION_LIST_LIMIT);

  return {
    subscriptions: rows.map((row) => ({
      subscription: toSubscriptionView(row.subscription),
      user: row.user,
    })),
  };
}

/**
 * Manually grant or overwrite a paid subscription for an existing account.
 * Payment adapters will write the same table; this path is for testing and
 * comped accounts until the adapter exists.
 */
export async function grantSubscription(input: GrantSubscriptionBody): Promise<SubscriptionAdminRow> {
  const user = await findUserByLogin(input.user);
  if (!user) {
    throw new NotFoundError(ERROR_CODES.BILLING.USER_NOT_FOUND);
  }

  const now = new Date();
  const updateValues = {
    plan: input.plan,
    status: 'active',
    provider: 'manual',
    providerCustomerId: null,
    providerSubscriptionId: null,
    currentPeriodStart: now,
    currentPeriodEnd: input.currentPeriodEnd,
    cancelAtPeriodEnd: false,
    updatedAt: now,
  };
  await db
    .insert(subscriptionTable)
    .values({ id: randomUUID(), userId: user.id, ...updateValues })
    .onConflictDoUpdate({ target: subscriptionTable.userId, set: updateValues });

  await invalidateEntitlements(user.id);
  return selectAdminRowByUserId(user.id);
}

/** Revoke a subscription immediately (admin comp/billing cleanup). */
export async function revokeSubscription(subscriptionId: string): Promise<void> {
  const rows = await db
    .select({ userId: subscriptionTable.userId })
    .from(subscriptionTable)
    .where(eq(subscriptionTable.id, subscriptionId))
    .limit(1);
  const row = rows[0];
  if (!row) {
    throw new NotFoundError(ERROR_CODES.BILLING.SUBSCRIPTION_NOT_FOUND);
  }

  await db.delete(subscriptionTable).where(eq(subscriptionTable.id, subscriptionId));
  await invalidateEntitlements(row.userId);
}

const CYCLE_DAYS: Record<BillingCycle, number> = { monthly: 30, yearly: 365 };

/** Effective plan of the signed-in user, for the self-serve /pricing surfaces. */
export async function getUserBillingState(userId: string): Promise<BillingSubscriptionState> {
  const entitlements = await getEntitlements(userId);
  return {
    plan: entitlements.plan,
    status: entitlements.status,
    periodEnd: entitlements.periodEnd,
    cancelAtPeriodEnd: entitlements.cancelAtPeriodEnd,
  };
}

/**
 * Stub checkout: activates the paid plan for one cycle without any charge.
 * The payment-platform adapter replaces this call with provider webhooks —
 * everything downstream (entitlements, quotas) already works off this table.
 */
export async function startSubscriptionCheckout(
  userId: string,
  input: { plan: PaidPlanId; cycle: BillingCycle },
): Promise<BillingSubscriptionState> {
  const now = new Date();
  const updateValues = {
    plan: input.plan,
    status: 'active',
    provider: 'stub',
    providerCustomerId: null,
    providerSubscriptionId: null,
    currentPeriodStart: now,
    currentPeriodEnd: new Date(now.getTime() + CYCLE_DAYS[input.cycle] * 86_400_000),
    cancelAtPeriodEnd: false,
    updatedAt: now,
  };
  await db
    .insert(subscriptionTable)
    .values({ id: randomUUID(), userId, ...updateValues })
    .onConflictDoUpdate({ target: subscriptionTable.userId, set: updateValues });

  await invalidateEntitlements(userId);
  return getUserBillingState(userId);
}

/** User-initiated cancel: paid perks remain until the current period ends. */
export async function cancelUserSubscription(userId: string): Promise<BillingSubscriptionState> {
  const rows = await db
    .select({ id: subscriptionTable.id })
    .from(subscriptionTable)
    .where(eq(subscriptionTable.userId, userId))
    .limit(1);
  if (!rows[0]) {
    throw new NotFoundError(ERROR_CODES.BILLING.SUBSCRIPTION_NOT_FOUND);
  }

  const now = new Date();
  await db
    .update(subscriptionTable)
    .set({ status: 'canceled', cancelAtPeriodEnd: true, updatedAt: now })
    .where(eq(subscriptionTable.userId, userId));

  await invalidateEntitlements(userId);
  return getUserBillingState(userId);
}
