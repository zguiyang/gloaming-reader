'use client';

import { useQuery } from '@tanstack/react-query';

import { billingUsageStateSchema, type BillingUsageState } from '@/shared/billing';

import { apiRequest } from '@/lib/api-request';

export const usageQueryKey = {
  state: ['billing-usage'] as const,
};

export function useBillingUsageQuery(enabled: boolean) {
  return useQuery({
    queryKey: usageQueryKey.state,
    queryFn: ({ signal }) => getBillingUsage({ signal }),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

export async function getBillingUsage(init?: { signal?: AbortSignal }): Promise<BillingUsageState> {
  return apiRequest('/api/billing/usage', {
    schema: billingUsageStateSchema,
    signal: init?.signal,
  });
}
