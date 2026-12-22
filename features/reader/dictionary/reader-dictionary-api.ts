'use client';

import { useQuery } from '@tanstack/react-query';

import { type DictionaryEntry, type LookupDictionaryQuery, lookupDictionaryResultSchema } from '@/shared/dictionary';

import { apiRequest, ApiRequestError } from '@/lib/api-request';

const WORD_DEFINITION_NOT_FOUND_CODE = 'api.errors.notFound.wordDefinition';

export const dictionaryQueryKey = {
  all: ['dictionary'] as const,
  lookup: (word: string, workId?: string, partId?: string, contextSentence?: string) =>
    [
      ...dictionaryQueryKey.all,
      'lookup',
      word.trim().toLowerCase(),
      workId ?? '',
      partId ?? '',
      contextSentence?.trim() ?? '',
    ] as const,
};

export async function lookupDictionaryWord(
  query: LookupDictionaryQuery,
  init?: { signal?: AbortSignal },
): Promise<DictionaryEntry | null> {
  const cleanWord = query.word.trim();
  if (!cleanWord) return null;

  const params = new URLSearchParams({ word: cleanWord });
  if (query.contextSentence?.trim()) {
    params.set('contextSentence', query.contextSentence.trim());
  }
  if (query.workId) {
    params.set('workId', query.workId);
  }
  if (query.partId) {
    params.set('partId', query.partId);
  }

  try {
    const data = await apiRequest(`/api/dictionary/lookup?${params.toString()}`, {
      schema: lookupDictionaryResultSchema,
      signal: init?.signal,
    });
    return data.entry;
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404 && error.code === WORD_DEFINITION_NOT_FOUND_CODE) {
      return null;
    }
    throw error;
  }
}

export function useDictionaryLookupQuery(options: {
  word: string | null;
  contextSentence?: string;
  workId?: string;
  partId?: string;
  enabled?: boolean;
}) {
  const cleanWord = options.word?.trim() ?? '';
  const contextSentence = options.contextSentence?.trim() || undefined;
  return useQuery({
    queryKey: dictionaryQueryKey.lookup(cleanWord, options.workId, options.partId, contextSentence),
    queryFn: ({ signal }) =>
      lookupDictionaryWord(
        {
          word: cleanWord,
          contextSentence,
          workId: options.workId,
          partId: options.partId,
        },
        { signal },
      ),
    enabled: Boolean(options.enabled && cleanWord),
    staleTime: 1000 * 60 * 60, // 1 hour client cache
  });
}
