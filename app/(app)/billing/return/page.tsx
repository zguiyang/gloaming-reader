import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { t } from '@/i18n';

import { env } from '@/server/infra/config/env';

import { BillingReturnPage } from '@/features/pricing/billing-return-page';
import { getClientLocale, LOCALE_COOKIE_NAME } from '@/lib/client-locale';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  if (!env.BILLING_ENABLED) {
    return {};
  }
  const cookieStore = await cookies();
  const headerStore = await headers();
  const locale = getClientLocale({
    cookieValue: cookieStore.get(LOCALE_COOKIE_NAME)?.value,
    acceptLanguage: headerStore.get('accept-language'),
  });
  return {
    title: t(locale, 'pricing.return.metaTitle'),
  };
}

export default function BillingReturnRoute() {
  if (!env.BILLING_ENABLED) {
    notFound();
  }
  return (
    <Suspense fallback={null}>
      <BillingReturnPage />
    </Suspense>
  );
}
