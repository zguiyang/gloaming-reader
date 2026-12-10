'use client';

import { useQuery } from '@tanstack/react-query';

import {
  billingCheckoutResultSchema,
  billingSubscriptionStateSchema,
  type BillingCheckoutResult,
  type BillingSubscriptionState,
  type SubscriptionCheckoutBody,
} from '@/shared/billing';

import { apiRequest } from '@/lib/api-request';

export const pricingQueryKey = {
  subscription: ['billing-subscription'] as const,
};

export function useBillingSubscriptionQuery(enabled: boolean) {
  return useQuery({
    queryKey: pricingQueryKey.subscription,
    queryFn: ({ signal }) => getBillingSubscription({ signal }),
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}

export async function getBillingSubscription(init?: { signal?: AbortSignal }): Promise<BillingSubscriptionState> {
  return apiRequest('/api/billing/subscription', {
    schema: billingSubscriptionStateSchema,
    signal: init?.signal,
  });
}

export async function subscribeToPlan(input: SubscriptionCheckoutBody): Promise<BillingCheckoutResult> {
  return apiRequest('/api/billing/subscription', {
    method: 'POST',
    schema: billingCheckoutResultSchema,
    json: input,
  });
}

export async function cancelSubscription(): Promise<BillingSubscriptionState> {
  return apiRequest('/api/billing/subscription/cancel', {
    method: 'POST',
    schema: billingSubscriptionStateSchema,
  });
}
