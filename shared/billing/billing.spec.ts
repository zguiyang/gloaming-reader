import { describe, expect, it } from 'vitest';

import {
  BILLING_PLAN_IDS,
  DEFAULT_PLAN_QUOTAS,
  ENTITLEMENT_PLAN_IDS,
  PLAN_DISPLAY_PRICES,
  billingCheckoutResultSchema,
  billingSubscriptionStateSchema,
  billingUsageStateSchema,
  entitlementPlanIdSchema,
  grantSubscriptionBodySchema,
  planQuotasSchema,
  putPlanConfigsBodySchema,
  putWaffoConfigBodySchema,
  subscriptionViewSchema,
  waffoConfigResponseSchema,
  waffoConfigViewSchema,
  waffoProductDiscoverySchema,
} from './index.ts';

describe('billing plan contracts', () => {
  it('declares the three plans with defaults inside their bounds', () => {
    expect(BILLING_PLAN_IDS).toEqual(['free', 'pro', 'max']);
    for (const plan of BILLING_PLAN_IDS) {
      expect(planQuotasSchema.safeParse(DEFAULT_PLAN_QUOTAS[plan]).success).toBe(true);
      expect(PLAN_DISPLAY_PRICES[plan]).toBeDefined();
    }
  });

  it('keeps monthly TTS pools at least as large as the daily cap', () => {
    for (const plan of BILLING_PLAN_IDS) {
      const quotas = DEFAULT_PLAN_QUOTAS[plan];
      expect(quotas.ttsCharactersPerMonth).toBeGreaterThanOrEqual(quotas.ttsCharactersPerDay);
    }
  });

  it('rejects out-of-bounds quota updates', () => {
    const tooManyAi = { ...DEFAULT_PLAN_QUOTAS.pro, aiMessagesPerDay: 10_001 };
    expect(planQuotasSchema.safeParse(tooManyAi).success).toBe(false);
    const zeroBooks = { ...DEFAULT_PLAN_QUOTAS.pro, maxBooks: 0 };
    expect(planQuotasSchema.safeParse(zeroBooks).success).toBe(false);
  });

  it('keeps the unlimited tier internal to entitlement state', () => {
    expect(ENTITLEMENT_PLAN_IDS).toEqual([...BILLING_PLAN_IDS, 'unlimited']);
    expect(BILLING_PLAN_IDS).not.toContain('unlimited');
    expect(entitlementPlanIdSchema.safeParse('unlimited').success).toBe(true);
    expect(entitlementPlanIdSchema.safeParse('enterprise').success).toBe(false);

    expect(
      billingSubscriptionStateSchema.safeParse({
        plan: 'unlimited',
        status: null,
        provider: null,
        cycle: null,
        periodEnd: null,
        cancelAtPeriodEnd: false,
      }).success,
    ).toBe(true);

    const usage = {
      plan: 'unlimited',
      aiDaily: { used: 0, limit: 1_000, resetAt: null },
      ttsDaily: { used: 0, limit: 100_000, resetAt: null },
      ttsMonthly: { used: 0, limit: 500_000, resetAt: null },
      books: { used: 0, limit: 1_000, resetAt: null },
    };
    expect(billingUsageStateSchema.safeParse(usage).success).toBe(true);
    expect(billingUsageStateSchema.safeParse({ ...usage, plan: 'enterprise' }).success).toBe(false);
  });

  it('requires all three unique plans in a config update', () => {
    const full = BILLING_PLAN_IDS.map((plan) => ({ plan, quotas: DEFAULT_PLAN_QUOTAS[plan] }));
    expect(putPlanConfigsBodySchema.safeParse({ plans: full }).success).toBe(true);
    expect(putPlanConfigsBodySchema.safeParse({ plans: full.slice(0, 2) }).success).toBe(false);
    expect(putPlanConfigsBodySchema.safeParse({ plans: [full[0], full[0], full[0]] }).success).toBe(false);
  });

  it('accepts only paid plans with a future period end when granting', () => {
    const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    expect(
      grantSubscriptionBodySchema.safeParse({ user: 'reader@example.com', plan: 'pro', currentPeriodEnd: future })
        .success,
    ).toBe(true);
    expect(
      grantSubscriptionBodySchema.safeParse({ user: 'reader', plan: 'free', currentPeriodEnd: future }).success,
    ).toBe(false);
    const past = new Date(Date.now() - 1000).toISOString();
    expect(grantSubscriptionBodySchema.safeParse({ user: 'reader', plan: 'max', currentPeriodEnd: past }).success).toBe(
      false,
    );
  });

  it('parses a subscription view with serialized dates', () => {
    const parsed = subscriptionViewSchema.safeParse({
      id: 'sub_1',
      userId: 'user_1',
      plan: 'pro',
      status: 'active',
      provider: 'manual',
      currentPeriodStart: new Date().toISOString(),
      currentPeriodEnd: new Date().toISOString(),
      cancelAtPeriodEnd: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    expect(parsed.success).toBe(true);
  });

  it('parses the billing state and rejects unknown providers', () => {
    const state = {
      plan: 'pro',
      status: 'active',
      provider: 'waffo',
      cycle: 'monthly',
      periodEnd: new Date().toISOString(),
      cancelAtPeriodEnd: false,
    };
    expect(billingSubscriptionStateSchema.safeParse(state).success).toBe(true);
    expect(billingSubscriptionStateSchema.safeParse({ ...state, provider: 'stripe' }).success).toBe(false);
    expect(billingSubscriptionStateSchema.safeParse({ ...state, provider: 'stub' }).success).toBe(false);
    expect(billingSubscriptionStateSchema.safeParse({ ...state, plan: 'free', provider: null }).success).toBe(true);
  });

  it('validates the Waffo store config payload', () => {
    expect(putWaffoConfigBodySchema.safeParse({ storeId: 'STO_4ZIHsvtZbwWXMOkALGvETp' }).success).toBe(true);
    expect(putWaffoConfigBodySchema.safeParse({ storeId: '  ' }).success).toBe(false);
    expect(waffoConfigViewSchema.safeParse({ storeId: 'STO_1', updatedAt: null }).success).toBe(true);
    expect(waffoConfigResponseSchema.safeParse({ config: null }).success).toBe(true);
    expect(
      waffoConfigResponseSchema.safeParse({ config: { storeId: 'STO_1', updatedAt: new Date().toISOString() } })
        .success,
    ).toBe(true);
    expect(waffoConfigResponseSchema.safeParse({}).success).toBe(false);
  });

  it('parses Waffo store product discovery payloads', () => {
    const discovery = {
      storeId: 'STO_1',
      fetchedAt: new Date().toISOString(),
      products: [
        { productId: 'PROD_a', name: 'Pro Monthly', plan: 'pro', cycle: 'monthly' },
        { productId: 'PROD_b', name: 'Legacy', plan: null, cycle: null },
      ],
      unresolved: [
        { plan: 'pro', cycle: 'yearly', reason: 'missing' },
        { plan: 'max', cycle: 'monthly', reason: 'ambiguous' },
      ],
    };
    expect(waffoProductDiscoverySchema.safeParse(discovery).success).toBe(true);
    expect(waffoProductDiscoverySchema.safeParse({ ...discovery, products: [{ productId: 'PROD_a' }] }).success).toBe(
      false,
    );
  });

  it('parses a hosted checkout result and rejects malformed ones', () => {
    expect(billingCheckoutResultSchema.safeParse({ checkoutUrl: 'https://checkout.example.com/s/1' }).success).toBe(
      true,
    );
    expect(billingCheckoutResultSchema.safeParse({}).success).toBe(false);
    expect(billingCheckoutResultSchema.safeParse({ checkoutUrl: 'not-a-url' }).success).toBe(false);
  });
});
