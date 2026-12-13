import { commonEnv } from '@/server/infra/config/env-common';
import { NotFoundError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

/**
 * Hide billing surfaces entirely on self-hosted deployments. The generic 404
 * carries no hint that billing routes exist; admins also get the same 404.
 */
export function assertBillingEnabled(): void {
  if (!commonEnv.BILLING_ENABLED) {
    throw new NotFoundError(ERROR_CODES.NOT_FOUND.GENERIC);
  }
}
