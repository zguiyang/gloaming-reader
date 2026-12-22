import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DictionaryEntry } from '@/shared/dictionary';

const store = new Map<string, string>();
const get = vi.fn(async (key: string): Promise<string | null> => store.get(key) ?? null);
const set = vi.fn(async (key: string, value: string, _mode: string, _ttl: number) => {
  store.set(key, value);
  return 'OK';
});

const invokeAi = vi.fn(async (_options: unknown) => ({ content: '{}' }));
const enforceAiDailyQuota = vi.fn(async (_userId: string) => undefined);
const resolveAiSpendScope = vi.fn(async (_userId: string, _purpose: string) => 'instance');

vi.mock('@/server/infra/cache', () => ({
  getRedis: () => ({ get, set }),
}));

vi.mock('@/server/domains/ai', () => ({
  invokeAi: (options: unknown) => invokeAi(options),
}));

vi.mock('@/server/domains/billing/quota', () => ({
  enforceAiDailyQuota: (userId: string) => enforceAiDailyQuota(userId),
}));

vi.mock('@/server/domains/provider-scope', () => ({
  resolveAiSpendScope: (userId: string, purpose: string) => resolveAiSpendScope(userId, purpose),
}));

vi.mock('@/server/domains/works/access', () => ({
  resolveReadableWorkIdForPart: vi.fn(async () => 'work-1'),
  resolveReadableWorkTitle: vi.fn(async () => 'Book Title'),
}));

vi.mock('@/server/infra/logging/logger', () => ({
  createLogger: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

// The real module imports the database; this keeps the spec free of any DB env.
vi.mock('@/server/domains/dictionary/lookup/generic-entry', () => ({
  toGenericDictionaryEntry: (entry: DictionaryEntry) => {
    const { contextExamples: _ignored, ...rest } = entry;
    return { ...rest, contextExamples: undefined };
  },
}));

import { attachContextForResponse } from '@/server/domains/dictionary/lookup/enrichment';
import { AppError } from '@/server/shared/errors/app-error';
import type { WorkReadActor } from '@/server/domains/works/access';
import type { DictionaryConfigView } from '@/shared/dictionary';

const entry: DictionaryEntry = {
  word: 'bank',
  phonetics: [],
  meanings: [{ partOfSpeech: 'n.', definitions: [{ definition: 'a financial institution' }] }],
};

const config: DictionaryConfigView = {
  configured: true,
  provider: 'youdao',
  isEnabled: true,
  enableAiEnrichment: true,
  customEndpoint: null,
  apiKeySet: true,
  apiKeyMasked: null,
  timeoutMs: 5000,
  cacheTtlDays: 30,
  updatedAt: null,
};

const actorA: WorkReadActor = { userId: 'user-a', role: 'user' };
const actorB: WorkReadActor = { userId: 'user-b', role: 'user' };

const SENTENCE = 'We sat on the bank.';
const AI_OUTPUT = { glossZh: '河岸', contextSentenceZh: '我们坐在河岸上。' };

function aiReturns(output: unknown) {
  invokeAi.mockResolvedValueOnce({ content: JSON.stringify(output) });
}

describe('attachContextForResponse context cache', () => {
  beforeEach(() => {
    store.clear();
    get.mockClear();
    set.mockClear();
    invokeAi.mockClear();
    enforceAiDailyQuota.mockClear();
    get.mockImplementation(async (key: string) => store.get(key) ?? null);
    invokeAi.mockResolvedValue({ content: '{}' });
    enforceAiDailyQuota.mockResolvedValue(undefined);
  });

  it('calls the model once on a miss and stores the result', async () => {
    aiReturns(AI_OUTPUT);

    const result = await attachContextForResponse(
      actorA,
      entry,
      { contextSentence: SENTENCE, workId: 'work-1' },
      config,
    );

    expect(invokeAi).toHaveBeenCalledTimes(1);
    expect(enforceAiDailyQuota).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith(
      expect.stringContaining('gloaming:dictionary:context:v1:'),
      JSON.stringify(AI_OUTPUT),
      'EX',
      30 * 86400,
    );
    expect(result.contextExamples?.[0]).toMatchObject({
      sentence: SENTENCE,
      sentenceZh: AI_OUTPUT.contextSentenceZh,
      glossZh: AI_OUTPUT.glossZh,
      workId: 'work-1',
    });
  });

  it('reuses the stored sense for another reader in another work', async () => {
    aiReturns(AI_OUTPUT);
    await attachContextForResponse(actorA, entry, { contextSentence: SENTENCE, workId: 'work-1' }, config);

    const second = await attachContextForResponse(
      actorB,
      entry,
      { contextSentence: SENTENCE, workId: 'work-2' },
      config,
    );

    expect(invokeAi).toHaveBeenCalledTimes(1);
    expect(enforceAiDailyQuota).toHaveBeenCalledTimes(1);
    expect(second.contextExamples?.[0]).toMatchObject({ glossZh: AI_OUTPUT.glossZh, workId: 'work-2' });
  });

  it('serves a hit without spending quota', async () => {
    aiReturns(AI_OUTPUT);
    await attachContextForResponse(actorA, entry, { contextSentence: SENTENCE, workId: 'work-1' }, config);
    invokeAi.mockClear();
    enforceAiDailyQuota.mockClear();

    const second = await attachContextForResponse(
      actorA,
      entry,
      { contextSentence: SENTENCE, workId: 'work-1' },
      config,
    );

    expect(invokeAi).not.toHaveBeenCalled();
    expect(enforceAiDailyQuota).not.toHaveBeenCalled();
    expect(second.contextExamples?.[0]?.glossZh).toBe(AI_OUTPUT.glossZh);
  });

  it('does not cache a failed enrichment', async () => {
    invokeAi.mockRejectedValueOnce(new Error('gateway down'));

    const result = await attachContextForResponse(
      actorA,
      entry,
      { contextSentence: SENTENCE, workId: 'work-1' },
      config,
    );

    expect(result.contextExamples?.[0]).toMatchObject({ sentence: SENTENCE });
    expect(result.contextExamples?.[0]?.glossZh).toBeUndefined();
    expect(set).not.toHaveBeenCalled();
  });

  it('propagates quota rejections without caching', async () => {
    enforceAiDailyQuota.mockRejectedValueOnce(new AppError(429, 'quota.exceeded'));

    await expect(
      attachContextForResponse(actorA, entry, { contextSentence: SENTENCE, workId: 'work-1' }, config),
    ).rejects.toBeInstanceOf(AppError);
    expect(set).not.toHaveBeenCalled();
  });

  it('still enriches when the cache read fails', async () => {
    get.mockRejectedValueOnce(new Error('redis down'));
    aiReturns(AI_OUTPUT);

    const result = await attachContextForResponse(
      actorA,
      entry,
      { contextSentence: SENTENCE, workId: 'work-1' },
      config,
    );

    expect(invokeAi).toHaveBeenCalledTimes(1);
    expect(result.contextExamples?.[0]?.glossZh).toBe(AI_OUTPUT.glossZh);
  });

  it('skips the model and the cache when AI enrichment is disabled', async () => {
    const result = await attachContextForResponse(
      actorA,
      entry,
      { contextSentence: SENTENCE, workId: 'work-1' },
      { ...config, enableAiEnrichment: false },
    );

    expect(invokeAi).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(result.contextExamples?.[0]).toMatchObject({ sentence: SENTENCE });
    expect(result.contextExamples?.[0]?.glossZh).toBeUndefined();
  });
});
