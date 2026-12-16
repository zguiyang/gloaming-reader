import { count, eq } from 'drizzle-orm';

import { user as userTable } from '@/server/db';
import { AUTH_ADMIN_ROLE, AUTH_PASSWORD_POLICY, AUTH_USERNAME_POLICY, isValidUsername } from '@/shared/auth';

import '@/server/application/register-runtime-hooks';
import { auth } from '@/server/infra/auth/auth';
import { withAdminBootstrap } from '@/server/infra/auth/bootstrap';
import { db } from '@/server/infra/db';
import { sanitizeLogString } from '@/server/infra/logging/log-redaction';

const ADMIN_NAME = 'Gloaming Admin';
const ADMIN_USERNAME = 'admin';

type AdminEnvKey = 'ADMIN_EMAIL' | 'ADMIN_PASSWORD';

type AdminCredentials = {
  email: string;
  password: string;
  name: string;
  username: string;
};

function requiredAdminEnv(name: AdminEnvKey, options?: { preserveWhitespace: boolean }): string {
  const value = process.env[name];
  const normalized = options?.preserveWhitespace ? value : value?.trim();
  if (!normalized) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return normalized;
}

function readAdminCredentials(): AdminCredentials {
  const email = requiredAdminEnv('ADMIN_EMAIL');
  const password = requiredAdminEnv('ADMIN_PASSWORD', { preserveWhitespace: true });
  const name = ADMIN_NAME;
  const username = ADMIN_USERNAME;

  if (password.length < AUTH_PASSWORD_POLICY.minLength || password.length > AUTH_PASSWORD_POLICY.maxLength) {
    throw new Error(
      `ADMIN_PASSWORD must be between ${AUTH_PASSWORD_POLICY.minLength} and ${AUTH_PASSWORD_POLICY.maxLength} characters.`,
    );
  }

  // The admin account is a high-value target: hold it to a stricter bar than
  // regular sign-ups and refuse the public placeholder from .env.example.
  const ADMIN_MIN_PASSWORD_LENGTH = 16;
  if (password.length < ADMIN_MIN_PASSWORD_LENGTH) {
    throw new Error(`ADMIN_PASSWORD must be at least ${ADMIN_MIN_PASSWORD_LENGTH} characters for the admin account.`);
  }
  if (/^change-me/i.test(password.trim())) {
    throw new Error('ADMIN_PASSWORD must not use the placeholder value from .env.example. Generate a random secret.');
  }

  if (
    username.length < AUTH_USERNAME_POLICY.minLength ||
    username.length > AUTH_USERNAME_POLICY.maxLength ||
    !isValidUsername(username)
  ) {
    throw new Error(
      `ADMIN_USERNAME must be ${AUTH_USERNAME_POLICY.minLength}-${AUTH_USERNAME_POLICY.maxLength} characters and contain only letters, digits, dots, or underscores.`,
    );
  }

  return { email, password, name, username };
}

async function countAdmins(): Promise<number> {
  const [row] = await db.select({ value: count() }).from(userTable).where(eq(userTable.role, AUTH_ADMIN_ROLE));
  return Number(row?.value ?? 0);
}

async function main(): Promise<void> {
  const adminCount = await countAdmins();
  if (adminCount > 0) {
    throw new Error('Refusing to run: an administrator already exists. This command can only be run once.');
  }

  const credentials = readAdminCredentials();
  const result = await withAdminBootstrap(() =>
    auth.api.signUpEmail({
      body: credentials,
    }),
  );

  const createdRole = (result.user as { role?: string } | undefined)?.role;
  if (!result.user || createdRole !== AUTH_ADMIN_ROLE) {
    throw new Error(
      'Admin bootstrap did not produce an administrator account. Check the database state before retrying.',
    );
  }

  const [verifiedUser] = await db
    .update(userTable)
    .set({ emailVerified: true })
    .where(eq(userTable.id, result.user.id))
    .returning({ id: userTable.id, emailVerified: userTable.emailVerified });

  if (!verifiedUser?.emailVerified) {
    throw new Error('Admin account was created but could not be marked as email-verified. Check the database state.');
  }

  console.log(`Administrator created and verified for ${credentials.email}.`);
  process.exit(0);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('Admin bootstrap failed:', sanitizeLogString(message));
  process.exit(1);
});
