import { subscriptionCheckoutBodySchema } from '@/shared/billing';

import { assertBillingEnabled } from '@/server/domains/billing/guard';
import { getUserBillingState, startSubscriptionCheckout } from '@/server/domains/billing/subscriptions';
import { jsonOk, parseJsonBody } from '@/server/infra/http/next-json';
import { resolveRequestLocale } from '@/server/infra/http/locale';
import { enforceUserRateLimit } from '@/server/infra/http/next-rate-limit';
import { requireIdentity } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

export const runtime = 'nodejs';

export const GET = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await requireIdentity(request);

  return jsonOk(await getUserBillingState(identity.user.id));
});

export const POST = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await requireIdentity(request);
  const limited = await enforceUserRateLimit(request, 'billingCheckout', identity.user.id);
  if (limited) return limited;

  const parsed = await parseJsonBody(request, subscriptionCheckoutBodySchema);
  if ('response' in parsed) return parsed.response;

  const result = await startSubscriptionCheckout(identity.user.id, {
    ...parsed.data,
    email: identity.user.email,
    locale: resolveRequestLocale(request),
  });
  // A redirect result carries a checkout token in the URL fragment.
  return jsonOk(result, { headers: { 'Cache-Control': 'no-store' } });
});
