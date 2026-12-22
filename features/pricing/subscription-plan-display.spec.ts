import { describe, expect, it } from 'vitest';

import { resolveSubscriptionPlanForBadge } from './subscription-plan-display';

describe('resolveSubscriptionPlanForBadge', () => {
  it('hides unlimited for non-admin sessions', () => {
    expect(resolveSubscriptionPlanForBadge('unlimited', false)).toBeNull();
  });

  it('shows unlimited for admin sessions', () => {
    expect(resolveSubscriptionPlanForBadge('unlimited', true)).toBe('unlimited');
  });

  it('passes through sellable plans', () => {
    expect(resolveSubscriptionPlanForBadge('free', false)).toBe('free');
    expect(resolveSubscriptionPlanForBadge('pro', false)).toBe('pro');
  });
});
