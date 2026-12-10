import { subscriptionCheckoutBodySchema } from '@/shared/billing';

import { assertBillingEnabled } from '@/server/domains/billing/guard';
import { getUserBillingState, startSubscriptionCheckout } from '@/server/domains/billing/subscriptions';
import { jsonOk, parseJsonBody } from '@/server/infra/http/next-json';
import { requireIdentity } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

export const GET = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await requireIdentity(request);

  return jsonOk(await getUserBillingState(identity.user.id));
});

export const POST = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await requireIdentity(request);

  const parsed = await parseJsonBody(request, subscriptionCheckoutBodySchema);
  if ('response' in parsed) return parsed.response;

  return jsonOk(await startSubscriptionCheckout(identity.user.id, parsed.data));
});
