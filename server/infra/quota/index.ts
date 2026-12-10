import { RateLimiterRedis, RateLimiterRes } from 'rate-limiter-flexible';

import { getRedis } from '@/server/infra/cache';
import { createLogger } from '@/server/infra/logging/logger';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

/**
 * Fixed-window consumption buckets for subscription quotas.
 *
 * `maxPoints` is the contract upper bound from `shared/billing` — never the
 * live plan limit — so an admin limit change applies immediately without
 * rebuilding limiters. Decision owners compare `consumedPoints` against the
 * current plan limit and roll back with `refundQuotaPoints` on rejection.
 */
const QUOTA_WINDOWS = {
  aiDaily: { keyPrefix: 'gloaming:quota:aiDaily:v1', durationSeconds: 86_400, maxPoints: 10_000 },
  ttsDaily: { keyPrefix: 'gloaming:quota:ttsDaily:v1', durationSeconds: 86_400, maxPoints: 2_000_000 },
  ttsMonthly: { keyPrefix: 'gloaming:quota:ttsMonthly:v1', durationSeconds: 2_592_000, maxPoints: 20_000_000 },
} as const;

export type QuotaWindowName = keyof typeof QUOTA_WINDOWS;

export type QuotaConsumption = {
  consumedPoints: number;
  msBeforeNext: number;
};

/** The limiter's own rejection (only reachable at the contract upper bound). */
export class QuotaWindowRejection extends Error {
  constructor(
    public readonly consumedPoints: number,
    public readonly msBeforeNext: number,
  ) {
    super('quota window rejected consumption');
    this.name = 'QuotaWindowRejection';
  }
}

const quotaLogger = createLogger('Quota');
const limiters = new Map<QuotaWindowName, RateLimiterRedis>();

function getLimiter(window: QuotaWindowName): RateLimiterRedis {
  const existing = limiters.get(window);
  if (existing) {
    return existing;
  }
  const definition = QUOTA_WINDOWS[window];
  const limiter = new RateLimiterRedis({
    keyPrefix: definition.keyPrefix,
    storeClient: getRedis(),
    points: definition.maxPoints,
    duration: definition.durationSeconds,
    blockDuration: 0,
  });
  limiters.set(window, limiter);
  return limiter;
}

/**
 * Add `amount` to the window. Fails closed when the Redis store is
 * unavailable — a per-process fallback would multiply every quota.
 */
export async function consumeQuotaPoints(
  window: QuotaWindowName,
  key: string,
  amount: number,
): Promise<QuotaConsumption> {
  try {
    const result = await getLimiter(window).consume(key, amount);
    return { consumedPoints: result.consumedPoints, msBeforeNext: result.msBeforeNext };
  } catch (error) {
    if (error instanceof RateLimiterRes) {
      throw new QuotaWindowRejection(error.consumedPoints, error.msBeforeNext);
    }
    quotaLogger.error({ err: error, window }, 'Quota store unavailable');
    throw new AppError(HTTP_STATUS.SERVICE_UNAVAILABLE, ERROR_CODES.RATE_LIMIT.UNAVAILABLE);
  }
}

/** Read the current window without charging it; null when no window is open. */
export async function getQuotaConsumption(window: QuotaWindowName, key: string): Promise<QuotaConsumption | null> {
  try {
    const result = await getLimiter(window).get(key);
    if (!result) {
      return null;
    }
    return { consumedPoints: result.consumedPoints, msBeforeNext: result.msBeforeNext };
  } catch (error) {
    quotaLogger.error({ err: error, window }, 'Quota store unavailable');
    throw new AppError(HTTP_STATUS.SERVICE_UNAVAILABLE, ERROR_CODES.RATE_LIMIT.UNAVAILABLE);
  }
}

/** Best-effort compensation; a failed refund never fails the caller. */
export async function refundQuotaPoints(window: QuotaWindowName, key: string, amount: number): Promise<void> {
  try {
    await getLimiter(window).reward(key, amount);
  } catch (error) {
    quotaLogger.warn({ err: error, window }, 'Quota refund failed');
  }
}
