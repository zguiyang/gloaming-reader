import { grantSubscriptionBodySchema } from '@/shared/billing';

import { assertBillingEnabled } from '@/server/domains/billing/guard';
import { grantSubscription, listSubscriptions } from '@/server/domains/billing/subscriptions';
import { jsonOk, parseJsonBody } from '@/server/infra/http/next-json';
import { assertAdmin, getRequestIdentity } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';
import { HTTP_STATUS } from '@/server/shared/constants';

export const dynamic = 'force-dynamic';

export const GET = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await getRequestIdentity(request);
  assertAdmin(identity);

  const query = new URL(request.url).searchParams.get('query')?.trim();
  return jsonOk(await listSubscriptions(query || undefined));
});

export const POST = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await getRequestIdentity(request);
  assertAdmin(identity);

  const parsed = await parseJsonBody(request, grantSubscriptionBodySchema);
  if ('response' in parsed) return parsed.response;

  return jsonOk(await grantSubscription(parsed.data), { status: HTTP_STATUS.CREATED });
});
