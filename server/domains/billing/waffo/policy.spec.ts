import { describe, expect, it } from 'vitest';

import { decidePlanChangeTiming } from './policy.ts';

const now = new Date('2026-12-10T12:00:00.000Z');
const inDays = (days: number): Date => new Date(now.getTime() + days * 86_400_000);
const inHours = (hours: number): Date => new Date(now.getTime() + hours * 3_600_000);

describe('decidePlanChangeTiming', () => {
  it('applies an upgrade immediately when more than 24 hours remain', () => {
    expect(
      decidePlanChangeTiming({
        currentPlan: 'pro',
        currentCycle: 'monthly',
        targetPlan: 'max',
        targetCycle: 'monthly',
        periodEnd: inDays(10),
        now,
      }),
    ).toEqual({ timing: 'immediate' });
  });

  it('schedules a downgrade for the next period', () => {
    expect(
      decidePlanChangeTiming({
        currentPlan: 'max',
        currentCycle: 'monthly',
        targetPlan: 'pro',
        targetCycle: 'monthly',
        periodEnd: inDays(10),
        now,
      }),
    ).toEqual({ timing: 'next_period' });
  });

  it('schedules a same-price switch for the next period', () => {
    expect(
      decidePlanChangeTiming({
        currentPlan: 'pro',
        currentCycle: 'monthly',
        targetPlan: 'pro',
        targetCycle: 'monthly',
        periodEnd: inDays(10),
        now,
      }),
    ).toEqual({ timing: 'next_period' });
  });

  it('falls back to next period for an upgrade inside the last 24 hours', () => {
    expect(
      decidePlanChangeTiming({
        currentPlan: 'pro',
        currentCycle: 'monthly',
        targetPlan: 'max',
        targetCycle: 'monthly',
        periodEnd: inHours(12),
        now,
      }),
    ).toEqual({ timing: 'next_period' });
  });

  it('rejects any change inside the last hour', () => {
    expect(
      decidePlanChangeTiming({
        currentPlan: 'pro',
        currentCycle: 'monthly',
        targetPlan: 'max',
        targetCycle: 'monthly',
        periodEnd: inHours(0.5),
        now,
      }),
    ).toEqual({ error: 'period_ending' });
    expect(
      decidePlanChangeTiming({
        currentPlan: 'max',
        currentCycle: 'monthly',
        targetPlan: 'pro',
        targetCycle: 'monthly',
        periodEnd: inHours(0.5),
        now,
      }),
    ).toEqual({ error: 'period_ending' });
  });

  it('rejects a change once the period has ended', () => {
    expect(
      decidePlanChangeTiming({
        currentPlan: 'pro',
        currentCycle: 'monthly',
        targetPlan: 'max',
        targetCycle: 'monthly',
        periodEnd: inHours(-1),
        now,
      }),
    ).toEqual({ error: 'period_ending' });
  });

  it('uses price direction when no period end is known', () => {
    expect(
      decidePlanChangeTiming({
        currentPlan: 'pro',
        currentCycle: 'monthly',
        targetPlan: 'max',
        targetCycle: 'monthly',
        periodEnd: null,
        now,
      }),
    ).toEqual({ timing: 'immediate' });
    expect(
      decidePlanChangeTiming({
        currentPlan: 'max',
        currentCycle: 'monthly',
        targetPlan: 'pro',
        targetCycle: 'monthly',
        periodEnd: null,
        now,
      }),
    ).toEqual({ timing: 'next_period' });
  });
});
