import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { username } from 'better-auth/plugins';

import * as schema from '@/server/db/schema';
import { AUTH_PASSWORD_POLICY, AUTH_USER_ROLE, AUTH_USERNAME_POLICY, isValidUsername } from '@/shared/auth';

import { bindAuthDatabaseForAdapter, resolveRoleForNewUser } from '@/server/infra/auth/bootstrap';
import { buildVerificationUrl, logDevAuthLink, sendAuthMail } from '@/server/infra/auth/mail';
import { authSecondaryStorage } from '@/server/infra/auth/secondary-storage';
import { runUserCreateAfterHooks } from '@/server/infra/auth/user-create-hooks';
import { env } from '@/server/infra/config/env';
import { db } from '@/server/infra/db';

const authDatabase = bindAuthDatabaseForAdapter(db);

const socialProviders =
  env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET
    ? {
        github: {
          clientId: env.GITHUB_CLIENT_ID,
          clientSecret: env.GITHUB_CLIENT_SECRET,
          scope: ['read:user', 'user:email'],
        },
      }
    : {};

const DICEBEAR_STYLES = ['lorelei', 'adventurer', 'big-smile', 'croodles', 'personas', 'avataaars'] as const;

function diceBearAvatarUrl(seed: string): string {
  const style = DICEBEAR_STYLES[Math.floor(Math.random() * DICEBEAR_STYLES.length)]!;
  return `https://api.dicebear.com/9.x/${style}/svg?seed=${encodeURIComponent(seed)}`;
}

/** Local browsers often use 127.0.0.1 while FRONTEND_URL uses localhost (or the reverse). */
function localDevTrustedOrigins(frontendUrl: string): string[] {
  const origins = new Set<string>([frontendUrl]);
  try {
    const url = new URL(frontendUrl);
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
      const port = url.port ? `:${url.port}` : '';
      origins.add(`${url.protocol}//localhost${port}`);
      origins.add(`${url.protocol}//127.0.0.1${port}`);
      // Common alternate local ports when another process holds the configured one.
      for (let port = 3000; port <= 3010; port += 1) {
        const alt = String(port);
        if (url.port !== alt) {
          origins.add(`${url.protocol}//localhost:${alt}`);
          origins.add(`${url.protocol}//127.0.0.1:${alt}`);
        }
      }
    }
  } catch {
    // ignore invalid FRONTEND_URL — zod already validated at env load
  }
  return [...origins];
}

/**
 * Align Better Auth's rate-limit IP resolution with the app limiter
 * (getClientIpFromRequest): only read forwarded headers when a trusted proxy
 * overwrites them. Without trust, read no header at all so production falls
 * back to the shared bucket instead of letting clients rotate a spoofable
 * single-valued X-Forwarded-For. With trust, prefer Cloudflare's overwritten
 * CF-Connecting-IP, then XFF (rightmost untrusted hop when TRUSTED_PROXY_CIDRS
 * is set), then X-Real-IP.
 */
function authIpAddressConfig(): { ipAddressHeaders: string[]; trustedProxies?: string[] } {
  if (!env.TRUST_PROXY_HEADERS) {
    return { ipAddressHeaders: [] };
  }
  const trustedProxies = env.TRUSTED_PROXY_CIDRS?.split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  return {
    ipAddressHeaders: ['cf-connecting-ip', 'x-forwarded-for', 'x-real-ip'],
    ...(trustedProxies?.length ? { trustedProxies } : {}),
  };
}

export const auth = betterAuth({
  // Public origin browsers use (same-origin Next Route Handlers).
  baseURL: env.FRONTEND_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: localDevTrustedOrigins(env.FRONTEND_URL),
  advanced: {
    ipAddress: authIpAddressConfig(),
  },
  database: drizzleAdapter(authDatabase, {
    provider: 'pg',
    transaction: true,
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  // Redis absorbs repeated get-session / middleware lookups (Seoul-local);
  // Postgres remains the durable session store so revoke/sign-out stay immediate.
  secondaryStorage: authSecondaryStorage,
  session: {
    storeSessionInDatabase: true,
  },
  // Keep verification tokens queryable in Postgres (admin/tests/mail flows).
  verification: {
    storeInDatabase: true,
  },
  socialProviders,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: AUTH_PASSWORD_POLICY.minLength,
    maxPasswordLength: AUTH_PASSWORD_POLICY.maxLength,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, token }) => {
      const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${encodeURIComponent(token)}`;
      await sendAuthMail({
        operation: 'password_reset',
        userId: user.id,
        to: user.email,
        subject: 'Reset your Gloaming password',
        text: `Reset your password: ${resetUrl}`,
      });
    },
  },
  rateLimit: {
    // Better Auth applies its built-in limiter to /api/auth/* (stored in secondaryStorage).
    // Explicit configuration only: deriving this from FRONTEND_URL's hostname
    // meant a production URL mistake silently disabled all auth throttling.
    enabled: env.AUTH_RATE_LIMIT_ENABLED,
    window: 60,
    max: 60,
    customRules: {
      '/sign-in/email': { window: 10 * 60, max: 10 },
      // Username sign-in must match the email rule; the built-in default
      // (3 per 10s) still allows ~1000 guesses/hour/IP against known usernames.
      '/sign-in/username': { window: 10 * 60, max: 10 },
      '/sign-up/email': { window: 60 * 60, max: 10 },
      '/send-verification-email': { window: 10 * 60, max: 5 },
      '/request-password-reset': { window: 10 * 60, max: 5 },
      '/reset-password': { window: 10 * 60, max: 10 },
      '/change-password': { window: 10 * 60, max: 10 },
      '/change-email': { window: 10 * 60, max: 5 },
    },
  },
  emailVerification: {
    sendOnSignIn: true,
    sendVerificationEmail: async ({ user, token }) => {
      const verifyUrl = buildVerificationUrl(token);
      logDevAuthLink({ to: user.email, url: verifyUrl, kind: 'verify-email' });
      try {
        await sendAuthMail({
          operation: 'verification',
          userId: user.id,
          to: user.email,
          subject: 'Verify your Gloaming email',
          text: `Verify your email: ${verifyUrl}`,
        });
      } catch (error) {
        // Keep local QA unblocked when Resend rejects disposable inboxes.
        if (env.NODE_ENV === 'development') {
          logDevAuthLink(
            { to: user.email, url: verifyUrl, kind: 'verify-email' },
            { force: true, reason: error instanceof Error ? error.message : 'mail_send_failed' },
          );
        }
        throw error;
      }
    },
  },
  user: {
    changeEmail: {
      enabled: true,
    },
    additionalFields: {
      role: {
        type: 'string',
        required: false,
        defaultValue: AUTH_USER_ROLE,
        input: false,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const role = await resolveRoleForNewUser();
          return {
            data: {
              ...user,
              image: user.image ?? diceBearAvatarUrl(user.email || user.id),
              role,
            },
          };
        },
        after: async (user) => {
          await runUserCreateAfterHooks(user);
        },
      },
    },
  },
  plugins: [
    username({
      minUsernameLength: AUTH_USERNAME_POLICY.minLength,
      maxUsernameLength: AUTH_USERNAME_POLICY.maxLength,
      usernameValidator: (value) => isValidUsername(value),
    }),
  ],
});

export type AuthSessionUser = typeof auth.$Infer.Session.user;
export type AuthSession = typeof auth.$Infer.Session.session;
