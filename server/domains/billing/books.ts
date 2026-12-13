import { count, eq } from 'drizzle-orm';

import { readingWork as readingWorkTable, userLibraryItem as userLibraryItemTable } from '@/server/db';
import { commonEnv } from '@/server/infra/config/env-common';
import { db } from '@/server/infra/db';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';
import { getEntitlements } from './entitlements.ts';

/** Shelf size = personal uploads owned by the user + catalog works saved to their library. */
export async function countUserShelfBooks(userId: string): Promise<number> {
  const [ownedWorks, savedItems] = await Promise.all([
    db.select({ value: count() }).from(readingWorkTable).where(eq(readingWorkTable.ownerUserId, userId)),
    db.select({ value: count() }).from(userLibraryItemTable).where(eq(userLibraryItemTable.userId, userId)),
  ]);
  return (ownedWorks[0]?.value ?? 0) + (savedItems[0]?.value ?? 0);
}

/**
 * Upload-time shelf capacity check. Self-hosted deployments have billing off
 * and skip both the entitlement lookup and the count.
 */
export async function assertBookCapacity(userId: string): Promise<void> {
  if (!commonEnv.BILLING_ENABLED) {
    return;
  }
  const entitlements = await getEntitlements(userId);
  if (entitlements.plan === 'unlimited') {
    return;
  }
  const { quotas } = entitlements;
  const current = await countUserShelfBooks(userId);
  if (current >= quotas.maxBooks) {
    throw new AppError(HTTP_STATUS.FORBIDDEN, ERROR_CODES.QUOTA.BOOKS_EXCEEDED, {
      limit: quotas.maxBooks,
    });
  }
}
