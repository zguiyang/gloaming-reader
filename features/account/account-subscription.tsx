'use client';

import { useRouter } from 'next/navigation';

import { t, type Locale } from '@/i18n';

import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useBillingSubscriptionQuery } from '@/features/pricing/pricing-api';
import { authClient } from '@/lib/auth';
import { useLocale } from '@/lib/locale-context';

function formatDate(value: string | Date, locale: Locale): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return String(value);
  }
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function AccountSubscription() {
  const router = useRouter();
  const { locale } = useLocale();
  const { data: sessionData } = authClient.useSession();
  const userId = sessionData?.user?.id;
  const subscriptionQuery = useBillingSubscriptionQuery(Boolean(userId), userId);

  if (subscriptionQuery.isPending) {
    return <Skeleton className="h-11 w-full max-w-xs rounded bg-surface-container-high" />;
  }

  const plan = subscriptionQuery.data?.plan ?? 'free';
  const planName = t(locale, `pricing.plans.${plan}.name`);
  const periodEnd = subscriptionQuery.data?.periodEnd ? formatDate(subscriptionQuery.data.periodEnd, locale) : null;
  const isCanceled = subscriptionQuery.data?.cancelAtPeriodEnd || subscriptionQuery.data?.status === 'canceled';
  const hasBillingPortal = plan !== 'free' && subscriptionQuery.data?.provider === 'waffo';

  let statusLine: string | null = null;
  if (plan !== 'free' && periodEnd) {
    statusLine = isCanceled
      ? t(locale, 'pricing.canceledNote', { date: periodEnd })
      : t(locale, 'pricing.periodEndLabel', { date: periodEnd });
  }

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{planName}</p>
        {statusLine ? <p className="mt-1 text-sm text-muted-foreground">{statusLine}</p> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          className="h-10 rounded-[8px] px-4 text-muted-foreground"
          onClick={() => router.push('/usage')}
        >
          {t(locale, 'account.subscription.viewUsage')}
        </Button>
        {hasBillingPortal ? (
          <a
            href="/api/billing/portal"
            className={buttonVariants({
              variant: 'ghost',
              className: 'h-10 shrink-0 rounded-[8px] px-4 text-muted-foreground',
            })}
          >
            {t(locale, 'account.subscription.billingPortal')}
          </a>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className="h-10 shrink-0 rounded-[8px] px-4"
          onClick={() => router.push('/pricing')}
        >
          {t(locale, plan === 'free' ? 'account.subscription.viewPlans' : 'account.subscription.manage')}
        </Button>
      </div>
    </div>
  );
}
