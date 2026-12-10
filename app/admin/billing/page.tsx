import { notFound } from 'next/navigation';

import { env } from '@/server/infra/config/env';

import { BillingConfigPage } from '@/features/admin/billing/billing-config-page';

export default function AdminBillingPage() {
  if (!env.BILLING_ENABLED) {
    notFound();
  }
  return <BillingConfigPage />;
}
