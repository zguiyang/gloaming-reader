import { queryOptions } from '@tanstack/react-query';

import { type HardWordsQuery, type HardWordsResult, hardWordsResultSchema } from '@/shared/reader';

import { apiRequest } from '@/lib/api-request';

export const hardWordsQueryKey = {
  all: ['reader', 'hard-words'] as const,
  part: (partId: string, range: HardWordsQuery) =>
    [...hardWordsQueryKey.all, partId, range.fromParagraph, range.toParagraph] as const,
};

export async function fetchPartHardWords(
  partId: string,
  range: HardWordsQuery,
  init?: { signal?: AbortSignal },
): Promise<HardWordsResult> {
  const params = new URLSearchParams({
    fromParagraph: String(range.fromParagraph),
    toParagraph: String(range.toParagraph),
  });
  return apiRequest(`/api/reader/parts/${encodeURIComponent(partId)}/hard-words?${params}`, {
    signal: init?.signal,
    schema: hardWordsResultSchema,
  });
}

export function partHardWordsQueryOptions(partId: string | null, range: HardWordsQuery | null) {
  return queryOptions({
    queryKey: partId && range ? hardWordsQueryKey.part(partId, range) : [...hardWordsQueryKey.all, 'idle'],
    queryFn: ({ signal }) => fetchPartHardWords(partId!, range!, { signal }),
    enabled: Boolean(partId && range),
    staleTime: 5 * 60_000,
  });
}
