import { z } from 'zod';

import { putWaffoConfigBodySchema } from '@/shared/billing';

import { assertBillingEnabled } from '@/server/domains/billing/guard';
import { discoverWaffoProducts } from '@/server/domains/billing/waffo/discover';
import { jsonOk, parseSearchParams } from '@/server/infra/http/next-json';
import { assertAdmin, getRequestIdentity } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

const waffoProductsQuerySchema = z.object({ storeId: putWaffoConfigBodySchema.shape.storeId });

export const GET = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await getRequestIdentity(request);
  assertAdmin(identity);

  const url = new URL(request.url);
  const parsed = parseSearchParams(url, request, waffoProductsQuerySchema);
  if ('response' in parsed) return parsed.response;

  return jsonOk(await discoverWaffoProducts(parsed.data.storeId));
});
