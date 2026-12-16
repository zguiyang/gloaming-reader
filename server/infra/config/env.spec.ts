import { describe, expect, it } from 'vitest';

// The module validates process.env eagerly at import time; seed a minimal
// valid production environment before loading it. These are pure parse tests:
// no database connection is opened. TEST_DATABASE_URL satisfies the vitest
// isolation guard in env-common (database name must be gloaming_test).
const baseEnv: Record<string, string> = {
  NODE_ENV: 'production',
  TEST_DATABASE_URL: 'postgres://test:test@localhost:5432/gloaming_test',
  DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  LLM_CONFIG_ENCRYPTION_KEY: 'k'.repeat(32),
  FRONTEND_URL: 'https://app.example.com',
  BETTER_AUTH_SECRET: 's'.repeat(32),
  RESEND_API_KEY: 're_test_placeholder',
  MAIL_FROM_ADDRESS: 'noreply@example.com',
  MAIL_FROM_NAME: 'Gloaming',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'test-bucket',
  S3_ACCESS_KEY_ID: 'test-access-key',
  S3_SECRET_ACCESS_KEY: 'test-secret-key',
  BILLING_ENABLED: 'true',
  WAFFO_ENVIRONMENT: 'prod',
  WAFFO_MERCHANT_ID: 'MERCHANT_test',
  WAFFO_PRIVATE_KEY: 'private-key-placeholder',
};
Object.assign(process.env, baseEnv);

const { parseEnvConfig } = await import('./env.ts');

function envWith(overrides: Record<string, string | undefined>): NodeJS.ProcessEnv {
  return { ...baseEnv, ...overrides } as NodeJS.ProcessEnv;
}

describe('parseEnvConfig Waffo environment guard', () => {
  it('rejects production billing when WAFFO_ENVIRONMENT is unset (defaults to test)', () => {
    expect(() => parseEnvConfig(envWith({ BILLING_ENABLED: 'true', WAFFO_ENVIRONMENT: undefined }))).toThrow(
      /WAFFO_ENVIRONMENT/,
    );
  });

  it('rejects production billing in explicit test mode', () => {
    expect(() => parseEnvConfig(envWith({ BILLING_ENABLED: 'true', WAFFO_ENVIRONMENT: 'test' }))).toThrow(
      /WAFFO_ENVIRONMENT/,
    );
  });

  it('accepts production billing in prod mode', () => {
    const parsed = parseEnvConfig(envWith({ BILLING_ENABLED: 'true', WAFFO_ENVIRONMENT: 'prod' }));
    expect(parsed.WAFFO_ENVIRONMENT).toBe('prod');
  });

  it('allows test mode for local development billing', () => {
    const parsed = parseEnvConfig(
      envWith({ NODE_ENV: 'development', BILLING_ENABLED: 'true', WAFFO_ENVIRONMENT: undefined }),
    );
    expect(parsed.WAFFO_ENVIRONMENT).toBe('test');
  });

  it('allows self-host production without billing', () => {
    const parsed = parseEnvConfig(envWith({ BILLING_ENABLED: 'false', WAFFO_ENVIRONMENT: undefined }));
    expect(parsed.BILLING_ENABLED).toBe(false);
  });
});
