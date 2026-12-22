import { eq } from 'drizzle-orm';

import { dictionaryEntry as dictionaryEntryTable } from '@/server/db';
import {
  DICTIONARY_PROVIDER_YOUDAO,
  type DictionaryEntry,
  type TestDictionaryBody,
  type TestDictionaryResult,
} from '@/shared/dictionary';

import { getDictionaryConfig, loadConfigRow } from '@/server/domains/dictionary/config/service';
import {
  attachContextForResponse,
  enrichFreshEntryWithAi,
  enrichGenericMeaningsWithAi,
  type LookupContext,
  resolveWorkTitle,
  withStaticRequestContext,
} from '@/server/domains/dictionary/lookup/enrichment';
import {
  persistGenericDictionaryEntry,
  toGenericDictionaryEntry,
} from '@/server/domains/dictionary/lookup/generic-entry';
import { dictionaryLemma } from '@/server/domains/dictionary/lookup/lemma';
import { isTransientDictionaryProviderFailure } from '@/server/domains/dictionary/providers/errors';
import { getDictionaryProvider, youdaoDictionaryProvider } from '@/server/domains/dictionary/providers/registry';
import type { RawProviderResult } from '@/server/domains/dictionary/providers/types';
import type { WorkReadActor } from '@/server/domains/works/access';
import { resolveReadableWorkIdForPart } from '@/server/domains/works/access';
import { getRedis } from '@/server/infra/cache';
import { db } from '@/server/infra/db';
import { decryptApiKey } from '@/server/infra/llm';
import { createLogger } from '@/server/infra/logging/logger';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

const logger = createLogger('DictionaryService');

function wordCacheKey(word: string): string {
  return `gloaming:dictionary:word:${encodeURIComponent(word.trim().toLowerCase())}`;
}

export type LookupWordOptions = {
  actor: WorkReadActor;
  word: string;
  contextSentence?: string;
  workId?: string;
  partId?: string;
  bypassCache?: boolean;
};

async function resolveLookupWorkContext(
  actor: WorkReadActor,
  options: Pick<LookupWordOptions, 'workId' | 'partId'>,
): Promise<{ workId?: string; workTitle?: string }> {
  let workId = options.workId;
  if (!workId && options.partId) {
    workId = await resolveReadableWorkIdForPart(actor, options.partId);
  }
  const workTitle = await resolveWorkTitle(actor, workId);
  if (!workTitle) {
    return {};
  }
  return { workId, workTitle };
}

export async function lookupWord(options: LookupWordOptions): Promise<DictionaryEntry | null> {
  const entry = await lookupWordOnce(options);
  if (entry) {
    return entry;
  }

  // An inflected surface form ("banks", "ran") often misses in the provider.
  // Retry once with its lemma so the reader still gets a sense for the word it
  // saw; one hop only, so no lemma chain can loop.
  const lemma = dictionaryLemma(options.word);
  if (!lemma) {
    return null;
  }
  return lookupWordOnce({ ...options, word: lemma });
}

async function lookupWordOnce(options: LookupWordOptions): Promise<DictionaryEntry | null> {
  const cleanWord = options.word.trim().toLowerCase();
  if (!cleanWord) {
    return null;
  }

  const config = await getDictionaryConfig();
  if (!config.isEnabled && !options.bypassCache) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.DICTIONARY.QUERY_DISABLED);
  }

  const cacheKey = wordCacheKey(cleanWord);
  const cacheTtlSeconds = (config.cacheTtlDays || 30) * 86400;
  const hasContext = Boolean(options.contextSentence?.trim());

  let cachedGeneric: DictionaryEntry | null = null;

  // L1/L2: shared caches hold generic entries only. Always strip historical contextExamples.
  if (!options.bypassCache) {
    try {
      const raw = await getRedis().get(cacheKey);
      if (raw) {
        const entry = toGenericDictionaryEntry(JSON.parse(raw) as DictionaryEntry);
        cachedGeneric = { ...entry, fromCache: true };
      }
    } catch (err) {
      logger.warn({ err, word: cleanWord }, 'Redis dictionary cache read failed');
    }

    if (!cachedGeneric) {
      try {
        const [dbEntry] = await db
          .select()
          .from(dictionaryEntryTable)
          .where(eq(dictionaryEntryTable.word, cleanWord))
          .limit(1);

        if (dbEntry) {
          const entry = toGenericDictionaryEntry({
            id: dbEntry.id,
            word: dbEntry.word,
            phonetics: dbEntry.phonetics,
            meanings: dbEntry.meanings,
            // Drop any legacy contextExamples before promoting to Redis or returning.
            contextExamples: undefined,
            source: dbEntry.source,
            fromCache: true,
            createdAt: dbEntry.createdAt.toISOString(),
            updatedAt: dbEntry.updatedAt.toISOString(),
          });
          cachedGeneric = entry;

          try {
            await getRedis().set(cacheKey, JSON.stringify(entry), 'EX', cacheTtlSeconds);
          } catch (err) {
            logger.warn({ err, word: cleanWord }, 'Redis dictionary cache write failed');
          }
        }
      } catch (err) {
        logger.warn({ err, word: cleanWord }, 'Database dictionary lookup failed');
      }
    }
  }

  if (cachedGeneric) {
    if (!hasContext) {
      return cachedGeneric;
    }
    // Context is request-scoped: build on top of the shared generic entry without writing back.
    const withContext = await attachContextForResponse(options.actor, cachedGeneric, options, config);
    return { ...withContext, fromCache: true };
  }

  // L3: External Provider Lookup
  const provider = getDictionaryProvider(config.provider);
  let apiKeyDecrypted: string | null = null;
  const row = await loadConfigRow();
  if (row?.apiKeyCiphertext) {
    try {
      apiKeyDecrypted = decryptApiKey(row.apiKeyCiphertext);
    } catch {
      apiKeyDecrypted = null;
    }
  }

  let providerResult: RawProviderResult | null = null;
  try {
    providerResult = await provider.lookup(cleanWord, {
      customEndpoint: config.customEndpoint,
      apiKey: apiKeyDecrypted,
      timeoutMs: config.timeoutMs,
    });
  } catch (providerError) {
    const shouldTryFallback =
      config.provider !== DICTIONARY_PROVIDER_YOUDAO && isTransientDictionaryProviderFailure(providerError);

    if (!shouldTryFallback) {
      logger.warn(
        { err: providerError, provider: config.provider, word: cleanWord },
        'Primary dictionary provider failed; not attempting fallback',
      );
      throw providerError;
    }

    logger.warn(
      { err: providerError, provider: config.provider, word: cleanWord },
      'Primary dictionary provider failed; trying fallback provider',
    );
    try {
      providerResult = await youdaoDictionaryProvider.lookup(cleanWord, {
        timeoutMs: config.timeoutMs,
      });
    } catch (fallbackError) {
      logger.error({ err: fallbackError, word: cleanWord }, 'Fallback dictionary provider also failed');
      throw providerError;
    }
  }

  if (!providerResult) {
    return null;
  }

  const baseGeneric = toGenericDictionaryEntry(providerResult.entry);
  let genericToPersist = baseGeneric;
  let responseEntry = baseGeneric;

  const workContext = hasContext ? await resolveLookupWorkContext(options.actor, options) : {};
  const lookupContext: LookupContext | undefined = hasContext
    ? {
        sentence: options.contextSentence,
        workId: workContext.workId,
        partId: workContext.workTitle ? options.partId : undefined,
        workTitle: workContext.workTitle,
      }
    : undefined;

  // L4: AI Enrichment (if enabled). Context examples stay on the response only.
  if (config.enableAiEnrichment) {
    if (hasContext) {
      const enriched = await enrichFreshEntryWithAi(baseGeneric, options.actor, lookupContext, cacheTtlSeconds);
      genericToPersist = enriched.generic;
      responseEntry = enriched.response;
    } else {
      genericToPersist = await enrichGenericMeaningsWithAi(baseGeneric, options.actor);
      responseEntry = genericToPersist;
    }
  } else if (hasContext && lookupContext) {
    responseEntry = withStaticRequestContext(baseGeneric, lookupContext);
  }

  await persistGenericDictionaryEntry({
    cleanWord,
    genericEntry: genericToPersist,
    providerResult,
    providerId: config.provider,
    cacheKey,
    cacheTtlSeconds,
  });

  return responseEntry;
}

export async function testDictionary(actor: WorkReadActor, body: TestDictionaryBody): Promise<TestDictionaryResult> {
  const started = Date.now();
  const config = await getDictionaryConfig();

  const entry = await lookupWord({
    actor,
    word: body.word,
    contextSentence: body.contextSentence,
    workId: body.workId,
    partId: body.partId,
    bypassCache: true,
  });

  if (!entry) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, ERROR_CODES.NOT_FOUND.WORD_DEFINITION, { word: body.word });
  }

  return {
    ok: true,
    latencyMs: Date.now() - started,
    provider: config.provider,
    entry,
  };
}
