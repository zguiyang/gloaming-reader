import { assertBillingEnabled } from '@/server/domains/billing/guard';
import { createBillingPortalUrl } from '@/server/domains/billing/subscriptions';
import { enforceUserRateLimit } from '@/server/infra/http/next-rate-limit';
import { requireIdentity } from '@/server/infra/http/next-session';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

export const runtime = 'nodejs';

export const GET = withApiError(async (request: Request) => {
  assertBillingEnabled();
  const identity = await requireIdentity(request);
  const limited = await enforceUserRateLimit(request, 'billingPortal', identity.user.id);
  if (limited) return limited;
  const portalUrl = await createBillingPortalUrl(identity.user.id);

  // The portal URL is a bearer credential: never cache, refer, or log it.
  return new Response(null, {
    status: 302,
    headers: {
      Location: portalUrl,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
});
