import { commonEnv } from '@/server/infra/config/env-common';
import {
  consumeQuotaPoints,
  QuotaWindowRejection,
  refundQuotaPoints,
  type QuotaConsumption,
  type QuotaWindowName,
} from '@/server/infra/quota';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';
import { getEntitlements } from './entitlements.ts';

type ResetUnit = 'minutes' | 'days';

const UNIT_MS: Record<ResetUnit, number> = {
  minutes: 60_000,
  days: 86_400_000,
};

function quotaExceeded(code: string, limit: number, msBeforeNext: number, unit: ResetUnit): AppError {
  const reset = Math.max(1, Math.ceil(msBeforeNext / UNIT_MS[unit]));
  return new AppError(
    HTTP_STATUS.FORBIDDEN,
    code,
    unit === 'minutes' ? { limit, resetInMinutes: reset } : { limit, resetInDays: reset },
  );
}

async function consumeWithinLimit(
  window: QuotaWindowName,
  userId: string,
  amount: number,
  limit: number,
  code: string,
  unit: ResetUnit,
): Promise<QuotaConsumption> {
  let consumption: QuotaConsumption;
  try {
    consumption = await consumeQuotaPoints(window, userId, amount);
  } catch (error) {
    if (error instanceof QuotaWindowRejection) {
      throw quotaExceeded(code, limit, error.msBeforeNext, unit);
    }
    throw error;
  }
  if (consumption.consumedPoints > limit) {
    await refundQuotaPoints(window, userId, amount);
    throw quotaExceeded(code, limit, consumption.msBeforeNext, unit);
  }
  return consumption;
}

/** One contextual AI request (assist / translate / tag translation) under the daily cap. */
export async function enforceAiDailyQuota(userId: string): Promise<void> {
  if (!commonEnv.BILLING_ENABLED) {
    return;
  }
  const entitlements = await getEntitlements(userId);
  if (entitlements.plan === 'unlimited') {
    return;
  }
  const { quotas } = entitlements;
  await consumeWithinLimit(
    'aiDaily',
    userId,
    1,
    quotas.aiMessagesPerDay,
    ERROR_CODES.QUOTA.AI_DAILY_EXCEEDED,
    'minutes',
  );
}

/**
 * Newly synthesized TTS characters against the daily and monthly pools. The
 * daily bucket is rolled back when the monthly pool rejects the charge.
 * Cached playback never reaches this gate.
 */
export async function enforceTtsQuota(userId: string, characters: number): Promise<void> {
  if (!commonEnv.BILLING_ENABLED || characters <= 0) {
    return;
  }
  const entitlements = await getEntitlements(userId);
  if (entitlements.plan === 'unlimited') {
    return;
  }
  const { quotas } = entitlements;
  await consumeWithinLimit(
    'ttsDaily',
    userId,
    characters,
    quotas.ttsCharactersPerDay,
    ERROR_CODES.QUOTA.TTS_DAILY_EXCEEDED,
    'minutes',
  );
  try {
    await consumeWithinLimit(
      'ttsMonthly',
      userId,
      characters,
      quotas.ttsCharactersPerMonth,
      ERROR_CODES.QUOTA.TTS_MONTHLY_EXCEEDED,
      'days',
    );
  } catch (error) {
    await refundQuotaPoints('ttsDaily', userId, characters);
    throw error;
  }
}

/** Refund both TTS pools after a failed synthesis in the same request. */
export async function refundTtsQuota(userId: string, characters: number): Promise<void> {
  if (!commonEnv.BILLING_ENABLED || characters <= 0) {
    return;
  }
  await refundQuotaPoints('ttsDaily', userId, characters);
  await refundQuotaPoints('ttsMonthly', userId, characters);
}
