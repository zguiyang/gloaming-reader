import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';

import { t } from '@/i18n';

import { env } from '@/server/infra/config/env';
import { getPlanQuotas } from '@/server/domains/billing/plan-config';

import { SiteNav } from '@/components/navigation';
import { PricingPage } from '@/features/pricing/pricing-page';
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
    title: t(locale, 'pricing.title'),
    description: t(locale, 'pricing.lead'),
  };
}

export default async function PricingRoute() {
  if (!env.BILLING_ENABLED) {
    notFound();
  }
  const quotas = await getPlanQuotas();

  return (
    <div className="relative z-10 flex min-h-full flex-1 flex-col">
      <SiteNav billingEnabled={env.BILLING_ENABLED} />
      <PricingPage quotas={quotas} billingProvider={env.BILLING_PROVIDER} />
    </div>
  );
}
