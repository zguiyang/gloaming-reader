'use client';

import { useState } from 'react';

import { t } from '@/i18n';
import { BILLING_PLAN_IDS, PLAN_DISPLAY_PRICES, type BillingPlanId, type PlanQuotas } from '@/shared/billing';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LandingPrimaryCta } from '@/features/landing/landing-auth';
import { LandingFooter } from '@/features/landing/landing-close';
import { useLocale } from '@/lib/locale-context';
import { cn } from '@/lib/utils';

type BillingCycle = 'monthly' | 'yearly';

const CYCLES: BillingCycle[] = ['monthly', 'yearly'];

export function PricingPage({ quotas }: { quotas: Record<BillingPlanId, PlanQuotas> }) {
  const { locale } = useLocale();
  const [cycle, setCycle] = useState<BillingCycle>('monthly');

  const proPrice = PLAN_DISPLAY_PRICES.pro;
  const maxPrice = PLAN_DISPLAY_PRICES.max;

  return (
    <>
      <main className="flex-1 pb-24">
        <section className="mx-auto max-w-[1100px] px-6 pt-16 md:pt-24">
          <header className="mx-auto max-w-2xl text-center">
            <h1 className="font-heading text-4xl font-bold tracking-tight text-foreground md:text-5xl">
              {t(locale, 'pricing.title')}
            </h1>
            <p className="mt-5 text-base leading-relaxed text-muted-foreground">{t(locale, 'pricing.lead')}</p>
          </header>

          <div className="mt-10 flex flex-col items-center gap-3">
            <div className="inline-flex rounded-full border border-border bg-card p-1">
              {CYCLES.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={cycle === option}
                  className={cn(
                    'rounded-full px-5 py-2 text-sm font-medium transition-colors',
                    cycle === option
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                  onClick={() => setCycle(option)}
                >
                  {t(locale, `pricing.billing.${option}`)}
                  {option === 'yearly' ? (
                    <span
                      className={cn(
                        'ml-2 text-xs',
                        cycle === option ? 'text-primary-foreground/80' : 'text-muted-foreground',
                      )}
                    >
                      {t(locale, 'pricing.billing.yearlyBadge')}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
            <p className="max-w-xl text-center font-sans text-xs leading-relaxed text-muted-foreground">
              {t(locale, 'pricing.launchNote', {
                proMonthly: proPrice.regularMonthlyUsd,
                proYearly: proPrice.regularYearlyUsd,
                maxMonthly: maxPrice.regularMonthlyUsd,
                maxYearly: maxPrice.regularYearlyUsd,
              })}
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {BILLING_PLAN_IDS.map((plan) => {
              const isFree = plan === 'free';
              const isFeatured = plan === 'pro';
              const price = isFree
                ? 0
                : cycle === 'yearly'
                  ? PLAN_DISPLAY_PRICES[plan].yearlyUsd
                  : PLAN_DISPLAY_PRICES[plan].monthlyUsd;
              const suffix = cycle === 'yearly' ? t(locale, 'pricing.perYear') : t(locale, 'pricing.perMonth');
              const planQuotas = quotas[plan];

              return (
                <article
                  key={plan}
                  className={cn(
                    'flex flex-col rounded-2xl border border-border bg-card p-8',
                    isFeatured && 'border-primary/40 shadow-card ring-1 ring-primary/30',
                  )}
                >
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-heading text-xl font-semibold text-foreground">
                      {t(locale, `pricing.plans.${plan}.name`)}
                    </h2>
                    {isFeatured ? <Badge>{t(locale, 'pricing.mostPopular')}</Badge> : null}
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {t(locale, `pricing.plans.${plan}.description`)}
                  </p>

                  <div className="mt-6 flex items-baseline gap-1.5">
                    <span className="font-heading text-4xl font-bold tracking-tight text-foreground">${price}</span>
                    <span className="text-sm text-muted-foreground">{suffix}</span>
                  </div>

                  <ul className="mt-6 flex flex-1 flex-col gap-2.5 text-sm text-muted-foreground">
                    <li>
                      ·{' '}
                      {t(locale, 'pricing.limits.aiMessagesPerDay', {
                        limit: planQuotas.aiMessagesPerDay.toLocaleString(locale),
                      })}
                    </li>
                    <li>
                      ·{' '}
                      {t(locale, 'pricing.limits.ttsCharactersPerDay', {
                        limit: planQuotas.ttsCharactersPerDay.toLocaleString(locale),
                      })}
                    </li>
                    <li>
                      ·{' '}
                      {t(locale, 'pricing.limits.ttsCharactersPerMonth', {
                        limit: planQuotas.ttsCharactersPerMonth.toLocaleString(locale),
                      })}
                    </li>
                    <li>
                      ·{' '}
                      {t(locale, 'pricing.limits.maxBooks', {
                        limit: planQuotas.maxBooks.toLocaleString(locale),
                      })}
                    </li>
                  </ul>

                  <div className="mt-8">
                    {isFree ? (
                      <LandingPrimaryCta className="w-full justify-center" />
                    ) : (
                      <Button type="button" disabled className="h-12 w-full rounded-xl">
                        {t(locale, `pricing.plans.${plan}.cta`)}
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <div className="mx-auto mt-12 flex max-w-3xl flex-col gap-2 text-center font-sans text-xs leading-relaxed text-muted-foreground">
            <p>{t(locale, 'pricing.notes.fairUse')}</p>
            <p>{t(locale, 'pricing.limits.byok')}</p>
            <p>{t(locale, 'pricing.notes.selfHost')}</p>
            <p>{t(locale, 'pricing.notes.refund')}</p>
          </div>
        </section>
      </main>
      <LandingFooter billingEnabled />
    </>
  );
}
