import * as assetScanService from '@/server/domains/assets/scan/service';
import { jsonOk } from '@/server/infra/http/next-json';
import { requireAdmin } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

export const POST = withApiError(async (request: Request) => {
  await requireAdmin(request);
  const report = await assetScanService.scanAssets();
  return jsonOk(report);
});
