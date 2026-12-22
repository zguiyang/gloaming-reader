import { hardWordsQuerySchema, hardWordsResultSchema } from '@/shared/reader';

import { getPartHardWords } from '@/server/domains/reading/hard-words';
import { workReadActorFromIdentity } from '@/server/domains/works/access';
import { jsonOk, parseSearchParams } from '@/server/infra/http/next-json';
import { pathId } from '@/server/infra/http/path-params';
import { requireIdentity } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ partId: string }> };

export const GET = withApiError(async (request: Request, context: Ctx) => {
  const partId = pathId((await context.params).partId, 'partId');
  const identity = await requireIdentity(request);
  const actor = workReadActorFromIdentity(identity.user);

  const url = new URL(request.url);
  const parsed = parseSearchParams(url, request, hardWordsQuerySchema);
  if ('response' in parsed) {
    return parsed.response;
  }

  const data = await getPartHardWords(actor, partId, parsed.data);
  hardWordsResultSchema.parse(data);
  return jsonOk(data);
});
