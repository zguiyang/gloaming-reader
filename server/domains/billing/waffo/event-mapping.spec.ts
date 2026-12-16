import { describe, expect, it } from 'vitest';

import {
  isUnverifiedOverwrite,
  mapWaffoSubscriptionEvent,
  parseWaffoDate,
  resolveWaffoPlanCycle,
  type ExistingWaffoSubscription,
} from './event-mapping.ts';

const now = new Date('2026-12-10T12:00:00.000Z');

const existing: ExistingWaffoSubscription = {
  plan: 'pro',
  status: 'active',
  providerSubscriptionId: 'ORD_old',
  currentPeriodStart: new Date('2026-11-10T00:00:00.000Z'),
  currentPeriodEnd: new Date('2026-12-10T00:00:00.000Z'),
  cancelAtPeriodEnd: false,
};

describe('resolveWaffoPlanCycle', () => {
  it('prefers product metadata over order metadata', () => {
    expect(
      resolveWaffoPlanCycle({
        productMetadata: { plan: 'max', cycle: 'yearly' },
        orderMetadata: { plan: 'pro', cycle: 'monthly' },
      }),
    ).toEqual({ plan: 'max', cycle: 'yearly' });
  });

  it('falls back to the product name and billing period', () => {
    expect(resolveWaffoPlanCycle({ productName: 'Pro Yearly' })).toEqual({ plan: 'pro', cycle: 'yearly' });
    expect(resolveWaffoPlanCycle({ productMetadata: { plan: 'max' }, billingPeriod: 'monthly' })).toEqual({
      plan: 'max',
      cycle: 'monthly',
    });
  });

  it('returns null when no plan can be resolved', () => {
    expect(resolveWaffoPlanCycle({ productName: 'Reader Membership' })).toBeNull();
  });
});

describe('parseWaffoDate', () => {
  it('keeps date-only bounds at local midnight', () => {
    expect(parseWaffoDate('2026-12-10')).toEqual(new Date('2026-12-10T00:00:00'));
  });

  it('returns null for missing or invalid values', () => {
    expect(parseWaffoDate(undefined)).toBeNull();
    expect(parseWaffoDate('not-a-date')).toBeNull();
  });
});

describe('mapWaffoSubscriptionEvent', () => {
  it('upserts an active subscription on activation', () => {
    expect(
      mapWaffoSubscriptionEvent(
        'subscription.activated',
        {
          orderId: 'ORD_new',
          productMetadata: { plan: 'pro', cycle: 'monthly' },
          currentPeriodStart: '2026-12-10',
          currentPeriodEnd: '2027-01-09',
        },
        null,
        now,
      ),
    ).toEqual({
      kind: 'upsert',
      plan: 'pro',
      status: 'active',
      currentPeriodStart: new Date('2026-12-10T00:00:00'),
      currentPeriodEnd: new Date('2027-01-09T00:00:00'),
      cancelAtPeriodEnd: false,
    });
  });

  it('does not guess a plan on a plan-change event', () => {
    expect(mapWaffoSubscriptionEvent('subscription.plan_changed', {}, existing, now)).toEqual({
      kind: 'none',
      reason: 'plan_unresolved',
    });
  });

  it('marks a matching cancellation as ending at period end', () => {
    expect(
      mapWaffoSubscriptionEvent(
        'subscription.canceling',
        { orderId: 'ORD_old', currentPeriodEnd: '2026-12-10' },
        existing,
        now,
      ),
    ).toEqual({
      kind: 'update',
      status: 'canceled',
      currentPeriodEnd: new Date('2026-12-10T00:00:00'),
      cancelAtPeriodEnd: true,
    });
  });

  it('ignores terminal events from a superseded order', () => {
    expect(
      mapWaffoSubscriptionEvent(
        'subscription.canceled',
        { orderId: 'ORD_old', currentPeriodEnd: '2026-12-10' },
        { ...existing, providerSubscriptionId: 'ORD_new' },
        now,
      ),
    ).toEqual({ kind: 'none', reason: 'order_mismatch' });
  });

  it('expires the subscription on a matching terminal cancellation', () => {
    expect(
      mapWaffoSubscriptionEvent(
        'subscription.canceled',
        { orderId: 'ORD_old', currentPeriodEnd: '2026-12-10' },
        existing,
        now,
      ),
    ).toEqual({
      kind: 'update',
      status: 'expired',
      currentPeriodEnd: new Date('2026-12-10T00:00:00'),
      cancelAtPeriodEnd: false,
    });
  });

  it('records past due only for the matching order', () => {
    expect(
      mapWaffoSubscriptionEvent(
        'subscription.past_due',
        { orderId: 'ORD_old', currentPeriodEnd: '2026-12-10' },
        existing,
        now,
      ),
    ).toEqual({
      kind: 'update',
      status: 'past_due',
      currentPeriodEnd: new Date('2026-12-10T00:00:00'),
    });
    expect(mapWaffoSubscriptionEvent('subscription.past_due', { orderId: 'ORD_other' }, existing, now)).toEqual({
      kind: 'none',
      reason: 'order_mismatch',
    });
  });

  it('leaves state unchanged for informational events', () => {
    expect(mapWaffoSubscriptionEvent('order.completed', { orderId: 'ORD_old' }, existing, now)).toEqual({
      kind: 'none',
      reason: 'state_unchanged',
    });
  });

  it('expires the subscription immediately on a matching refund', () => {
    expect(
      mapWaffoSubscriptionEvent('refund.succeeded', { orderId: 'ORD_old', refundedAmount: '59.00' }, existing, now),
    ).toEqual({
      kind: 'update',
      status: 'expired',
      currentPeriodEnd: now,
      cancelAtPeriodEnd: false,
    });
  });

  it('expires the subscription immediately on a matching chargeback', () => {
    expect(mapWaffoSubscriptionEvent('chargeback.filed', { orderId: 'ORD_old' }, existing, now)).toEqual({
      kind: 'update',
      status: 'expired',
      currentPeriodEnd: now,
      cancelAtPeriodEnd: false,
    });
  });

  it('ignores refund and chargeback events from a superseded order', () => {
    const superseded = { ...existing, providerSubscriptionId: 'ORD_new' };
    expect(mapWaffoSubscriptionEvent('refund.succeeded', { orderId: 'ORD_old' }, superseded, now)).toEqual({
      kind: 'none',
      reason: 'order_mismatch',
    });
    expect(mapWaffoSubscriptionEvent('chargeback.filed', { orderId: 'ORD_old' }, superseded, now)).toEqual({
      kind: 'none',
      reason: 'order_mismatch',
    });
    expect(mapWaffoSubscriptionEvent('refund.succeeded', { orderId: 'ORD_old' }, null, now)).toEqual({
      kind: 'none',
      reason: 'order_mismatch',
    });
  });

  it('leaves state unchanged on failed refunds and chargeback updates', () => {
    expect(mapWaffoSubscriptionEvent('refund.failed', { orderId: 'ORD_old' }, existing, now)).toEqual({
      kind: 'none',
      reason: 'state_unchanged',
    });
    expect(mapWaffoSubscriptionEvent('chargeback.updated', { orderId: 'ORD_old' }, existing, now)).toEqual({
      kind: 'none',
      reason: 'state_unchanged',
    });
  });
});

describe('isUnverifiedOverwrite', () => {
  const activation = {
    orderId: 'ORD_other',
    productMetadata: { plan: 'pro', cycle: 'monthly' },
  };

  it('blocks an email-fallback activation that would replace an active paid plan', () => {
    expect(isUnverifiedOverwrite(activation, existing, 'user-victim')).toBe(true);
    expect(
      isUnverifiedOverwrite({ ...activation, merchantProvidedBuyerIdentity: 'user-attacker' }, existing, 'user-victim'),
    ).toBe(true);
  });

  it('allows a server-created checkout for the same user (plan change)', () => {
    expect(
      isUnverifiedOverwrite({ ...activation, merchantProvidedBuyerIdentity: 'user-victim' }, existing, 'user-victim'),
    ).toBe(false);
  });

  it('allows renewals of the existing order', () => {
    expect(isUnverifiedOverwrite({ ...activation, orderId: 'ORD_old' }, existing, 'user-victim')).toBe(false);
  });

  it('allows first-time grants and replaces of non-active subscriptions', () => {
    expect(isUnverifiedOverwrite(activation, null, 'user-new')).toBe(false);
    expect(isUnverifiedOverwrite(activation, { ...existing, plan: 'free' }, 'user-victim')).toBe(false);
    expect(isUnverifiedOverwrite(activation, { ...existing, status: 'expired' }, 'user-victim')).toBe(false);
    expect(isUnverifiedOverwrite(activation, { ...existing, status: 'canceled' }, 'user-victim')).toBe(false);
    expect(isUnverifiedOverwrite(activation, { ...existing, status: 'past_due' }, 'user-victim')).toBe(false);
  });
});
