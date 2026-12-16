import { jsonOk } from '@/server/infra/http/next-json';
import { requireAdmin } from '@/server/infra/http/next-session';
import { enqueuePing } from '@/server/infra/queue';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

export const POST = withApiError(async (request: Request) => {
  await requireAdmin(request);
  const id = await enqueuePing();
  return jsonOk({ id });
});
