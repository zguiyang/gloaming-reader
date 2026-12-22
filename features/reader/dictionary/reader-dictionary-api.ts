'use client';

import { queryOptions, useQuery } from '@tanstack/react-query';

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

export function dictionaryLookupQueryOptions(query: {
  word: string;
  contextSentence?: string;
  workId?: string;
  partId?: string;
}) {
  const cleanWord = query.word.trim();
  const contextSentence = query.contextSentence?.trim() || undefined;
  return queryOptions({
    queryKey: dictionaryQueryKey.lookup(cleanWord, query.workId, query.partId, contextSentence),
    queryFn: ({ signal }) =>
      lookupDictionaryWord(
        {
          word: cleanWord,
          contextSentence,
          workId: query.workId,
          partId: query.partId,
        },
        { signal },
      ),
    enabled: Boolean(cleanWord),
    staleTime: 1000 * 60 * 60, // 1 hour client cache
  });
}

export function useDictionaryLookupQuery(options: {
  word: string | null;
  contextSentence?: string;
  workId?: string;
  partId?: string;
  enabled?: boolean;
}) {
  const cleanWord = options.word?.trim() ?? '';
  const base = dictionaryLookupQueryOptions({
    word: cleanWord,
    contextSentence: options.contextSentence,
    workId: options.workId,
    partId: options.partId,
  });
  return useQuery({
    ...base,
    enabled: Boolean(options.enabled && cleanWord),
  });
}
