import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';

import { t } from '@/i18n';

import { env } from '@/server/infra/config/env';

import { UsagePage } from '@/features/usage';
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
    title: t(locale, 'usage.metaTitle'),
  };
}

export default function UsageRoutePage() {
  if (!env.BILLING_ENABLED) {
    notFound();
  }
  return <UsagePage />;
}
