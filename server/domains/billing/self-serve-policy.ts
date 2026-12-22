import type { EntitlementPlanId } from '@/shared/billing';

import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

/** Unlimited-tier accounts (e.g. administrators) never use self-serve checkout. */
export function assertPlanAllowsSelfServeBilling(plan: EntitlementPlanId): void {
  if (plan === 'unlimited') {
    throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODES.BILLING.SUBSCRIPTION_NOT_ALLOWED);
  }
}
