import { describe, expect, it } from 'vitest';

import { ticksToMs } from '@/server/infra/tts/azure-ticks';

describe('ticksToMs', () => {
  it('converts Azure 100-nanosecond ticks to whole milliseconds', () => {
    expect(ticksToMs(0)).toBe(0);
    expect(ticksToMs(10_000)).toBe(1);
    expect(ticksToMs(12_345_000)).toBe(1235);
  });
});
