import { assertBillingEnabled } from '@/server/domains/billing/guard';
import { cancelUserSubscription } from '@/server/domains/billing/subscriptions';
import { jsonOk } from '@/server/infra/http/next-json';
import { requireIdentity } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

export const runtime = 'nodejs';

export const POST = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await requireIdentity(request);

  return jsonOk(await cancelUserSubscription(identity.user.id));
});
