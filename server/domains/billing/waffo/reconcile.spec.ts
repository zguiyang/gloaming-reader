import { describe, expect, it, vi } from 'vitest';

// Pure mapping helpers only — mock the runtime modules so this stays a unit
// test without loading database/env configuration.
vi.mock('@/server/db', () => ({ subscription: {}, user: {} }));
vi.mock('@/server/infra/db', () => ({ db: {} }));
vi.mock('@/server/infra/cache', () => ({ getRedis: () => ({}) }));
vi.mock('@/server/infra/config/env', () => ({ env: {} }));
vi.mock('@/server/infra/config/env-common', () => ({ commonEnv: { BILLING_ENABLED: false } }));
vi.mock('@/server/infra/logging/logger', () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));
vi.mock('@/server/domains/billing/entitlements', () => ({ invalidateEntitlements: vi.fn() }));
vi.mock('./client.ts', () => ({
  currentWaffoMode: () => 'test',
  getWaffoClient: () => ({}),
  requireWaffoStoreId: async () => 'STO_test',
}));

import { mapProviderOrderStatus, selectCurrentProviderOrder, type ProviderSubscriptionOrder } from './reconcile.ts';

function order(overrides: Partial<ProviderSubscriptionOrder>): ProviderSubscriptionOrder {
  return {
    id: 'ORD_1',
    buyerEmail: 'reader@example.com',
    status: 'active',
    testMode: false,
    merchantProvidedBuyerIdentity: 'user-1',
    metadata: { plan: 'pro', cycle: 'monthly' },
    billingPeriod: 'monthly',
    currentPeriodStart: '2026-12-01',
    currentPeriodEnd: '2027-01-01',
    supersededByOrderId: null,
    createdAt: '2026-12-01T00:00:00Z',
    subscriptionProduct: { name: 'Gloaming Pro Monthly' },
    ...overrides,
  };
}

describe('mapProviderOrderStatus', () => {
  it('maps open and terminal provider statuses', () => {
    expect(mapProviderOrderStatus('active')).toEqual({ status: 'active', cancelAtPeriodEnd: false });
    expect(mapProviderOrderStatus('trialing')).toEqual({ status: 'trialing', cancelAtPeriodEnd: false });
    expect(mapProviderOrderStatus('canceling')).toEqual({ status: 'canceled', cancelAtPeriodEnd: true });
    expect(mapProviderOrderStatus('past_due')).toEqual({ status: 'past_due', cancelAtPeriodEnd: false });
    for (const status of ['canceled', 'closed', 'expired']) {
      expect(mapProviderOrderStatus(status)).toEqual({ status: 'expired', cancelAtPeriodEnd: false });
    }
  });

  it('does not grant on pending or unknown statuses', () => {
    expect(mapProviderOrderStatus('pending')).toBeNull();
    expect(mapProviderOrderStatus('something-new')).toBeNull();
  });
});

describe('selectCurrentProviderOrder', () => {
  it('prefers the newest open order', () => {
    const older = order({ id: 'ORD_old', createdAt: '2026-11-01T00:00:00Z' });
    const newer = order({ id: 'ORD_new', createdAt: '2026-12-01T00:00:00Z' });
    expect(selectCurrentProviderOrder([older, newer])?.id).toBe('ORD_new');
  });

  it('ignores superseded and terminal orders', () => {
    const superseded = order({ id: 'ORD_superseded', supersededByOrderId: 'ORD_next' });
    const terminal = order({ id: ' Terminal', status: 'canceled' });
    expect(selectCurrentProviderOrder([superseded, terminal])).toBeNull();
  });

  it('returns null for an empty list', () => {
    expect(selectCurrentProviderOrder([])).toBeNull();
  });
});
