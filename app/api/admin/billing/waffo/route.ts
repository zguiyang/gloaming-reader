import { putWaffoConfigBodySchema } from '@/shared/billing';

import { assertBillingEnabled } from '@/server/domains/billing/guard';
import { getWaffoConfig, updateWaffoConfig } from '@/server/domains/billing/waffo/config';
import { jsonOk, parseJsonBody } from '@/server/infra/http/next-json';
import { assertAdmin, getRequestIdentity } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

export const GET = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await getRequestIdentity(request);
  assertAdmin(identity);

  return jsonOk({ config: await getWaffoConfig() });
});

export const PUT = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await getRequestIdentity(request);
  assertAdmin(identity);

  const parsed = await parseJsonBody(request, putWaffoConfigBodySchema);
  if ('response' in parsed) return parsed.response;

  return jsonOk({ config: await updateWaffoConfig(parsed.data, identity.user.id) });
});
