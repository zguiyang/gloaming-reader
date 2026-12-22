import { describe, expect, it } from 'vitest';

import { dictionaryLemma } from '@/server/domains/dictionary/lookup/lemma';

describe('dictionaryLemma', () => {
  it('reduces inflected forms to their lemma', () => {
    expect(dictionaryLemma('banks')).toBe('bank');
    expect(dictionaryLemma('ran')).toBe('run');
    expect(dictionaryLemma('mice')).toBe('mouse');
    expect(dictionaryLemma('carried')).toBe('carry');
  });

  it('is case-insensitive', () => {
    expect(dictionaryLemma('Banks')).toBe('bank');
  });

  it('returns null for a base form, empty input, and multi-token input', () => {
    expect(dictionaryLemma('bank')).toBeNull();
    expect(dictionaryLemma('  ')).toBeNull();
    expect(dictionaryLemma("don't")).toBeNull();
    expect(dictionaryLemma('the willows')).toBeNull();
  });
});
