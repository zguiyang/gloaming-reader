import { describe, expect, it } from 'vitest';

import {
  BILLING_PLAN_IDS,
  DEFAULT_PLAN_QUOTAS,
  PLAN_DISPLAY_PRICES,
  billingCheckoutResultSchema,
  billingSubscriptionStateSchema,
  grantSubscriptionBodySchema,
  planQuotasSchema,
  putPlanConfigsBodySchema,
  subscriptionViewSchema,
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
    expect(billingSubscriptionStateSchema.safeParse({ ...state, plan: 'free', provider: null }).success).toBe(true);
  });

  it('parses both checkout outcomes and rejects incomplete ones', () => {
    expect(
      billingCheckoutResultSchema.safeParse({ mode: 'redirect', checkoutUrl: 'https://checkout.example.com/s/1' })
        .success,
    ).toBe(true);
    expect(
      billingCheckoutResultSchema.safeParse({
        mode: 'activated',
        subscription: {
          plan: 'pro',
          status: 'active',
          provider: 'stub',
          cycle: 'monthly',
          periodEnd: new Date().toISOString(),
          cancelAtPeriodEnd: false,
        },
      }).success,
    ).toBe(true);
    expect(billingCheckoutResultSchema.safeParse({ mode: 'redirect' }).success).toBe(false);
    expect(billingCheckoutResultSchema.safeParse({ mode: 'activated', subscription: null }).success).toBe(false);
  });
});
