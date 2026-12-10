import { assertBillingEnabled } from '@/server/domains/billing/guard';
import { handleWaffoWebhook } from '@/server/domains/billing/waffo/webhooks';
import { env } from '@/server/infra/config/env';
import { createLogger } from '@/server/infra/logging/logger';
import { withApiError } from '@/server/infra/http/next-route';

export const dynamic = 'force-dynamic';

export const runtime = 'nodejs';

const webhookLogger = createLogger('WaffoWebhookRoute');

export const POST = withApiError(async (request: Request) => {
  assertBillingEnabled();
  if (env.BILLING_PROVIDER !== 'waffo') {
    return Response.json({ error: 'billing provider unavailable' }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get('x-waffo-signature');

  try {
    const result = await handleWaffoWebhook(rawBody, signature);
    if (result.status === 'invalid_signature') {
      return Response.json({ error: 'invalid signature' }, { status: 401 });
    }
    if (result.status === 'wrong_target') {
      return Response.json({ error: 'wrong target' }, { status: 403 });
    }
    return Response.json({ received: true });
  } catch (error) {
    webhookLogger.error(
      {
        errorName: error instanceof Error ? error.name : 'unknown',
        errorCode:
          error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
            ? error.code
            : undefined,
      },
      'Waffo webhook processing failed',
    );
    return Response.json({ error: 'temporarily unavailable' }, { status: 503 });
  }
});
