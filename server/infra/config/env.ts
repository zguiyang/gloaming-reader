import { z } from 'zod';

import { commonEnvSchema, formatEnvValidationError, loadCommonEnvConfig } from '@/server/infra/config/env-common';

const emptyToUndefined = (value: unknown) => (value === '' || value === undefined ? undefined : value);

/** API-only environment required by HTTP, Better Auth, and transactional mail. */
const apiEnvSchema = commonEnvSchema.extend({
  HOST: z.string().min(1).default('localhost'),
  PORT: z.coerce.number().int().positive().default(3333),

  FRONTEND_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(16),

  /**
   * Better Auth's built-in limiter applies to `/api/auth/*`. On by default —
   * local setups that replay auth flows against `next start` may opt out
   * explicitly instead of relying on the FRONTEND_URL host heuristic.
   * Production must keep it enabled.
   */
  AUTH_RATE_LIMIT_ENABLED: z.preprocess(
    (value) => (value === '' || value === undefined ? 'true' : value),
    z.enum(['true', 'false']).transform((value) => value === 'true'),
  ),

  /**
   * Trust proxy-supplied client IP headers for rate-limit keys. Enable only
   * when a trusted proxy overwrites `CF-Connecting-IP`, `X-Forwarded-For`, or
   * `X-Real-IP`; otherwise a client can rotate the header and bypass IP quotas.
   * Cloudflare Workers are detected automatically.
   */
  TRUST_PROXY_HEADERS: z.preprocess(
    (value) => (value === '' || value === undefined ? 'false' : value),
    z.enum(['true', 'false']).transform((value) => value === 'true'),
  ),

  /** Optional OAuth credentials; each provider must be configured as a pair. */
  GITHUB_CLIENT_ID: z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    z.string().min(1).optional(),
  ),
  GITHUB_CLIENT_SECRET: z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    z.string().min(1).optional(),
  ),

  RESEND_API_KEY: z.preprocess((value) => (value === '' || value === undefined ? undefined : value), z.string().min(1)),
  MAIL_FROM_ADDRESS: z.string().email(),
  MAIL_FROM_NAME: z.string().min(1),

  /**
   * Checkout adapter. `stub` activates plans locally without a charge and is
   * for development only; production billing must use the Waffo Pancake MoR.
   */
  BILLING_PROVIDER: z.preprocess(
    (value) => (value === '' || value === undefined ? 'stub' : value),
    z.enum(['stub', 'waffo']),
  ),

  WAFFO_MERCHANT_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  WAFFO_PRIVATE_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  WAFFO_STORE_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  WAFFO_ENVIRONMENT: z.preprocess(
    (value) => (value === '' || value === undefined ? 'test' : value),
    z.enum(['test', 'prod']),
  ),
  WAFFO_PRODUCT_PRO_MONTHLY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  WAFFO_PRODUCT_PRO_YEARLY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  WAFFO_PRODUCT_MAX_MONTHLY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  WAFFO_PRODUCT_MAX_YEARLY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
});

const completeApiEnvSchema = apiEnvSchema.superRefine((config, context) => {
  if (config.NODE_ENV === 'production' && !config.AUTH_RATE_LIMIT_ENABLED) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['AUTH_RATE_LIMIT_ENABLED'],
      message: 'must stay enabled in production',
    });
  }

  if (config.BILLING_ENABLED && config.NODE_ENV === 'production' && config.BILLING_PROVIDER !== 'waffo') {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['BILLING_PROVIDER'],
      message: 'must be "waffo" in production',
    });
  }

  if (config.BILLING_ENABLED && config.BILLING_PROVIDER === 'waffo') {
    const required = [
      'WAFFO_MERCHANT_ID',
      'WAFFO_PRIVATE_KEY',
      'WAFFO_STORE_ID',
      'WAFFO_PRODUCT_PRO_MONTHLY',
      'WAFFO_PRODUCT_PRO_YEARLY',
      'WAFFO_PRODUCT_MAX_MONTHLY',
      'WAFFO_PRODUCT_MAX_YEARLY',
    ] as const;
    for (const key of required) {
      if (!config[key]) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: 'is required when BILLING_PROVIDER is "waffo"',
        });
      }
    }
  }

  const hasClientId = Boolean(config.GITHUB_CLIENT_ID);
  const hasClientSecret = Boolean(config.GITHUB_CLIENT_SECRET);
  if (hasClientId === hasClientSecret) {
    return;
  }

  const missingKey = hasClientId ? 'GITHUB_CLIENT_SECRET' : 'GITHUB_CLIENT_ID';
  context.addIssue({
    code: z.ZodIssueCode.custom,
    path: [missingKey],
    message: `must be provided together with ${hasClientId ? 'GITHUB_CLIENT_ID' : 'GITHUB_CLIENT_SECRET'}`,
  });
});

export type Env = z.infer<typeof completeApiEnvSchema>;

/** Pure Zod parse for API configuration. */
export function parseEnvConfig(processEnv: NodeJS.ProcessEnv): Env {
  const result = completeApiEnvSchema.safeParse(processEnv);
  if (!result.success) {
    throw new Error(formatEnvValidationError(result.error));
  }
  return result.data;
}

/** Load common defaults and test isolation, then validate API configuration. */
export function loadEnvConfig(processEnv: NodeJS.ProcessEnv = process.env): Env {
  loadCommonEnvConfig(processEnv);
  return parseEnvConfig(processEnv);
}

/** Alias of loadEnvConfig — prefer this name at call sites that only need typed API config. */
export function getEnvConfig(processEnv: NodeJS.ProcessEnv = process.env): Env {
  return loadEnvConfig(processEnv);
}

/** Eager boot validation for the API and API-only scripts. */
export const env = loadEnvConfig();

export { formatEnvValidationError, isS3ObjectStorageConfigured } from '@/server/infra/config/env-common';
