import type { ReactNode } from 'react';

import { env } from '@/server/infra/config/env';

import { AdminShell } from '@/features/admin/admin-shell';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminShell billingEnabled={env.BILLING_ENABLED}>{children}</AdminShell>;
}
