import { WaffoPancake, type CashierLanguage } from '@waffo/pancake-ts';

import type { Locale } from '@/i18n';
import type { BillingCycle, PaidPlanId } from '@/shared/billing';

import { env } from '@/server/infra/config/env';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

type WaffoConfig = {
  merchantId: string;
  privateKey: string;
  storeId: string;
};

let client: WaffoPancake | null = null;

export function isWaffoBillingProvider(): boolean {
  return env.BILLING_ENABLED && env.BILLING_PROVIDER === 'waffo';
}

export function requireWaffoConfig(): WaffoConfig {
  const { WAFFO_MERCHANT_ID, WAFFO_PRIVATE_KEY, WAFFO_STORE_ID } = env;
  if (!WAFFO_MERCHANT_ID || !WAFFO_PRIVATE_KEY || !WAFFO_STORE_ID) {
    throw new AppError(HTTP_STATUS.INTERNAL_ERROR, ERROR_CODES.BILLING.PROVIDER_NOT_CONFIGURED);
  }
  return {
    merchantId: WAFFO_MERCHANT_ID,
    privateKey: WAFFO_PRIVATE_KEY,
    storeId: WAFFO_STORE_ID,
  };
}

export function getWaffoClient(): WaffoPancake {
  if (client) {
    return client;
  }
  const config = requireWaffoConfig();
  client = new WaffoPancake({ merchantId: config.merchantId, privateKey: config.privateKey });
  return client;
}

export function waffoProductId(plan: PaidPlanId, cycle: BillingCycle): string {
  const productIds = {
    pro: { monthly: env.WAFFO_PRODUCT_PRO_MONTHLY, yearly: env.WAFFO_PRODUCT_PRO_YEARLY },
    max: { monthly: env.WAFFO_PRODUCT_MAX_MONTHLY, yearly: env.WAFFO_PRODUCT_MAX_YEARLY },
  } satisfies Record<PaidPlanId, Record<BillingCycle, string | undefined>>;
  const productId = productIds[plan][cycle];
  if (!productId) {
    throw new AppError(HTTP_STATUS.INTERNAL_ERROR, ERROR_CODES.BILLING.PROVIDER_NOT_CONFIGURED);
  }
  return productId;
}

export function toCashierLanguage(locale: Locale): CashierLanguage {
  return locale === 'zh-CN' ? 'zh-Hans' : 'en';
}

export function waffoReturnUrl(planChange: boolean): string {
  const url = new URL('/billing/return', env.FRONTEND_URL);
  if (planChange) {
    url.searchParams.set('change', '1');
  }
  return url.toString();
}

export function currentWaffoMode(): 'test' | 'prod' {
  return env.WAFFO_ENVIRONMENT;
}
