import { z } from 'zod';

import {
  billingPlanConfigListSchema,
  subscriptionAdminListSchema,
  subscriptionAdminRowSchema,
  waffoConfigResponseSchema,
  waffoProductDiscoverySchema,
  type BillingPlanConfigList,
  type GrantSubscriptionBody,
  type PutPlanConfigsBody,
  type PutWaffoConfigBody,
  type SubscriptionAdminList,
  type SubscriptionAdminRow,
  type WaffoConfigResponse,
  type WaffoProductDiscovery,
} from '@/shared/billing';

import { apiRequest, formatApiError } from '@/lib/api-request';

export const adminBillingQueryKey = {
  all: ['admin-billing'] as const,
  plans: () => [...adminBillingQueryKey.all, 'plans'] as const,
  waffo: () => [...adminBillingQueryKey.all, 'waffo'] as const,
  products: (storeId: string) => [...adminBillingQueryKey.all, 'products', storeId] as const,
  productsAll: () => [...adminBillingQueryKey.all, 'products'] as const,
  subscriptions: (query: string) => [...adminBillingQueryKey.all, 'subscriptions', query] as const,
};

export async function getWaffoConfig(init?: { signal?: AbortSignal }): Promise<WaffoConfigResponse> {
  return apiRequest('/api/admin/billing/waffo', {
    schema: waffoConfigResponseSchema,
    signal: init?.signal,
  });
}

export async function putWaffoConfig(input: PutWaffoConfigBody): Promise<WaffoConfigResponse> {
  return apiRequest('/api/admin/billing/waffo', {
    method: 'PUT',
    schema: waffoConfigResponseSchema,
    json: input,
  });
}

export async function discoverWaffoProducts(
  storeId: string,
  init?: { signal?: AbortSignal },
): Promise<WaffoProductDiscovery> {
  return apiRequest(`/api/admin/billing/waffo/products?storeId=${encodeURIComponent(storeId)}`, {
    schema: waffoProductDiscoverySchema,
    signal: init?.signal,
  });
}

export async function getPlanConfigs(init?: { signal?: AbortSignal }): Promise<BillingPlanConfigList> {
  return apiRequest('/api/admin/billing/plans', {
    schema: billingPlanConfigListSchema,
    signal: init?.signal,
  });
}

export async function putPlanConfigs(input: PutPlanConfigsBody): Promise<BillingPlanConfigList> {
  return apiRequest('/api/admin/billing/plans', {
    method: 'PUT',
    schema: billingPlanConfigListSchema,
    json: input,
  });
}

export async function listSubscriptions(
  query: string,
  init?: { signal?: AbortSignal },
): Promise<SubscriptionAdminList> {
  const search = query.trim() ? `?query=${encodeURIComponent(query.trim())}` : '';
  return apiRequest(`/api/admin/billing/subscriptions${search}`, {
    schema: subscriptionAdminListSchema,
    signal: init?.signal,
  });
}

export async function grantSubscription(input: GrantSubscriptionBody): Promise<SubscriptionAdminRow> {
  return apiRequest('/api/admin/billing/subscriptions', {
    method: 'POST',
    schema: subscriptionAdminRowSchema,
    json: input,
  });
}

export async function revokeSubscription(id: string): Promise<void> {
  await apiRequest(`/api/admin/billing/subscriptions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: z.undefined(),
  });
}

export function formatAdminBillingApiError(error: unknown): string {
  return formatApiError(error);
}
