import { describe, expect, it } from 'vitest';

import { inferBillingCycle } from './cycle.ts';

describe('inferBillingCycle', () => {
  it('detects monthly and yearly periods from their bounds', () => {
    expect(inferBillingCycle(new Date('2026-12-10T00:00:00Z'), new Date('2027-01-09T00:00:00Z'))).toBe('monthly');
    expect(inferBillingCycle(new Date('2026-12-10T00:00:00Z'), new Date('2027-12-10T00:00:00Z'))).toBe('yearly');
  });

  it('returns null for missing or implausible bounds', () => {
    expect(inferBillingCycle(null, new Date('2027-01-09T00:00:00Z'))).toBeNull();
    expect(inferBillingCycle(new Date('2026-12-10T00:00:00Z'), null)).toBeNull();
    expect(inferBillingCycle(new Date('2026-12-10T00:00:00Z'), new Date('2026-12-15T00:00:00Z'))).toBeNull();
  });
});
