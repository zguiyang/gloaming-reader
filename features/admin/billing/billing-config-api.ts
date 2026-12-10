import { z } from 'zod';

import {
  billingPlanConfigListSchema,
  subscriptionAdminListSchema,
  subscriptionAdminRowSchema,
  type BillingPlanConfigList,
  type GrantSubscriptionBody,
  type PutPlanConfigsBody,
  type SubscriptionAdminList,
  type SubscriptionAdminRow,
} from '@/shared/billing';

import { apiRequest, formatApiError } from '@/lib/api-request';

export const adminBillingQueryKey = {
  all: ['admin-billing'] as const,
  plans: () => [...adminBillingQueryKey.all, 'plans'] as const,
  subscriptions: (query: string) => [...adminBillingQueryKey.all, 'subscriptions', query] as const,
};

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
