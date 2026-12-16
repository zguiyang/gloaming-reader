import { putDictionaryConfigBodySchema } from '@/shared/dictionary';

import { getDictionaryConfig, putDictionaryConfig } from '@/server/domains/dictionary/config/service';
import { jsonOk, parseJsonBody } from '@/server/infra/http/next-json';
import { requireAdmin } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

export const GET = withApiError(async (request: Request) => {
  await requireAdmin(request);
  return jsonOk(await getDictionaryConfig());
});

export const PUT = withApiError(async (request: Request) => {
  await requireAdmin(request);

  const parsed = await parseJsonBody(request, putDictionaryConfigBodySchema);
  if ('response' in parsed) return parsed.response;

  return jsonOk(await putDictionaryConfig(parsed.data));
});
