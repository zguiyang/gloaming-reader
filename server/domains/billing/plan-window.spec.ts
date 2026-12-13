import { describe, expect, it } from 'vitest';

import { resolvePlanFromSubscription } from './plan-window.ts';

const now = new Date('2026-12-10T12:00:00.000Z');
const future = new Date('2027-01-10T00:00:00.000Z');
const past = new Date('2026-11-01T00:00:00.000Z');

describe('resolvePlanFromSubscription', () => {
  it('falls back to Free without a subscription row', () => {
    expect(resolvePlanFromSubscription(null, now)).toEqual({ plan: 'free', periodEnd: null });
  });

  it('treats an active paid plan without period end as open-ended', () => {
    expect(resolvePlanFromSubscription({ plan: 'pro', status: 'active', currentPeriodEnd: null }, now)).toEqual({
      plan: 'pro',
      periodEnd: null,
    });
  });

  it('keeps an active paid plan while the period is open', () => {
    expect(resolvePlanFromSubscription({ plan: 'max', status: 'active', currentPeriodEnd: future }, now)).toEqual({
      plan: 'max',
      periodEnd: future,
    });
  });

  it('falls back to Free once an active period has ended', () => {
    expect(resolvePlanFromSubscription({ plan: 'pro', status: 'active', currentPeriodEnd: past }, now)).toEqual({
      plan: 'free',
      periodEnd: null,
    });
  });

  it('keeps a trialing paid plan while the trial is open', () => {
    expect(resolvePlanFromSubscription({ plan: 'pro', status: 'trialing', currentPeriodEnd: future }, now)).toEqual({
      plan: 'pro',
      periodEnd: future,
    });
  });

  it('keeps past_due paid perks only until the period end', () => {
    expect(resolvePlanFromSubscription({ plan: 'pro', status: 'past_due', currentPeriodEnd: future }, now)).toEqual({
      plan: 'pro',
      periodEnd: future,
    });
    expect(resolvePlanFromSubscription({ plan: 'pro', status: 'past_due', currentPeriodEnd: past }, now)).toEqual({
      plan: 'free',
      periodEnd: null,
    });
    expect(resolvePlanFromSubscription({ plan: 'pro', status: 'past_due', currentPeriodEnd: null }, now)).toEqual({
      plan: 'free',
      periodEnd: null,
    });
  });

  it('keeps canceled paid perks only until the period end', () => {
    expect(resolvePlanFromSubscription({ plan: 'max', status: 'canceled', currentPeriodEnd: future }, now)).toEqual({
      plan: 'max',
      periodEnd: future,
    });
    expect(resolvePlanFromSubscription({ plan: 'max', status: 'canceled', currentPeriodEnd: past }, now)).toEqual({
      plan: 'free',
      periodEnd: null,
    });
  });

  it('treats expired subscriptions as Free even inside an open period', () => {
    expect(resolvePlanFromSubscription({ plan: 'pro', status: 'expired', currentPeriodEnd: future }, now)).toEqual({
      plan: 'free',
      periodEnd: null,
    });
  });

  it('never grants paid perks from a free plan row', () => {
    expect(resolvePlanFromSubscription({ plan: 'free', status: 'active', currentPeriodEnd: future }, now)).toEqual({
      plan: 'free',
      periodEnd: null,
    });
  });
});
