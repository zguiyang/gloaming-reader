import { z } from 'zod';

/**
 * Subscription plan contracts shared by admin APIs, quota enforcement, and the
 * public pricing page. Numeric quota values live in the database
 * (`plan_quota_config`); the constants here define bounds and the fallback
 * defaults used when no row has been written yet.
 */

export const BILLING_PLAN_IDS = ['free', 'pro', 'max'] as const;

export type BillingPlanId = (typeof BILLING_PLAN_IDS)[number];

export const billingPlanIdSchema = z.enum(BILLING_PLAN_IDS);

/**
 * Internal entitlement tiers: the sellable plans plus the administrator-only
 * unlimited tier. `unlimited` is never sold, never persisted on subscriptions,
 * and never resolvable from Waffo products — it is derived from the user role.
 */
export const ENTITLEMENT_PLAN_IDS = [...BILLING_PLAN_IDS, 'unlimited'] as const;

export type EntitlementPlanId = (typeof ENTITLEMENT_PLAN_IDS)[number];

export const entitlementPlanIdSchema = z.enum(ENTITLEMENT_PLAN_IDS);

export const PAID_PLAN_IDS = ['pro', 'max'] as const;

export type PaidPlanId = (typeof PAID_PLAN_IDS)[number];

export const paidPlanIdSchema = z.enum(PAID_PLAN_IDS);

export const planQuotasSchema = z.object({
  /** Contextual AI actions (assist + translate) per rolling day. */
  aiMessagesPerDay: z.number().int().min(0).max(10_000),
  /** Newly synthesized TTS characters per rolling day (cached playback is free). */
  ttsCharactersPerDay: z.number().int().min(0).max(2_000_000),
  /** Newly synthesized TTS characters per rolling month — the hard cost ceiling. */
  ttsCharactersPerMonth: z.number().int().min(0).max(20_000_000),
  /** Uploaded books on the shelf. */
  maxBooks: z.number().int().min(1).max(10_000),
});

export type PlanQuotas = z.infer<typeof planQuotasSchema>;

export const DEFAULT_PLAN_QUOTAS: Readonly<Record<BillingPlanId, PlanQuotas>> = {
  free: { aiMessagesPerDay: 40, ttsCharactersPerDay: 15_000, ttsCharactersPerMonth: 60_000, maxBooks: 20 },
  pro: { aiMessagesPerDay: 300, ttsCharactersPerDay: 50_000, ttsCharactersPerMonth: 200_000, maxBooks: 300 },
  max: { aiMessagesPerDay: 1_000, ttsCharactersPerDay: 100_000, ttsCharactersPerMonth: 500_000, maxBooks: 1_000 },
};

/** Display-only numbers for /pricing. Real charges are configured in the payment platform. */
export const PLAN_DISPLAY_PRICES = {
  free: { monthlyUsd: 0, yearlyUsd: 0, regularMonthlyUsd: 0, regularYearlyUsd: 0 },
  pro: { monthlyUsd: 6.9, yearlyUsd: 59, regularMonthlyUsd: 8.9, regularYearlyUsd: 69 },
  max: { monthlyUsd: 14.9, yearlyUsd: 119, regularMonthlyUsd: 17.9, regularYearlyUsd: 149 },
} as const satisfies Record<BillingPlanId, Record<string, number>>;

export type PlanDisplayPrice = (typeof PLAN_DISPLAY_PRICES)[BillingPlanId];

export const SUBSCRIPTION_STATUSES = ['active', 'trialing', 'past_due', 'canceled', 'expired'] as const;

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const subscriptionStatusSchema = z.enum(SUBSCRIPTION_STATUSES);

export const SUBSCRIPTION_PROVIDERS = ['manual', 'mor', 'waffo'] as const;

export type SubscriptionProvider = (typeof SUBSCRIPTION_PROVIDERS)[number];

export const subscriptionProviderSchema = z.enum(SUBSCRIPTION_PROVIDERS);

const viewDateSchema = z.union([z.string(), z.date()]);

/** One plan row as returned by GET /api/admin/billing/plans. */
export const planQuotaConfigSchema = z.object({
  plan: billingPlanIdSchema,
  quotas: planQuotasSchema,
  updatedAt: viewDateSchema.nullable(),
});

export type PlanQuotaConfig = z.infer<typeof planQuotaConfigSchema>;

export const billingPlanConfigListSchema = z.object({ plans: z.array(planQuotaConfigSchema) });

export type BillingPlanConfigList = z.infer<typeof billingPlanConfigListSchema>;

export const putPlanConfigsBodySchema = z.object({
  plans: z
    .array(z.object({ plan: billingPlanIdSchema, quotas: planQuotasSchema }))
    .length(3)
    .refine((plans) => new Set(plans.map((entry) => entry.plan)).size === plans.length),
});

export type PutPlanConfigsBody = z.infer<typeof putPlanConfigsBodySchema>;

const waffoIdSchema = z.string().trim().min(1).max(200);

/** Waffo store edited from the admin billing page; products are discovered from it live. */
export const putWaffoConfigBodySchema = z.object({
  storeId: waffoIdSchema,
});

export type PutWaffoConfigBody = z.infer<typeof putWaffoConfigBodySchema>;

export const waffoConfigViewSchema = putWaffoConfigBodySchema.extend({
  updatedAt: viewDateSchema.nullable(),
});

export type WaffoConfigView = z.infer<typeof waffoConfigViewSchema>;

export const waffoConfigResponseSchema = z.object({ config: waffoConfigViewSchema.nullable() });

export type WaffoConfigResponse = z.infer<typeof waffoConfigResponseSchema>;

export const subscriptionViewSchema = z.object({
  id: z.string(),
  userId: z.string(),
  plan: billingPlanIdSchema,
  status: subscriptionStatusSchema,
  provider: subscriptionProviderSchema,
  currentPeriodStart: viewDateSchema.nullable(),
  currentPeriodEnd: viewDateSchema.nullable(),
  cancelAtPeriodEnd: z.boolean(),
  createdAt: viewDateSchema,
  updatedAt: viewDateSchema,
});

export type SubscriptionView = z.infer<typeof subscriptionViewSchema>;

export const subscriptionAdminUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  username: z.string().nullable(),
});

export type SubscriptionAdminUser = z.infer<typeof subscriptionAdminUserSchema>;

export const subscriptionAdminRowSchema = z.object({
  subscription: subscriptionViewSchema,
  user: subscriptionAdminUserSchema,
});

export type SubscriptionAdminRow = z.infer<typeof subscriptionAdminRowSchema>;

export const subscriptionAdminListSchema = z.object({ subscriptions: z.array(subscriptionAdminRowSchema) });

export type SubscriptionAdminList = z.infer<typeof subscriptionAdminListSchema>;

export const grantSubscriptionBodySchema = z.object({
  /** Exact account email or username of the subscriber. */
  user: z.string().trim().min(1).max(200),
  plan: paidPlanIdSchema,
  currentPeriodEnd: z.coerce.date().refine((value) => value.getTime() > Date.now()),
});

export type GrantSubscriptionBody = z.infer<typeof grantSubscriptionBodySchema>;

export const BILLING_CYCLES = ['monthly', 'yearly'] as const;

export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const billingCycleSchema = z.enum(BILLING_CYCLES);

/** One active subscription product pulled from the configured Waffo store. */
export const waffoStoreProductSchema = z.object({
  productId: z.string(),
  name: z.string(),
  /** App plan and cycle resolved from product metadata or name; null when unrecognized. */
  plan: paidPlanIdSchema.nullable(),
  cycle: billingCycleSchema.nullable(),
});

export type WaffoStoreProduct = z.infer<typeof waffoStoreProductSchema>;

/** An app plan/cycle pair without exactly one sellable Waffo product. */
export const waffoUnresolvedPairSchema = z.object({
  plan: paidPlanIdSchema,
  cycle: billingCycleSchema,
  reason: z.enum(['missing', 'ambiguous']),
});

export type WaffoUnresolvedPair = z.infer<typeof waffoUnresolvedPairSchema>;

/** Response of GET /api/admin/billing/waffo/products — live view of the store. */
export const waffoProductDiscoverySchema = z.object({
  storeId: z.string(),
  fetchedAt: viewDateSchema,
  products: z.array(waffoStoreProductSchema),
  unresolved: z.array(waffoUnresolvedPairSchema),
});

export type WaffoProductDiscovery = z.infer<typeof waffoProductDiscoverySchema>;

/** Self-serve checkout for the signed-in user. */
export const subscriptionCheckoutBodySchema = z.object({
  plan: paidPlanIdSchema,
  cycle: billingCycleSchema,
});

export type SubscriptionCheckoutBody = z.infer<typeof subscriptionCheckoutBodySchema>;

/** Effective plan state of the signed-in user, as rendered by /pricing. */
export const billingSubscriptionStateSchema = z.object({
  plan: entitlementPlanIdSchema,
  status: subscriptionStatusSchema.nullable(),
  provider: subscriptionProviderSchema.nullable(),
  cycle: billingCycleSchema.nullable(),
  periodEnd: viewDateSchema.nullable(),
  cancelAtPeriodEnd: z.boolean(),
});

export type BillingSubscriptionState = z.infer<typeof billingSubscriptionStateSchema>;

/** Checkout hands the browser to the provider's hosted payment page. */
export const billingCheckoutResultSchema = z.object({
  checkoutUrl: z.string().url(),
});

export type BillingCheckoutResult = z.infer<typeof billingCheckoutResultSchema>;

/** One metered quota window (day/month) as rendered by /usage. */
export const quotaUsageSchema = z.object({
  used: z.number().int().min(0),
  limit: z.number().int().min(0),
  /** When the window resets; null while no window is open (never charged). */
  resetAt: viewDateSchema.nullable(),
});

export type QuotaUsage = z.infer<typeof quotaUsageSchema>;

/** Effective plan plus current consumption of every metered window. */
export const billingUsageStateSchema = z.object({
  plan: entitlementPlanIdSchema,
  aiDaily: quotaUsageSchema,
  ttsDaily: quotaUsageSchema,
  ttsMonthly: quotaUsageSchema,
  books: quotaUsageSchema,
});

export type BillingUsageState = z.infer<typeof billingUsageStateSchema>;
