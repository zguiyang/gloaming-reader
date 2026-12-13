'use client';

import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';

import { t, type Locale } from '@/i18n';
import type { QuotaUsage } from '@/shared/billing';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthDialog } from '@/features/auth';
import { useBillingUsageQuery } from '@/features/usage/usage-api';
import { authClient } from '@/lib/auth';
import { useLocale } from '@/lib/locale-context';
import { cn } from '@/lib/utils';

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function formatReset(usage: QuotaUsage, locale: Locale): string | null {
  if (!usage.resetAt) {
    return null;
  }
  const reset = usage.resetAt instanceof Date ? usage.resetAt : new Date(usage.resetAt);
  if (!Number.isFinite(reset.getTime())) {
    return null;
  }
  const now = new Date();
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(reset);
  const dayDiff = Math.round((startOfDay(reset) - startOfDay(now)) / 86_400_000);
  if (dayDiff <= 0) {
    return t(locale, 'usage.resetToday', { time });
  }
  if (dayDiff === 1) {
    return t(locale, 'usage.resetTomorrow', { time });
  }
  const datetime = new Intl.DateTimeFormat(locale, {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(reset);
  return t(locale, 'usage.resetAt', { datetime });
}

function UsageMeter({
  label,
  usage,
  locale,
  note,
  unlimited = false,
  withDivider = false,
}: {
  label: string;
  usage: QuotaUsage;
  locale: Locale;
  note?: string;
  unlimited?: boolean;
  withDivider?: boolean;
}) {
  if (unlimited) {
    return (
      <div className={cn('px-6 py-5', withDivider && 'border-t border-border/50')}>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-medium text-foreground">{label}</span>
          <span className="shrink-0 text-sm font-medium text-muted-foreground">{t(locale, 'usage.unlimited')}</span>
        </div>
      </div>
    );
  }

  const percent = usage.limit > 0 ? Math.min(100, Math.round((usage.used / usage.limit) * 100)) : 0;
  const atLimit = usage.limit > 0 && usage.used >= usage.limit;
  const helper = formatReset(usage, locale) ?? note ?? t(locale, 'usage.resetOnFirstUse');

  return (
    <div className={cn('px-6 py-5', withDivider && 'border-t border-border/50')}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-foreground">{label}</span>
        <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
          <span className={cn('font-medium', atLimit ? 'text-destructive' : 'text-foreground')}>
            {usage.used.toLocaleString(locale)}
          </span>
          {' / '}
          {usage.limit.toLocaleString(locale)}
        </span>
      </div>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-container-highest"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={usage.limit}
        aria-valuenow={usage.used}
        aria-label={label}
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-500 ease-out-soft',
            atLimit ? 'bg-destructive' : 'bg-primary',
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{helper}</p>
    </div>
  );
}

function UsageSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pt-6">
      <h2 className="mb-3 text-sm font-semibold text-foreground">{title}</h2>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">{children}</div>
    </section>
  );
}

function UsageSkeleton() {
  return (
    <div className="flex flex-col gap-6 pt-6" aria-hidden>
      {[0, 1, 2].map((key) => (
        <div key={key}>
          <Skeleton className="mb-3 h-4 w-14 rounded bg-surface-container-high" />
          <div className="rounded-2xl border border-border bg-card px-6 py-5">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-20 rounded bg-surface-container-high" />
              <Skeleton className="h-4 w-16 rounded bg-surface-container-high" />
            </div>
            <Skeleton className="mt-3 h-1.5 w-full rounded-full bg-surface-container-high" />
            <Skeleton className="mt-2 h-3 w-32 rounded bg-surface-container-high" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function UsagePage() {
  const { locale } = useLocale();
  const { openLogin } = useAuthDialog();
  const session = authClient.useSession();
  const usageQuery = useBillingUsageQuery(Boolean(session.data?.user));

  useEffect(() => {
    if (!session.isPending && session.error?.status === 401) {
      openLogin();
    }
  }, [openLogin, session.error?.status, session.isPending]);

  const data = usageQuery.data ?? null;
  const unlimited = data?.plan === 'unlimited';
  const planName = data ? t(locale, `pricing.plans.${data.plan}.name`) : null;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col">
      <header className="mb-2 flex items-center justify-between gap-3 border-b border-border/40 pb-4">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
          {t(locale, 'usage.title')}
        </h1>
        <div className="flex items-center gap-3">
          {data ? <Badge variant={data.plan === 'free' ? 'secondary' : 'default'}>{planName}</Badge> : null}
          <Link
            href="/pricing"
            className="text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            {t(locale, 'usage.viewPlans')}
          </Link>
        </div>
      </header>

      {usageQuery.isPending ? <UsageSkeleton /> : null}

      {usageQuery.isError ? (
        <div className="py-6">
          <p className="text-sm text-muted-foreground">{t(locale, 'usage.loadFailed')}</p>
          <Button
            type="button"
            variant="outline"
            className="mt-4 h-11 rounded-md sm:w-auto sm:min-w-32"
            onClick={() => void usageQuery.refetch()}
          >
            {t(locale, 'content.common.retry')}
          </Button>
        </div>
      ) : null}

      {data ? (
        <div className="flex flex-col pb-2">
          <UsageSection title={t(locale, 'usage.today')}>
            <UsageMeter
              label={t(locale, 'usage.metrics.aiMessages')}
              usage={data.aiDaily}
              locale={locale}
              unlimited={unlimited}
            />
            <UsageMeter
              label={t(locale, 'usage.metrics.ttsCharacters')}
              usage={data.ttsDaily}
              locale={locale}
              unlimited={unlimited}
              withDivider
            />
          </UsageSection>

          <UsageSection title={t(locale, 'usage.month')}>
            <UsageMeter
              label={t(locale, 'usage.metrics.ttsCharacters')}
              usage={data.ttsMonthly}
              locale={locale}
              unlimited={unlimited}
            />
          </UsageSection>

          <UsageSection title={t(locale, 'usage.shelf')}>
            <UsageMeter
              label={t(locale, 'usage.metrics.books')}
              usage={data.books}
              locale={locale}
              note={t(locale, 'usage.booksNote')}
              unlimited={unlimited}
            />
          </UsageSection>
        </div>
      ) : null}
    </div>
  );
}
