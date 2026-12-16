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

  /**
   * Comma-separated trusted proxy IPs/CIDRs for Better Auth's X-Forwarded-For
   * chain stripping (e.g. the Nginx hop). Only needed when the proxy appends
   * to X-Forwarded-For instead of overwriting it; Cloudflare's single-valued
   * CF-Connecting-IP works without it. Requires TRUST_PROXY_HEADERS=true.
   */
  TRUSTED_PROXY_CIDRS: z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    z.string().min(1).optional(),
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
   * Waffo Pancake (Merchant of Record) API credentials. Store and product IDs
   * are configured from the admin billing page, not the environment.
   */
  WAFFO_MERCHANT_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  WAFFO_PRIVATE_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  WAFFO_ENVIRONMENT: z.preprocess(
    (value) => (value === '' || value === undefined ? 'test' : value),
    z.enum(['test', 'prod']),
  ),
});

const completeApiEnvSchema = apiEnvSchema.superRefine((config, context) => {
  if (config.NODE_ENV === 'production' && !config.AUTH_RATE_LIMIT_ENABLED) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['AUTH_RATE_LIMIT_ENABLED'],
      message: 'must stay enabled in production',
    });
  }

  if (config.BILLING_ENABLED) {
    const required = ['WAFFO_MERCHANT_ID', 'WAFFO_PRIVATE_KEY'] as const;
    for (const key of required) {
      if (!config[key]) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: 'is required when BILLING_ENABLED is true',
        });
      }
    }

    // WAFFO_ENVIRONMENT defaults to 'test'; a production deploy that forgets
    // to set it would accept test-mode payments and grant real entitlements.
    if (config.NODE_ENV === 'production' && config.WAFFO_ENVIRONMENT !== 'prod') {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['WAFFO_ENVIRONMENT'],
        message: "must be explicitly 'prod' when billing is enabled in production",
      });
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
