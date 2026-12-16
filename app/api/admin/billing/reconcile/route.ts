import { assertBillingEnabled } from '@/server/domains/billing/guard';
import { reconcileWaffoSubscriptions } from '@/server/domains/billing/waffo/reconcile';
import { jsonOk } from '@/server/infra/http/next-json';
import { enforceUserRateLimit } from '@/server/infra/http/next-rate-limit';
import { requireAdmin } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

export const runtime = 'nodejs';

/** Manual billing reconciliation pass (the worker also runs one daily). */
export const POST = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await requireAdmin(request);
  const limited = await enforceUserRateLimit(request, 'outboundProbe', identity.user.id);
  if (limited) return limited;

  return jsonOk(await reconcileWaffoSubscriptions());
});
