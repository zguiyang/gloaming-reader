import { createHash } from 'node:crypto';

import { eq } from 'drizzle-orm';

import { readingWork as readingWorkTable } from '@/server/db';
import { type HardWordsQuery, type HardWordsResult } from '@/shared/reader';

import { getDictionaryConfig } from '@/server/domains/dictionary/config/service';
import { analyzePartHardWords, resolveHardWordRankThreshold } from '@/server/domains/reading/hard-words/analyze';
import type { WorkReadActor } from '@/server/domains/works/access';
import { requireReadablePart } from '@/server/domains/works/access';
import { reindexLeafParagraphOrdinals } from '@/server/domains/works/content';
import { getRedis } from '@/server/infra/cache';
import { db } from '@/server/infra/db';
import { createLogger } from '@/server/infra/logging/logger';

const logger = createLogger('HardWordsService');

const CACHE_VERSION = 'v1';
const CACHE_TTL_SECONDS = 7 * 86_400;

function bodyFingerprint(body: string): string {
  return createHash('sha256').update(body).digest('hex').slice(0, 16);
}

function cacheKey(partId: string, fingerprint: string, range: HardWordsQuery, rankThreshold: number): string {
  return `gloaming:reader:hard-words:${CACHE_VERSION}:${partId}:${fingerprint}:${range.fromParagraph}:${range.toParagraph}:${rankThreshold}`;
}

async function suggestedVocabSizeForWork(workId: string): Promise<number | null> {
  const [row] = await db
    .select({ suggestedVocabSize: readingWorkTable.suggestedVocabSize })
    .from(readingWorkTable)
    .where(eq(readingWorkTable.id, workId))
    .limit(1);
  return row?.suggestedVocabSize ?? null;
}

export async function getPartHardWords(
  actor: WorkReadActor,
  partId: string,
  range: HardWordsQuery,
): Promise<HardWordsResult> {
  const dictionaryConfig = await getDictionaryConfig();
  if (!dictionaryConfig.isEnabled) {
    return { items: [], cached: false, disabled: true };
  }

  const access = await requireReadablePart(actor, partId);
  const body = reindexLeafParagraphOrdinals(access.body);
  const rankThreshold = resolveHardWordRankThreshold(await suggestedVocabSizeForWork(access.workId));
  const fingerprint = bodyFingerprint(body);
  const key = cacheKey(partId, fingerprint, range, rankThreshold);

  try {
    const cached = await getRedis().get(key);
    if (cached) {
      const parsed = JSON.parse(cached) as HardWordsResult;
      return { ...parsed, cached: true };
    }
  } catch (err) {
    logger.warn({ err, partId }, 'Redis hard-words cache read failed');
  }

  const items = analyzePartHardWords(body, range, rankThreshold);
  const result: HardWordsResult = { items, cached: false };

  try {
    await getRedis().set(key, JSON.stringify(result), 'EX', CACHE_TTL_SECONDS);
  } catch (err) {
    logger.warn({ err, partId }, 'Redis hard-words cache write failed');
  }

  return result;
}
