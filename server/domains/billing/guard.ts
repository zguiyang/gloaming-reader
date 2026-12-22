import { getEntitlements } from '@/server/domains/billing/entitlements';
import { assertPlanAllowsSelfServeBilling } from '@/server/domains/billing/self-serve-policy';
import { commonEnv } from '@/server/infra/config/env-common';
import { NotFoundError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

export { assertPlanAllowsSelfServeBilling } from '@/server/domains/billing/self-serve-policy';

/**
 * Hide billing surfaces entirely on self-hosted deployments. The generic 404
 * carries no hint that billing routes exist; admins also get the same 404.
 */
export function assertBillingEnabled(): void {
  if (!commonEnv.BILLING_ENABLED) {
    throw new NotFoundError(ERROR_CODES.NOT_FOUND.GENERIC);
  }
}

export async function assertSelfServeBillingAllowed(userId: string): Promise<void> {
  const { plan } = await getEntitlements(userId);
  assertPlanAllowsSelfServeBilling(plan);
}
