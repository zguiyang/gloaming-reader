import { WaffoPancake, type CashierLanguage } from '@waffo/pancake-ts';

import type { Locale } from '@/i18n';
import type { BillingCycle, PaidPlanId } from '@/shared/billing';

import { env } from '@/server/infra/config/env';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';
import { getWaffoConfig } from './config.ts';

type WaffoCredentials = {
  merchantId: string;
  privateKey: string;
};

let client: WaffoPancake | null = null;

export function requireWaffoConfig(): WaffoCredentials {
  const { WAFFO_MERCHANT_ID, WAFFO_PRIVATE_KEY } = env;
  if (!WAFFO_MERCHANT_ID || !WAFFO_PRIVATE_KEY) {
    throw new AppError(HTTP_STATUS.INTERNAL_ERROR, ERROR_CODES.BILLING.PROVIDER_NOT_CONFIGURED);
  }
  return {
    merchantId: WAFFO_MERCHANT_ID,
    privateKey: WAFFO_PRIVATE_KEY,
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

export async function requireWaffoStoreId(): Promise<string> {
  const config = await getWaffoConfig();
  if (!config) {
    throw new AppError(HTTP_STATUS.INTERNAL_ERROR, ERROR_CODES.BILLING.PROVIDER_NOT_CONFIGURED);
  }
  return config.storeId;
}

export async function waffoProductId(plan: PaidPlanId, cycle: BillingCycle): Promise<string> {
  const config = await getWaffoConfig();
  const productId =
    config == null
      ? undefined
      : plan === 'pro'
        ? cycle === 'monthly'
          ? config.productProMonthly
          : config.productProYearly
        : cycle === 'monthly'
          ? config.productMaxMonthly
          : config.productMaxYearly;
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
