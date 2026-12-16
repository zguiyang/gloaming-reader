import { jsonOk } from '@/server/infra/http/next-json';
import { requireAdmin } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

export const GET = withApiError(async (request: Request) => {
  const identity = await requireAdmin(request);
  const role = (identity.user as { role?: string }).role;
  return jsonOk({ role });
});
