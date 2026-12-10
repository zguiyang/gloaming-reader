import { randomUUID } from 'node:crypto';

import { ChangeTiming, WaffoPancakeError } from '@waffo/pancake-ts';
import { desc, eq, ilike, or } from 'drizzle-orm';

import type { Locale } from '@/i18n';
import type {
  BillingCheckoutResult,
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
import { env } from '@/server/infra/config/env';
import { db } from '@/server/infra/db';
import { createLogger } from '@/server/infra/logging/logger';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError, NotFoundError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';
import { inferBillingCycle } from './cycle.ts';
import { getEntitlements, invalidateEntitlements } from './entitlements.ts';
import {
  getWaffoClient,
  requireWaffoConfig,
  toCashierLanguage,
  waffoProductId,
  waffoReturnUrl,
} from './waffo/client.ts';
import { decidePlanChangeTiming } from './waffo/policy.ts';

const SUBSCRIPTION_LIST_LIMIT = 50;
const billingLogger = createLogger('BillingSubscriptions');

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

async function findSubscriptionRow(userId: string): Promise<typeof subscriptionTable.$inferSelect | null> {
  const rows = await db.select().from(subscriptionTable).where(eq(subscriptionTable.userId, userId)).limit(1);
  return rows[0] ?? null;
}

/** Effective plan of the signed-in user, for the self-serve /pricing surfaces. */
export async function getUserBillingState(userId: string): Promise<BillingSubscriptionState> {
  const entitlements = await getEntitlements(userId);
  return {
    plan: entitlements.plan,
    status: entitlements.status,
    provider: entitlements.provider,
    cycle: entitlements.cycle,
    periodEnd: entitlements.periodEnd,
    cancelAtPeriodEnd: entitlements.cancelAtPeriodEnd,
  };
}

function waffoFailureStatus(error: unknown): number | undefined {
  return error instanceof WaffoPancakeError ? error.status : undefined;
}

async function createWaffoCheckout(
  userId: string,
  input: { plan: PaidPlanId; cycle: BillingCycle; email: string; locale: Locale },
): Promise<BillingCheckoutResult> {
  try {
    const { checkoutUrl } = await getWaffoClient().checkout.authenticated.create({
      productId: waffoProductId(input.plan, input.cycle),
      currency: 'USD',
      buyerIdentity: userId,
      buyerEmail: input.email,
      successUrl: waffoReturnUrl(false),
      language: toCashierLanguage(input.locale),
      metadata: { plan: input.plan, cycle: input.cycle, source: 'checkout' },
    });
    return { mode: 'redirect', checkoutUrl };
  } catch (error) {
    billingLogger.error(
      { status: waffoFailureStatus(error), plan: input.plan, cycle: input.cycle },
      'Waffo checkout creation failed',
    );
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.BILLING.CHECKOUT_FAILED);
  }
}

async function startWaffoCheckout(
  userId: string,
  input: { plan: PaidPlanId; cycle: BillingCycle; email: string; locale: Locale },
): Promise<BillingCheckoutResult> {
  const [entitlements, row] = await Promise.all([getEntitlements(userId), findSubscriptionRow(userId)]);

  if (entitlements.plan !== 'free' && row) {
    if (row.provider === 'manual') {
      throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODES.BILLING.MANUAL_SUBSCRIPTION);
    }
    if (row.provider === 'waffo' && row.providerSubscriptionId) {
      const currentPlan = row.plan as BillingPlanId;
      const currentCycle =
        inferBillingCycle(row.currentPeriodStart, row.currentPeriodEnd) ?? entitlements.cycle ?? 'monthly';
      if (currentPlan === input.plan && currentCycle === input.cycle) {
        throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODES.BILLING.ALREADY_ON_PLAN);
      }

      const decision = decidePlanChangeTiming({
        currentPlan,
        currentCycle,
        targetPlan: input.plan,
        targetCycle: input.cycle,
        periodEnd: entitlements.periodEnd,
        now: new Date(),
      });
      if ('error' in decision) {
        throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODES.BILLING.PLAN_CHANGE_WINDOW);
      }

      try {
        const { checkoutUrl } = await getWaffoClient().checkout.authenticated.createPlanChange({
          originOrderId: row.providerSubscriptionId,
          productId: waffoProductId(input.plan, input.cycle),
          currency: 'USD',
          buyerIdentity: userId,
          changeTiming: decision.timing === 'immediate' ? ChangeTiming.Immediate : ChangeTiming.NextPeriod,
          successUrl: waffoReturnUrl(true),
          language: toCashierLanguage(input.locale),
          metadata: { plan: input.plan, cycle: input.cycle, source: 'plan_change' },
        });
        return { mode: 'redirect', checkoutUrl };
      } catch (error) {
        billingLogger.error(
          {
            status: waffoFailureStatus(error),
            plan: input.plan,
            cycle: input.cycle,
            timing: decision.timing,
          },
          'Waffo plan change creation failed',
        );
        throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.BILLING.CHECKOUT_FAILED);
      }
    }
    if (row.provider === 'mor') {
      throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODES.BILLING.PLAN_CHANGE_UNAVAILABLE);
    }
  }

  return createWaffoCheckout(userId, input);
}

/** Self-serve checkout; the adapter decides between local activation and a hosted redirect. */
export async function startSubscriptionCheckout(
  userId: string,
  input: { plan: PaidPlanId; cycle: BillingCycle; email: string; locale: Locale },
): Promise<BillingCheckoutResult> {
  if (env.BILLING_PROVIDER === 'waffo') {
    return startWaffoCheckout(userId, input);
  }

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
  return { mode: 'activated', subscription: await getUserBillingState(userId) };
}

async function cancelWaffoSubscription(
  userId: string,
  row: typeof subscriptionTable.$inferSelect,
): Promise<BillingSubscriptionState> {
  if (!row.providerSubscriptionId) {
    throw new NotFoundError(ERROR_CODES.BILLING.SUBSCRIPTION_NOT_FOUND);
  }

  let terminal = false;
  try {
    const result = await getWaffoClient().orders.cancelSubscription({ orderId: row.providerSubscriptionId });
    terminal = result.status === 'canceled';
  } catch (error) {
    billingLogger.error({ status: waffoFailureStatus(error) }, 'Waffo subscription cancel failed');
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.BILLING.CANCEL_FAILED);
  }

  const now = new Date();
  await db
    .update(subscriptionTable)
    .set({
      status: terminal ? 'expired' : 'canceled',
      cancelAtPeriodEnd: !terminal,
      updatedAt: now,
    })
    .where(eq(subscriptionTable.userId, userId));

  await invalidateEntitlements(userId);
  return getUserBillingState(userId);
}

/** User-initiated cancel: paid perks remain until the current period ends. */
export async function cancelUserSubscription(userId: string): Promise<BillingSubscriptionState> {
  const row = await findSubscriptionRow(userId);
  if (!row) {
    throw new NotFoundError(ERROR_CODES.BILLING.SUBSCRIPTION_NOT_FOUND);
  }
  if (row.provider === 'waffo') {
    return cancelWaffoSubscription(userId, row);
  }

  const now = new Date();
  await db
    .update(subscriptionTable)
    .set({ status: 'canceled', cancelAtPeriodEnd: true, updatedAt: now })
    .where(eq(subscriptionTable.userId, userId));

  await invalidateEntitlements(userId);
  return getUserBillingState(userId);
}

/** Hosted customer portal link; the URL is a bearer credential and must not be stored or logged. */
export async function createBillingPortalUrl(userId: string): Promise<string> {
  const row = await findSubscriptionRow(userId);
  if (row?.provider !== 'waffo') {
    throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODES.BILLING.PORTAL_UNAVAILABLE);
  }

  try {
    const { portalUrl } = await getWaffoClient().auth.createCustomerPortalLink({
      storeId: requireWaffoConfig().storeId,
      buyerIdentity: userId,
    });
    return portalUrl;
  } catch (error) {
    billingLogger.error({ status: waffoFailureStatus(error) }, 'Waffo portal link creation failed');
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.BILLING.PORTAL_FAILED);
  }
}
