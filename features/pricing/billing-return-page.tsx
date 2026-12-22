'use client';

import { Loader2Icon } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { t, type Locale } from '@/i18n';

import { AUTH_ROUTES } from '@/constants';
import { Button, buttonVariants } from '@/components/ui/button';
import { useBillingSubscriptionQuery } from '@/features/pricing/pricing-api';
import { authClient } from '@/lib/auth';
import { useLocale } from '@/lib/locale-context';

const POLL_INTERVAL_MS = 2_000;
const POLL_LIMIT_MS = 30_000;

function formatDate(value: string | Date, locale: Locale): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return String(value);
  }
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function BillingReturnPage() {
  const { locale } = useLocale();
  const searchParams = useSearchParams();
  const isChange = searchParams.get('change') === '1';
  const [timedOut, setTimedOut] = useState(false);
  const { data: sessionData } = authClient.useSession();
  const userId = sessionData?.user?.id;
  const subscriptionQuery = useBillingSubscriptionQuery(Boolean(userId), userId);
  const { refetch } = subscriptionQuery;

  const plan = subscriptionQuery.data?.plan ?? 'free';
  const isActive = plan !== 'free';
  const isProcessing = !isChange && !isActive && !timedOut && !subscriptionQuery.isError;
  const periodEnd = subscriptionQuery.data?.periodEnd ? formatDate(subscriptionQuery.data.periodEnd, locale) : null;

  useEffect(() => {
    if (isChange || isActive || timedOut || subscriptionQuery.isError) {
      return;
    }
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - startedAt >= POLL_LIMIT_MS) {
        setTimedOut(true);
        return;
      }
      void refetch();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isActive, isChange, refetch, subscriptionQuery.isError, timedOut]);

  const titleKey = isChange
    ? 'pricing.return.titleChange'
    : isActive
      ? 'pricing.return.titleSuccess'
      : timedOut
        ? 'pricing.return.titlePending'
        : 'pricing.return.titleProcessing';

  const bodyKey = subscriptionQuery.isError
    ? 'pricing.return.loadFailed'
    : isChange
      ? 'pricing.return.bodyChange'
      : isActive
        ? 'pricing.return.bodySuccess'
        : timedOut
          ? 'pricing.return.bodyPending'
          : 'pricing.return.bodyProcessing';

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-start gap-6 pt-10">
      <div className="flex items-center gap-3">
        {isProcessing ? (
          <Loader2Icon className="size-5 animate-spin text-muted-foreground" strokeWidth={1.5} aria-hidden />
        ) : null}
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">{t(locale, titleKey)}</h1>
      </div>

      <p className="text-sm leading-6 text-muted-foreground">{t(locale, bodyKey)}</p>

      {isActive ? (
        <div className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4">
          <p className="text-sm font-medium text-foreground">{t(locale, `pricing.plans.${plan}.name`)}</p>
          {periodEnd ? (
            <p className="text-sm text-muted-foreground">{t(locale, 'pricing.periodEndLabel', { date: periodEnd })}</p>
          ) : null}
        </div>
      ) : null}

      {subscriptionQuery.isError ? (
        <Button type="button" variant="outline" className="h-10 rounded-[8px] px-4" onClick={() => void refetch()}>
          {t(locale, 'content.common.retry')}
        </Button>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Link href="/pricing" className={buttonVariants({ variant: 'outline' })}>
          {t(locale, 'pricing.return.viewPlan')}
        </Link>
        <Link href={AUTH_ROUTES.library} className={buttonVariants({ variant: 'ghost' })}>
          {t(locale, 'pricing.return.goToLibrary')}
        </Link>
      </div>
    </div>
  );
}
