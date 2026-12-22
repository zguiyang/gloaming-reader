import { createHash } from 'node:crypto';

import { z } from 'zod';

import { getRedis } from '@/server/infra/cache';
import { createLogger } from '@/server/infra/logging/logger';

const logger = createLogger('DictionaryService');

/**
 * Request-scoped context translation produced by AI enrichment — the shape of
 * both the live model output and the cached payload.
 */
export const aiContextOutputSchema = z.object({
  // Optional on purpose: a missing gloss must not discard the sentence translation.
  glossZh: z.string().trim().min(1).max(80).optional(),
  contextSentenceZh: z.string().trim().min(1),
  contextNote: z.string().trim().min(1).optional(),
});

export type AiContextOutput = z.infer<typeof aiContextOutputSchema>;

/** Bump when the context prompt or payload shape changes, to retire old entries. */
const CONTEXT_CACHE_VERSION = 'v1';
const CONTEXT_CACHE_PREFIX = `gloaming:dictionary:context:${CONTEXT_CACHE_VERSION}`;

const DEFAULT_CACHE_TTL_DAYS = 30;

/** Context cache lifetime; follows the admin dictionary cache TTL. */
export function contextCacheTtlSeconds(cacheTtlDays: number | undefined): number {
  return (cacheTtlDays && cacheTtlDays > 0 ? cacheTtlDays : DEFAULT_CACHE_TTL_DAYS) * 86400;
}

export function normalizeContextSentence(sentence: string): string {
  return sentence.trim().replace(/\s+/g, ' ');
}

/**
 * Cache key for one word in one sentence. Deliberately independent of user,
 * work, and position: the same sentence yields the same sense and translation
 * for every reader, so a hit reuses enrichment another reader already paid for.
 */
export function contextCacheKey(word: string, sentence: string): string {
  const digest = createHash('sha256')
    .update(`${word.trim().toLowerCase()}\n${normalizeContextSentence(sentence)}`)
    .digest('hex');
  return `${CONTEXT_CACHE_PREFIX}:${digest}`;
}

export async function readCachedContext(key: string): Promise<AiContextOutput | null> {
  try {
    const raw = await getRedis().get(key);
    if (!raw) {
      return null;
    }
    const parsed = aiContextOutputSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      logger.warn({ key }, 'Dictionary context cache entry failed validation');
      return null;
    }
    return parsed.data;
  } catch (error) {
    // A cache problem must never fail a lookup.
    logger.warn({ err: error, key }, 'Dictionary context cache read failed');
    return null;
  }
}

export async function writeCachedContext(key: string, value: AiContextOutput, ttlSeconds: number): Promise<void> {
  try {
    await getRedis().set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch (error) {
    logger.warn({ err: error, key }, 'Dictionary context cache write failed');
  }
}
