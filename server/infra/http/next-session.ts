import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';

import { isAdminRole } from '@/shared/auth';

import { user as userTable } from '@/server/db';
import { auth, type AuthSession, type AuthSessionUser } from '@/server/infra/auth/auth';
import { db } from '@/server/infra/db';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

export type RequestIdentity = {
  user: AuthSessionUser | null;
  session: AuthSession | null;
};

/** Resolve Better Auth session from the incoming Next request headers. */
export async function getRequestIdentity(request?: Request): Promise<RequestIdentity> {
  const headerBag = request?.headers ?? (await headers());
  const result = await auth.api.getSession({ headers: headerBag });
  return {
    user: result?.user ?? null,
    session: result?.session ?? null,
  };
}

export function assertAuthenticated(identity: RequestIdentity): asserts identity is {
  user: AuthSessionUser;
  session: AuthSession;
} {
  if (!identity.user || !identity.session) {
    // AppError carries the stable i18n key; a bare `Error('UNAUTHORIZED')` would
    // surface the raw string to the client because `t()` falls back to the key.
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, ERROR_CODES.UNAUTHORIZED);
  }
}

/** Resolve the session and require a signed-in user in one step. */
export async function requireIdentity(request?: Request): Promise<{
  user: AuthSessionUser;
  session: AuthSession;
}> {
  const identity = await getRequestIdentity(request);
  assertAuthenticated(identity);
  return identity;
}

/**
 * Admin gate: resolve the session and require the current database role.
 *
 * The role is read fresh from the database because Better Auth mirrors the
 * user row into Redis for the session lifetime; trusting the cached snapshot
 * would keep a demoted or banned admin authorized for up to 7 days.
 */
export async function requireAdmin(request?: Request): Promise<{
  user: AuthSessionUser;
  session: AuthSession;
}> {
  const identity = await getRequestIdentity(request);
  assertAuthenticated(identity);
  const [row] = await db
    .select({ role: userTable.role })
    .from(userTable)
    .where(eq(userTable.id, identity.user.id))
    .limit(1);
  if (!row || !isAdminRole(row.role)) {
    throw new AppError(HTTP_STATUS.FORBIDDEN, ERROR_CODES.FORBIDDEN);
  }
  return identity;
}
