import { describe, expect, it } from 'vitest';

import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

import { assertPlanAllowsSelfServeBilling } from './self-serve-policy.ts';

describe('assertPlanAllowsSelfServeBilling', () => {
  it('allows sellable plans', () => {
    expect(() => assertPlanAllowsSelfServeBilling('free')).not.toThrow();
    expect(() => assertPlanAllowsSelfServeBilling('pro')).not.toThrow();
    expect(() => assertPlanAllowsSelfServeBilling('max')).not.toThrow();
  });

  it('rejects the internal unlimited tier', () => {
    try {
      assertPlanAllowsSelfServeBilling('unlimited');
      expect.fail('expected throw');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.statusCode).toBe(HTTP_STATUS.CONFLICT);
      expect(appError.code).toBe(ERROR_CODES.BILLING.SUBSCRIPTION_NOT_ALLOWED);
    }
  });
});
