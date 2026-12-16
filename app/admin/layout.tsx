import { eq } from 'drizzle-orm';
import type { ReactNode } from 'react';

import { isAdminRole } from '@/shared/auth';

import { user as userTable } from '@/server/db';
import { env } from '@/server/infra/config/env';
import { db } from '@/server/infra/db';
import { getRequestIdentity } from '@/server/infra/http/next-session';

import { AdminShell } from '@/features/admin/admin-shell';

/**
 * Server-side gate: only a current database admin receives the admin pages'
 * RSC payload. Everyone else still gets the shell (login prompt / no-access
 * message) but no child content, so future server-rendered admin data cannot
 * leak through a client-only check.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const identity = await getRequestIdentity();
  let isAdmin = false;
  if (identity.user) {
    const [row] = await db
      .select({ role: userTable.role })
      .from(userTable)
      .where(eq(userTable.id, identity.user.id))
      .limit(1);
    isAdmin = Boolean(row && isAdminRole(row.role));
  }

  return <AdminShell billingEnabled={env.BILLING_ENABLED}>{isAdmin ? children : null}</AdminShell>;
}
