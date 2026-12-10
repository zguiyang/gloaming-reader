import type { ReactNode } from 'react';

import { env } from '@/server/infra/config/env';

import { AppShell } from '@/features/app-shell/app-shell';

export default function AppGroupLayout({ children }: { children: ReactNode }) {
  return <AppShell billingEnabled={env.BILLING_ENABLED}>{children}</AppShell>;
}
