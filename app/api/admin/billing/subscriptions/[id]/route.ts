import { assertBillingEnabled } from '@/server/domains/billing/guard';
import { revokeSubscription } from '@/server/domains/billing/subscriptions';
import { pathId } from '@/server/infra/http/path-params';
import { assertAdmin, getRequestIdentity } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';
import { HTTP_STATUS } from '@/server/shared/constants';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = withApiError(async (request: Request, context: Ctx) => {
  assertBillingEnabled();
  const identity = await getRequestIdentity(request);
  assertAdmin(identity);

  const id = pathId((await context.params).id, 'id');
  await revokeSubscription(id);
  return new Response(null, { status: HTTP_STATUS.NO_CONTENT });
});
