import { putPlanConfigsBodySchema } from '@/shared/billing';

import { assertBillingEnabled } from '@/server/domains/billing/guard';
import { getPlanConfigMap, updatePlanConfigs } from '@/server/domains/billing/plan-config';
import { jsonOk, parseJsonBody } from '@/server/infra/http/next-json';
import { assertAdmin, getRequestIdentity } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

export const GET = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await getRequestIdentity(request);
  assertAdmin(identity);

  const map = await getPlanConfigMap();
  return jsonOk({ plans: Object.values(map) });
});

export const PUT = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await getRequestIdentity(request);
  assertAdmin(identity);

  const parsed = await parseJsonBody(request, putPlanConfigsBodySchema);
  if ('response' in parsed) return parsed.response;

  const map = await updatePlanConfigs(parsed.data, identity.user.id);
  return jsonOk({ plans: Object.values(map) });
});
