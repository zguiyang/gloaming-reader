'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { t, type Locale } from '@/i18n';
import {
  BILLING_CYCLES,
  BILLING_PLAN_IDS,
  PAID_PLAN_IDS,
  putPlanConfigsBodySchema,
  putWaffoConfigBodySchema,
  type BillingPlanId,
  type PaidPlanId,
  type PlanQuotaConfig,
  type PutPlanConfigsBody,
  type WaffoConfigView,
  type WaffoStoreProduct,
} from '@/shared/billing';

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
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  adminBillingQueryKey,
  discoverWaffoProducts,
  formatAdminBillingApiError,
  getPlanConfigs,
  getWaffoConfig,
  grantSubscription,
  listSubscriptions,
  putPlanConfigs,
  putWaffoConfig,
  revokeSubscription,
} from '@/features/admin/billing/billing-config-api';
import { formatDateTimeValue } from '@/lib/format-datetime';
import { useLocale } from '@/lib/locale-context';

const QUOTA_FIELDS = ['aiMessagesPerDay', 'ttsCharactersPerDay', 'ttsCharactersPerMonth', 'maxBooks'] as const;

type QuotaField = (typeof QUOTA_FIELDS)[number];
type PlanQuotaDraft = Record<QuotaField, string>;
type PlanDrafts = Record<BillingPlanId, PlanQuotaDraft>;

function toDrafts(plans: PlanQuotaConfig[]): PlanDrafts {
  const drafts = {} as PlanDrafts;
  for (const plan of BILLING_PLAN_IDS) {
    const row = plans.find((entry) => entry.plan === plan);
    drafts[plan] = {
      aiMessagesPerDay: String(row?.quotas.aiMessagesPerDay ?? 0),
      ttsCharactersPerDay: String(row?.quotas.ttsCharactersPerDay ?? 0),
      ttsCharactersPerMonth: String(row?.quotas.ttsCharactersPerMonth ?? 0),
      maxBooks: String(row?.quotas.maxBooks ?? 1),
    };
  }
  return drafts;
}

function draftsToBody(drafts: PlanDrafts): PutPlanConfigsBody {
  return {
    plans: BILLING_PLAN_IDS.map((plan) => ({
      plan,
      quotas: {
        aiMessagesPerDay: Number(drafts[plan].aiMessagesPerDay),
        ttsCharactersPerDay: Number(drafts[plan].ttsCharactersPerDay),
        ttsCharactersPerMonth: Number(drafts[plan].ttsCharactersPerMonth),
        maxBooks: Number(drafts[plan].maxBooks),
      },
    })),
  };
}

function hasInvertedQuotas(drafts: PlanDrafts): boolean {
  return QUOTA_FIELDS.some((field) => {
    const free = Number(drafts.free[field]);
    const pro = Number(drafts.pro[field]);
    const max = Number(drafts.max[field]);
    return pro < free || max < pro;
  });
}

function planName(locale: Locale, plan: BillingPlanId): string {
  return t(locale, `admin.billing.planNames.${plan}`);
}

function PlanProductSlots({
  plan,
  products,
  isLoading,
  isError,
  hasStore,
}: {
  plan: PaidPlanId;
  products: WaffoStoreProduct[] | null;
  isLoading: boolean;
  isError: boolean;
  hasStore: boolean;
}) {
  const { locale } = useLocale();

  if (!hasStore) {
    return <span className="text-muted-foreground">{t(locale, 'admin.billing.plans.noStore')}</span>;
  }
  if (isError) {
    return <span className="text-muted-foreground">{t(locale, 'admin.logs.emptyValue')}</span>;
  }
  if (isLoading || products == null) {
    return <span className="text-muted-foreground">{t(locale, 'admin.billing.waffo.sync.loading')}</span>;
  }

  return (
    <div className="flex flex-col gap-1.5">
      {BILLING_CYCLES.map((cycle) => {
        const matches = products.filter((product) => product.plan === plan && product.cycle === cycle);
        const product = matches.length === 1 ? matches[0] : null;
        return (
          <div key={cycle} className="flex items-baseline gap-2">
            <span className="w-8 shrink-0 text-xs text-muted-foreground">
              {t(locale, `admin.billing.waffo.sync.cycles.${cycle}`)}
            </span>
            {product ? (
              <div className="flex flex-col">
                <span className="text-sm leading-tight text-foreground">{product.name}</span>
                <span className="font-mono text-[11px] leading-tight text-muted-foreground">{product.productId}</span>
              </div>
            ) : (
              <span className="text-xs text-amber-600 dark:text-amber-400">
                {t(locale, `admin.billing.waffo.sync.reasons.${matches.length === 0 ? 'missing' : 'ambiguous'}`)}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PlanLimitsSection({ plans }: { plans: PlanQuotaConfig[] }) {
  const { locale } = useLocale();
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<PlanDrafts>(() => toDrafts(plans));

  const waffoConfigQuery = useQuery({
    queryKey: adminBillingQueryKey.waffo(),
    queryFn: ({ signal }) => getWaffoConfig({ signal }),
  });
  const storeId = waffoConfigQuery.data?.config?.storeId ?? null;
  const productsQuery = useQuery({
    queryKey: adminBillingQueryKey.products(storeId ?? ''),
    queryFn: ({ signal }) => discoverWaffoProducts(storeId ?? '', { signal }),
    enabled: Boolean(storeId),
    retry: false,
  });
  const storeProducts = storeId && productsQuery.data ? productsQuery.data.products : null;
  const unmappedProducts = storeProducts?.filter((product) => product.plan == null) ?? [];

  const body = draftsToBody(drafts);
  const isValid = putPlanConfigsBodySchema.safeParse(body).success;
  const isInverted = hasInvertedQuotas(drafts);
  const updatedAt = plans[0]?.updatedAt ?? null;

  const saveMutation = useMutation({
    mutationFn: () => putPlanConfigs(body),
    onSuccess: (data) => {
      queryClient.setQueryData(adminBillingQueryKey.plans(), data);
      setDrafts(toDrafts(data.plans));
      toast.success(t(locale, 'admin.billing.plans.saved'));
    },
    onError: (error) => toast.error(formatAdminBillingApiError(error)),
  });

  function updateField(plan: BillingPlanId, field: QuotaField, value: string) {
    setDrafts((previous) => ({
      ...previous,
      [plan]: { ...previous[plan], [field]: value },
    }));
  }

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border/60 pb-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold text-foreground">{t(locale, 'admin.billing.plans.title')}</h2>
          <p className="text-sm text-muted-foreground">
            {updatedAt
              ? t(locale, 'admin.billing.plans.updatedAt', {
                  time: formatDateTimeValue(updatedAt, locale),
                })
              : t(locale, 'admin.billing.plans.defaults')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-10 rounded-[8px] px-5"
            disabled={!storeId || productsQuery.isFetching}
            onClick={() => void productsQuery.refetch()}
          >
            {productsQuery.isFetching
              ? t(locale, 'admin.billing.plans.refreshingProducts')
              : t(locale, 'admin.billing.plans.refreshProducts')}
          </Button>
          <Button
            type="button"
            className="h-10 rounded-[8px] px-5 hover:bg-brand-deep"
            disabled={saveMutation.isPending || !isValid}
            onClick={() => saveMutation.mutate()}
          >
            {saveMutation.isPending ? t(locale, 'admin.content.common.saving') : t(locale, 'admin.billing.plans.save')}
          </Button>
        </div>
      </div>

      {productsQuery.isError ? (
        <p className="flex items-center gap-2 text-sm text-amber-600 dark:text-amber-400">
          <TriangleAlert className="size-4 shrink-0" />
          {formatAdminBillingApiError(productsQuery.error)}
        </p>
      ) : null}

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t(locale, 'admin.billing.plans.columns.plan')}</TableHead>
              <TableHead>{t(locale, 'admin.billing.plans.columns.products')}</TableHead>
              <TableHead>{t(locale, 'admin.billing.plans.columns.aiPerDay')}</TableHead>
              <TableHead>{t(locale, 'admin.billing.plans.columns.ttsPerDay')}</TableHead>
              <TableHead>{t(locale, 'admin.billing.plans.columns.ttsPerMonth')}</TableHead>
              <TableHead>{t(locale, 'admin.billing.plans.columns.books')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {BILLING_PLAN_IDS.map((plan) => (
              <TableRow key={plan}>
                <TableCell>
                  <Badge variant="outline">{planName(locale, plan)}</Badge>
                </TableCell>
                <TableCell>
                  {plan === 'free' ? (
                    <span className="text-muted-foreground">{t(locale, 'admin.logs.emptyValue')}</span>
                  ) : (
                    <PlanProductSlots
                      plan={plan}
                      products={storeProducts}
                      isLoading={productsQuery.isPending}
                      isError={productsQuery.isError}
                      hasStore={Boolean(storeId)}
                    />
                  )}
                </TableCell>
                {QUOTA_FIELDS.map((field) => (
                  <TableCell key={field}>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      appearance="filled"
                      className="h-10 w-28 tabular-nums"
                      aria-label={`${planName(locale, plan)} · ${t(locale, `admin.billing.plans.columns.${field === 'aiMessagesPerDay' ? 'aiPerDay' : field === 'maxBooks' ? 'books' : field === 'ttsCharactersPerDay' ? 'ttsPerDay' : 'ttsPerMonth'}`)}`}
                      value={drafts[plan][field]}
                      onChange={(event) => updateField(plan, field, event.target.value)}
                    />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {unmappedProducts.length > 0 ? (
        <p className="flex items-center gap-2 text-sm text-amber-600 dark:text-amber-400">
          <TriangleAlert className="size-4 shrink-0" />
          {t(locale, 'admin.billing.waffo.sync.unmappedProducts', {
            items: unmappedProducts
              .map((product) => `${product.name} (${product.productId})`)
              .join(locale === 'zh-CN' ? '、' : ', '),
          })}
        </p>
      ) : null}

      {isInverted ? (
        <p className="flex items-center gap-2 text-sm text-amber-600 dark:text-amber-400">
          <TriangleAlert className="size-4 shrink-0" />
          {t(locale, 'admin.billing.plans.invertedWarning')}
        </p>
      ) : null}
    </section>
  );
}

function WaffoConfigForm({ config }: { config: WaffoConfigView | null }) {
  const { locale } = useLocale();
  const queryClient = useQueryClient();
  const [storeId, setStoreId] = useState(config?.storeId ?? '');

  const isValid = putWaffoConfigBodySchema.safeParse({ storeId }).success;
  const updatedAt = config?.updatedAt ?? null;

  const saveMutation = useMutation({
    mutationFn: () => putWaffoConfig({ storeId: storeId.trim() }),
    onSuccess: (data) => {
      queryClient.setQueryData(adminBillingQueryKey.waffo(), data);
      void queryClient.invalidateQueries({ queryKey: adminBillingQueryKey.productsAll() });
      toast.success(t(locale, 'admin.billing.waffo.saved'));
    },
    onError: (error) => toast.error(formatAdminBillingApiError(error)),
  });

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border/60 pb-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold text-foreground">{t(locale, 'admin.billing.waffo.title')}</h2>
          <p className="text-sm text-muted-foreground">
            {updatedAt
              ? t(locale, 'admin.billing.waffo.updatedAt', {
                  time: formatDateTimeValue(updatedAt, locale),
                })
              : t(locale, 'admin.billing.waffo.defaults')}
          </p>
        </div>
        <Button
          type="button"
          className="h-10 rounded-[8px] px-5 hover:bg-brand-deep"
          disabled={saveMutation.isPending || !isValid}
          onClick={() => saveMutation.mutate()}
        >
          {saveMutation.isPending ? t(locale, 'admin.content.common.saving') : t(locale, 'admin.billing.waffo.save')}
        </Button>
      </div>

      <Field className="max-w-md">
        <FieldLabel htmlFor="waffo-storeId">{t(locale, 'admin.billing.waffo.fields.storeId')}</FieldLabel>
        <Input
          id="waffo-storeId"
          appearance="filled"
          className="h-10 font-mono text-sm"
          value={storeId}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setStoreId(event.target.value)}
        />
      </Field>
    </section>
  );
}

function WaffoConfigSection() {
  const query = useQuery({
    queryKey: adminBillingQueryKey.waffo(),
    queryFn: ({ signal }) => getWaffoConfig({ signal }),
  });

  if (query.isPending) {
    return <Skeleton className="h-52 w-full rounded-xl" />;
  }

  if (query.isError) {
    return (
      <p className="rounded-xl border border-border bg-secondary/60 px-5 py-6 text-sm text-destructive">
        {formatAdminBillingApiError(query.error)}
      </p>
    );
  }

  const config = query.data.config;
  return <WaffoConfigForm key={String(config?.updatedAt ?? 'unset')} config={config} />;
}

function defaultPeriodEndValue(): string {
  const date = new Date(Date.now() + 30 * 86_400_000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function GrantSubscriptionDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { locale } = useLocale();
  const queryClient = useQueryClient();
  const [user, setUser] = useState('');
  const [plan, setPlan] = useState<PaidPlanId>('pro');
  const [periodEnd, setPeriodEnd] = useState(defaultPeriodEndValue);
  const [formError, setFormError] = useState<string | null>(null);

  const planItems = PAID_PLAN_IDS.map((id) => ({ value: id, label: planName(locale, id) }));

  const grantMutation = useMutation({
    mutationFn: (input: { plan: PaidPlanId; periodEnd: Date }) =>
      grantSubscription({ user: user.trim(), plan: input.plan, currentPeriodEnd: input.periodEnd }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: adminBillingQueryKey.all });
      toast.success(t(locale, 'admin.billing.subscriptions.granted'));
      onOpenChange(false);
    },
    onError: (error) => toast.error(formatAdminBillingApiError(error)),
  });

  function submit() {
    if (!user.trim()) {
      setFormError(t(locale, 'admin.billing.subscriptions.validation.userRequired'));
      return;
    }
    const periodEndDate = new Date(periodEnd);
    if (!Number.isFinite(periodEndDate.getTime()) || periodEndDate.getTime() <= Date.now()) {
      setFormError(t(locale, 'admin.billing.subscriptions.validation.periodEndFuture'));
      return;
    }
    setFormError(null);
    grantMutation.mutate({ plan, periodEnd: periodEndDate });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setUser('');
          setPlan('pro');
          setPeriodEnd(defaultPeriodEndValue());
          setFormError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="w-[min(420px,calc(100vw-2rem))] px-6 py-6">
        <DialogTitle className="font-heading text-xl font-semibold text-foreground">
          {t(locale, 'admin.billing.subscriptions.grantTitle')}
        </DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">
          {t(locale, 'admin.billing.subscriptions.grantDescription')}
        </DialogDescription>

        <form
          className="mt-5 flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="grant-user">{t(locale, 'admin.billing.subscriptions.fields.user')}</FieldLabel>
              <Input
                id="grant-user"
                appearance="filled"
                className="h-10"
                value={user}
                placeholder={t(locale, 'admin.billing.subscriptions.fields.userPlaceholder')}
                autoComplete="off"
                onChange={(event) => setUser(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="grant-plan">{t(locale, 'admin.billing.subscriptions.fields.plan')}</FieldLabel>
              <Select
                items={planItems}
                value={plan}
                onValueChange={(value) => {
                  if (value === 'pro' || value === 'max') {
                    setPlan(value);
                  }
                }}
              >
                <SelectTrigger id="grant-plan" appearance="filled" className="h-10 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {planItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="grant-period-end">
                {t(locale, 'admin.billing.subscriptions.fields.periodEnd')}
              </FieldLabel>
              <Input
                id="grant-period-end"
                type="datetime-local"
                appearance="filled"
                className="h-10"
                value={periodEnd}
                onChange={(event) => setPeriodEnd(event.target.value)}
              />
            </Field>
          </FieldGroup>

          {formError ? <p className="text-sm text-destructive">{formError}</p> : null}

          <div className="mt-1 flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-10 rounded-[8px] px-5"
              disabled={grantMutation.isPending}
              onClick={() => onOpenChange(false)}
            >
              {t(locale, 'admin.content.common.cancel')}
            </Button>
            <Button
              type="submit"
              className="h-10 rounded-[8px] px-5 hover:bg-brand-deep"
              disabled={grantMutation.isPending}
            >
              {t(locale, 'admin.billing.subscriptions.grantSubmit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SubscriptionsSection() {
  const { locale } = useLocale();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [isGrantOpen, setIsGrantOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<{ id: string; label: string } | null>(null);

  const subscriptionsQuery = useQuery({
    queryKey: adminBillingQueryKey.subscriptions(search),
    queryFn: ({ signal }) => listSubscriptions(search, { signal }),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => revokeSubscription(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: adminBillingQueryKey.all });
      toast.success(t(locale, 'admin.billing.subscriptions.revoked'));
      setRevokeTarget(null);
    },
    onError: (error) => toast.error(formatAdminBillingApiError(error)),
  });

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border/60 pb-3">
        <h2 className="text-base font-semibold text-foreground">{t(locale, 'admin.billing.subscriptions.title')}</h2>
        <div className="flex items-center gap-2">
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setSearch(searchInput.trim());
            }}
          >
            <Input
              appearance="filled"
              className="h-10 w-64"
              value={searchInput}
              placeholder={t(locale, 'admin.billing.subscriptions.searchPlaceholder')}
              aria-label={t(locale, 'admin.billing.subscriptions.searchAria')}
              onChange={(event) => setSearchInput(event.target.value)}
            />
            <Button
              type="submit"
              variant="outline"
              size="icon"
              aria-label={t(locale, 'admin.billing.subscriptions.searchAria')}
            >
              <Search />
            </Button>
          </form>
          <Button
            type="button"
            className="h-10 rounded-[8px] px-5 hover:bg-brand-deep"
            onClick={() => setIsGrantOpen(true)}
          >
            {t(locale, 'admin.billing.subscriptions.grant')}
          </Button>
        </div>
      </div>

      {subscriptionsQuery.isPending ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : subscriptionsQuery.isError ? (
        <p className="rounded-xl border border-border bg-secondary/60 px-5 py-6 text-sm text-destructive">
          {formatAdminBillingApiError(subscriptionsQuery.error)}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t(locale, 'admin.billing.subscriptions.columns.user')}</TableHead>
                <TableHead>{t(locale, 'admin.billing.subscriptions.columns.plan')}</TableHead>
                <TableHead>{t(locale, 'admin.billing.subscriptions.columns.status')}</TableHead>
                <TableHead>{t(locale, 'admin.billing.subscriptions.columns.periodEnd')}</TableHead>
                <TableHead>{t(locale, 'admin.billing.subscriptions.columns.provider')}</TableHead>
                <TableHead className="text-right">{t(locale, 'admin.billing.subscriptions.columns.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {subscriptionsQuery.data.subscriptions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground">
                    {t(locale, 'admin.billing.subscriptions.emptyTitle')}
                  </TableCell>
                </TableRow>
              ) : (
                subscriptionsQuery.data.subscriptions.map((row) => {
                  const label = row.user.username ? `${row.user.name} (@${row.user.username})` : row.user.name;
                  const isOpenStatus = row.subscription.status === 'active' || row.subscription.status === 'trialing';
                  return (
                    <TableRow key={row.subscription.id}>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium text-foreground">{label}</span>
                          <span className="text-xs text-muted-foreground">{row.user.email}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{planName(locale, row.subscription.plan)}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={isOpenStatus ? 'secondary' : 'outline'}>
                          {t(locale, `admin.billing.subscriptions.statuses.${row.subscription.status}`)}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {row.subscription.currentPeriodEnd
                          ? formatDateTimeValue(row.subscription.currentPeriodEnd, locale)
                          : t(locale, 'admin.logs.emptyValue')}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {t(locale, `admin.billing.subscriptions.providers.${row.subscription.provider}`)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-8 rounded-lg px-3 text-destructive hover:text-destructive"
                          onClick={() => setRevokeTarget({ id: row.subscription.id, label })}
                        >
                          {t(locale, 'admin.billing.subscriptions.revoke')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      )}

      <GrantSubscriptionDialog open={isGrantOpen} onOpenChange={setIsGrantOpen} />

      <AlertDialog open={revokeTarget != null} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t(locale, 'admin.billing.subscriptions.revokeTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {revokeTarget?.label}
              {' — '}
              {t(locale, 'admin.billing.subscriptions.revokeDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revokeMutation.isPending}>
              {t(locale, 'admin.content.common.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={revokeMutation.isPending}
              variant="destructive"
              onClick={(event) => {
                event.preventDefault();
                if (revokeTarget) {
                  revokeMutation.mutate(revokeTarget.id);
                }
              }}
            >
              {t(locale, 'admin.billing.subscriptions.revokeConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

export function BillingConfigPage() {
  const { locale } = useLocale();
  const plansQuery = useQuery({
    queryKey: adminBillingQueryKey.plans(),
    queryFn: ({ signal }) => getPlanConfigs({ signal }),
  });

  if (plansQuery.isPending) {
    return (
      <div className="flex w-full max-w-5xl flex-col gap-6">
        <Skeleton className="h-10 w-48 rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (plansQuery.isError) {
    return (
      <div className="w-full max-w-5xl">
        <p className="rounded-xl border border-border bg-secondary/60 px-5 py-8 text-sm text-destructive">
          {formatAdminBillingApiError(plansQuery.error)}
        </p>
      </div>
    );
  }

  const plans = plansQuery.data.plans;
  const formKey = plans.map((entry) => `${entry.plan}:${entry.updatedAt ?? 'new'}`).join('|');

  return (
    <div className="flex w-full max-w-5xl flex-col gap-12">
      <header>
        <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground">
          {t(locale, 'admin.billing.title')}
        </h1>
      </header>

      <WaffoConfigSection />
      <PlanLimitsSection key={formKey} plans={plans} />
      <SubscriptionsSection />
    </div>
  );
}
