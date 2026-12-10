import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';

import { t } from '@/i18n';

import { env } from '@/server/infra/config/env';

import { AccountPage } from '@/features/account';
import { getClientLocale, LOCALE_COOKIE_NAME } from '@/lib/client-locale';

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const locale = getClientLocale({
    cookieValue: cookieStore.get(LOCALE_COOKIE_NAME)?.value,
    acceptLanguage: headerStore.get('accept-language'),
  });

  return {
    title: t(locale, 'account.metaTitle'),
  };
}

export default function AccountRoutePage() {
  return <AccountPage billingEnabled={env.BILLING_ENABLED} />;
}
