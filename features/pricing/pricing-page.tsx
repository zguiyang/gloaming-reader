'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { t, type Locale } from '@/i18n';
import {
  BILLING_CYCLES,
  BILLING_PLAN_IDS,
  PAID_PLAN_IDS,
  PLAN_DISPLAY_PRICES,
  type BillingCycle,
  type BillingPlanId,
  type PaidPlanId,
  type PlanQuotas,
} from '@/shared/billing';

import { Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger } from '@/components/ui/accordion';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useAuthDialog } from '@/features/auth';
import { LandingPrimaryCta } from '@/features/landing/landing-auth';
import { LandingFooter } from '@/features/landing/landing-close';
import {
  cancelSubscription,
  pricingQueryKey,
  subscribeToPlan,
  useBillingSubscriptionQuery,
} from '@/features/pricing/pricing-api';
import { formatApiError } from '@/lib/api-request';
import { authClient } from '@/lib/auth';
import { useLocale } from '@/lib/locale-context';
import { cn } from '@/lib/utils';

const CYCLES: BillingCycle[] = ['monthly', 'yearly'];

const PLAN_RANK: Record<BillingPlanId, number> = { free: 0, pro: 1, max: 2 };

const FAQ_ITEMS = ['refund', 'cancel', 'quota', 'byok', 'yearly', 'selfHost', 'priceChange'] as const;

type CardAction = 'current' | 'upgrade' | 'downgrade' | 'switch';

type CheckoutProvider = 'stub' | 'waffo';

const PENDING_CHECKOUT_STORAGE_KEY = 'gloaming.pricing.pendingCheckout';
const PENDING_CHECKOUT_TTL_MS = 10 * 60_000;

type PendingCheckout = { plan: PaidPlanId; cycle: BillingCycle; at: number };

function rememberPendingCheckout(plan: PaidPlanId, cycle: BillingCycle): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const pending: PendingCheckout = { plan, cycle, at: Date.now() };
    sessionStorage.setItem(PENDING_CHECKOUT_STORAGE_KEY, JSON.stringify(pending));
  } catch {
    // sessionStorage may throw in private mode.
  }
}

function takePendingCheckout(): PendingCheckout | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
    sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<PendingCheckout>;
    if (
      typeof parsed.at !== 'number' ||
      Date.now() - parsed.at > PENDING_CHECKOUT_TTL_MS ||
      !PAID_PLAN_IDS.includes(parsed.plan as PaidPlanId) ||
      !BILLING_CYCLES.includes(parsed.cycle as BillingCycle)
    ) {
      return null;
    }
    return parsed as PendingCheckout;
  } catch {
    return null;
  }
}

function getCardAction(
  plan: BillingPlanId,
  selectedCycle: BillingCycle,
  currentPlan: BillingPlanId | null,
  currentCycle: BillingCycle | null,
): CardAction {
  if (plan === 'free') {
    return currentPlan === 'free' ? 'current' : 'downgrade';
  }
  if (currentPlan === plan) {
    if (!currentCycle || currentCycle === selectedCycle) {
      return 'current';
    }
    return 'switch';
  }
  const currentRank = currentPlan ? PLAN_RANK[currentPlan] : 0;
  return PLAN_RANK[plan] > currentRank ? 'upgrade' : 'downgrade';
}

function formatPeriodEnd(value: string | Date, locale: Locale): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return String(value);
  }
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function PricingPage({
  quotas,
  billingProvider,
}: {
  quotas: Record<BillingPlanId, PlanQuotas>;
  billingProvider: CheckoutProvider;
}) {
  const { locale } = useLocale();
  const queryClient = useQueryClient();
  const { openLogin } = useAuthDialog();
  const { data: sessionData } = authClient.useSession();
  const user = sessionData?.user ?? null;

  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [checkoutTarget, setCheckoutTarget] = useState<PaidPlanId | null>(null);
  const [isCancelOpen, setIsCancelOpen] = useState(false);

  const isHostedCheckout = billingProvider === 'waffo';
  const subscriptionQuery = useBillingSubscriptionQuery(Boolean(user));

  const billingState = subscriptionQuery.data ?? null;
  const currentPlan: BillingPlanId | null = user
    ? (billingState?.plan ?? (subscriptionQuery.isPending ? null : 'free'))
    : null;
  const currentCycle = billingState?.cycle ?? null;
  const isCanceling = billingState?.cancelAtPeriodEnd || billingState?.status === 'canceled';
  const periodEndLabel = billingState?.periodEnd ? formatPeriodEnd(billingState.periodEnd, locale) : null;

  const subscribeMutation = useMutation({
    mutationFn: subscribeToPlan,
    onSuccess: (result) => {
      if (result.mode === 'activated') {
        queryClient.setQueryData(pricingQueryKey.subscription, result.subscription);
        toast.success(t(locale, 'pricing.checkout.success'));
        setCheckoutTarget(null);
        return;
      }
      window.location.assign(result.checkoutUrl);
    },
    onError: (error) => toast.error(formatApiError(error)),
  });

  useEffect(() => {
    if (!user) {
      return;
    }
    const pending = takePendingCheckout();
    if (!pending) {
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resuming a persisted checkout after sign-in is a one-time sync from sessionStorage.
    setCycle(pending.cycle);
    setCheckoutTarget(pending.plan);
  }, [user]);

  const cancelMutation = useMutation({
    mutationFn: cancelSubscription,
    onSuccess: (state) => {
      queryClient.setQueryData(pricingQueryKey.subscription, state);
      toast.success(t(locale, 'pricing.cancelingDone'));
      setIsCancelOpen(false);
    },
    onError: (error) => toast.error(formatApiError(error)),
  });

  const proPrice = PLAN_DISPLAY_PRICES.pro;
  const maxPrice = PLAN_DISPLAY_PRICES.max;
  const checkoutAction = checkoutTarget ? getCardAction(checkoutTarget, cycle, currentPlan, currentCycle) : 'upgrade';
  const isCheckoutDowngrade = checkoutAction === 'downgrade';
  const isCheckoutSwitch = checkoutAction === 'switch';
  const isPlanChange =
    isHostedCheckout && billingState?.provider === 'waffo' && currentPlan !== null && currentPlan !== 'free';

  function planName(plan: BillingPlanId): string {
    return t(locale, `pricing.plans.${plan}.name`);
  }

  function checkoutPrice(plan: PaidPlanId): number {
    return cycle === 'yearly' ? PLAN_DISPLAY_PRICES[plan].yearlyUsd : PLAN_DISPLAY_PRICES[plan].monthlyUsd;
  }

  function openCheckout(plan: PaidPlanId) {
    if (!user) {
      rememberPendingCheckout(plan, cycle);
      openLogin();
      return;
    }
    subscribeMutation.reset();
    setCheckoutTarget(plan);
  }

  function renderCardCta(plan: BillingPlanId) {
    const isFree = plan === 'free';
    const action = getCardAction(plan, cycle, currentPlan, currentCycle);

    if (isFree && (!user || currentPlan === null)) {
      return <LandingPrimaryCta className="w-full justify-center" />;
    }
    if (action === 'current') {
      return (
        <Button type="button" disabled className="h-12 w-full rounded-xl">
          {t(locale, 'pricing.subscribedCta')}
        </Button>
      );
    }
    if (action === 'switch') {
      return (
        <Button
          type="button"
          variant="outline"
          className="h-12 w-full rounded-xl"
          onClick={() => openCheckout(plan as PaidPlanId)}
        >
          {t(locale, 'pricing.switchCycleCta', { cycle: t(locale, `pricing.billing.${cycle}`) })}
        </Button>
      );
    }
    if (action === 'downgrade') {
      if (isFree) {
        return (
          <Button
            type="button"
            variant="outline"
            className="h-12 w-full rounded-xl"
            onClick={() => setIsCancelOpen(true)}
          >
            {t(locale, 'pricing.downgradeCta', { plan: planName(plan) })}
          </Button>
        );
      }
      return (
        <Button type="button" className="h-12 w-full rounded-xl hover:bg-brand-deep" onClick={() => openCheckout(plan)}>
          {t(locale, 'pricing.downgradeCta', { plan: planName(plan) })}
        </Button>
      );
    }
    return (
      <Button
        type="button"
        className="h-12 w-full rounded-xl hover:bg-brand-deep"
        onClick={() => {
          if (!isFree) {
            openCheckout(plan);
          }
        }}
      >
        {t(locale, 'pricing.upgradeCta', { plan: planName(plan) })}
      </Button>
    );
  }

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

          {currentPlan && currentPlan !== 'free' && periodEndLabel ? (
            <div className="mx-auto mt-8 flex w-full max-w-2xl flex-col items-center justify-between gap-3 rounded-2xl border border-border bg-card px-6 py-4 sm:flex-row">
              <p className="text-sm text-foreground">
                <span className="font-medium">
                  {t(locale, 'pricing.currentPlanWithName', { plan: planName(currentPlan) })}
                </span>
                <span className="text-muted-foreground">
                  {' · '}
                  {t(locale, 'pricing.periodEndLabel', { date: periodEndLabel })}
                </span>
              </p>
              {isCanceling ? (
                <div className="flex items-center gap-2">
                  <p className="text-sm text-muted-foreground">
                    {t(locale, 'pricing.canceledNote', { date: periodEndLabel })}
                  </p>
                  {isHostedCheckout && billingState?.provider === 'waffo' ? (
                    <a
                      href="/api/billing/portal"
                      className={buttonVariants({ variant: 'outline', className: 'h-9 rounded-lg px-4' })}
                    >
                      {t(locale, 'pricing.manageBilling')}
                    </a>
                  ) : null}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  {isHostedCheckout && billingState?.provider === 'waffo' ? (
                    <a
                      href="/api/billing/portal"
                      className={buttonVariants({ variant: 'ghost', className: 'h-9 rounded-lg px-4' })}
                    >
                      {t(locale, 'pricing.manageBilling')}
                    </a>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 rounded-lg px-4"
                    onClick={() => setIsCancelOpen(true)}
                  >
                    {t(locale, 'pricing.cancel')}
                  </Button>
                </div>
              )}
            </div>
          ) : null}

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
              const isCurrent = currentPlan === plan;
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
                    <h2 className="font-heading text-xl font-semibold text-foreground">{planName(plan)}</h2>
                    {isCurrent ? (
                      <Badge>{t(locale, 'pricing.currentPlan')}</Badge>
                    ) : isFeatured ? (
                      <Badge>{t(locale, 'pricing.mostPopular')}</Badge>
                    ) : null}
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

                  <div className="mt-8">{renderCardCta(plan)}</div>
                </article>
              );
            })}
          </div>

          <section className="mx-auto mt-16 w-full max-w-2xl">
            <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">
              {t(locale, 'pricing.faq.title')}
            </h2>
            <Accordion className="mt-2">
              {FAQ_ITEMS.map((item) => (
                <AccordionItem key={item} value={item}>
                  <AccordionHeader>
                    <AccordionTrigger>{t(locale, `pricing.faq.items.${item}.q`)}</AccordionTrigger>
                  </AccordionHeader>
                  <AccordionPanel>
                    {t(locale, `pricing.faq.items.${item}.a`)}
                    {item === 'refund' ? (
                      <>
                        {' '}
                        <Link href="/refund" className="underline underline-offset-3 hover:text-foreground">
                          {t(locale, 'pricing.faq.refundLink')}
                        </Link>
                      </>
                    ) : null}
                  </AccordionPanel>
                </AccordionItem>
              ))}
            </Accordion>
          </section>
        </section>
      </main>
      <LandingFooter billingEnabled />

      <Dialog
        open={checkoutTarget != null}
        onOpenChange={(open) => {
          if (!open) {
            setCheckoutTarget(null);
          }
        }}
      >
        <DialogContent className="w-[min(420px,calc(100vw-2rem))] px-6 py-6">
          <DialogTitle className="font-heading text-xl font-semibold text-foreground">
            {isCheckoutSwitch
              ? t(locale, 'pricing.checkout.titleSwitch', {
                  cycle: t(locale, `pricing.billing.${cycle}`),
                })
              : t(locale, isCheckoutDowngrade ? 'pricing.checkout.titleDowngrade' : 'pricing.checkout.titleUpgrade', {
                  plan: checkoutTarget ? planName(checkoutTarget) : '',
                })}
          </DialogTitle>
          <DialogDescription className="mt-1 text-sm text-muted-foreground">
            {isHostedCheckout && isPlanChange
              ? t(locale, 'pricing.checkout.changeSummary', {
                  cycle: t(locale, `pricing.billing.${cycle}`),
                })
              : t(locale, 'pricing.checkout.summary', {
                  cycle: t(locale, `pricing.billing.${cycle}`),
                  price:
                    checkoutTarget != null
                      ? `$${checkoutPrice(checkoutTarget)}${t(locale, cycle === 'yearly' ? 'pricing.perYear' : 'pricing.perMonth')}`
                      : '',
                })}
          </DialogDescription>
          <p className="mt-4 rounded-xl border border-border bg-secondary/60 px-4 py-3 text-sm leading-6 text-muted-foreground">
            {isHostedCheckout
              ? t(locale, isPlanChange ? 'pricing.checkout.planChangeNote' : 'pricing.checkout.hostedNote')
              : t(locale, 'pricing.checkout.stubNote')}
          </p>
          <div className="mt-5 flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-10 rounded-[8px] px-5"
              disabled={subscribeMutation.isPending}
              onClick={() => setCheckoutTarget(null)}
            >
              {t(locale, 'pricing.checkout.cancel')}
            </Button>
            <Button
              type="button"
              className="h-10 rounded-[8px] px-5 hover:bg-brand-deep"
              disabled={subscribeMutation.isPending}
              onClick={() => {
                if (checkoutTarget) {
                  subscribeMutation.mutate({ plan: checkoutTarget, cycle });
                }
              }}
            >
              {isHostedCheckout
                ? t(locale, 'pricing.checkout.continue')
                : t(
                    locale,
                    isCheckoutSwitch
                      ? 'pricing.checkout.confirmSwitch'
                      : isCheckoutDowngrade
                        ? 'pricing.checkout.confirmDowngrade'
                        : 'pricing.checkout.confirmUpgrade',
                  )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={isCancelOpen} onOpenChange={setIsCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t(locale, 'pricing.cancelTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(locale, 'pricing.cancelDescription', {
                plan: currentPlan ? planName(currentPlan) : '',
                date: periodEndLabel ?? '',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelMutation.isPending}>{t(locale, 'pricing.cancelKeep')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={cancelMutation.isPending}
              variant="destructive"
              onClick={(event) => {
                event.preventDefault();
                cancelMutation.mutate();
              }}
            >
              {t(locale, 'pricing.cancelConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
