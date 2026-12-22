import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn(async (_key: string): Promise<string | null> => null);
const set = vi.fn(async (_key: string, _value: string, _mode: string, _ttl: number) => 'OK');

vi.mock('@/server/infra/cache', () => ({
  getRedis: () => ({ get, set }),
}));

vi.mock('@/server/infra/logging/logger', () => ({
  createLogger: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

import {
  contextCacheKey,
  contextCacheTtlSeconds,
  normalizeContextSentence,
  readCachedContext,
  writeCachedContext,
} from '@/server/domains/dictionary/lookup/context-cache';

const payload = { glossZh: '河岸', contextSentenceZh: '我们坐在河岸上。' };

describe('normalizeContextSentence', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeContextSentence('  We sat\n on   the bank. ')).toBe('We sat on the bank.');
  });
});

describe('contextCacheKey', () => {
  it('is stable across word case and sentence whitespace', () => {
    expect(contextCacheKey('Bank', 'We sat on the bank.')).toBe(contextCacheKey(' bank ', 'We  sat on\nthe bank.'));
  });

  it('separates different words and different sentences', () => {
    expect(contextCacheKey('bank', 'We sat on the bank.')).not.toBe(contextCacheKey('banks', 'We sat on the bank.'));
    expect(contextCacheKey('bank', 'We sat on the bank.')).not.toBe(contextCacheKey('bank', 'We walked the bank.'));
  });

  it('is versioned and content-addressed', () => {
    const key = contextCacheKey('bank', 'We sat on the bank.');
    expect(key.startsWith('gloaming:dictionary:context:v1:')).toBe(true);
    expect(key).not.toContain('bank');
  });
});

describe('contextCacheTtlSeconds', () => {
  it('follows the configured days and falls back to 30', () => {
    expect(contextCacheTtlSeconds(7)).toBe(7 * 86400);
    expect(contextCacheTtlSeconds(undefined)).toBe(30 * 86400);
    expect(contextCacheTtlSeconds(0)).toBe(30 * 86400);
  });
});

describe('readCachedContext', () => {
  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue(null);
  });

  it('returns null on a miss', async () => {
    await expect(readCachedContext('k')).resolves.toBeNull();
  });

  it('parses a stored payload', async () => {
    get.mockResolvedValue(JSON.stringify(payload));
    await expect(readCachedContext('k')).resolves.toEqual(payload);
  });

  it('returns null for unreadable or invalid entries', async () => {
    get.mockResolvedValueOnce('not json');
    await expect(readCachedContext('k')).resolves.toBeNull();

    get.mockResolvedValueOnce(JSON.stringify({ glossZh: '河岸' }));
    await expect(readCachedContext('k')).resolves.toBeNull();
  });

  it('never fails a lookup when Redis is down', async () => {
    get.mockRejectedValue(new Error('redis down'));
    await expect(readCachedContext('k')).resolves.toBeNull();
  });
});

describe('writeCachedContext', () => {
  beforeEach(() => {
    set.mockReset();
    set.mockResolvedValue('OK');
  });

  it('stores the payload with an expiry', async () => {
    await writeCachedContext('k', payload, 120);
    expect(set).toHaveBeenCalledWith('k', JSON.stringify(payload), 'EX', 120);
  });

  it('never fails a lookup when Redis is down', async () => {
    set.mockRejectedValue(new Error('redis down'));
    await expect(writeCachedContext('k', payload, 120)).resolves.toBeUndefined();
  });
});
