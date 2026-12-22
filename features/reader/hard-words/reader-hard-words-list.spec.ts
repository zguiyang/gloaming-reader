import { describe, expect, it } from 'vitest';

import { dedupeHardWordsByLemma } from '@/features/reader/hard-words/reader-hard-words-list';

describe('dedupeHardWordsByLemma', () => {
  it('keeps the first hit per lemma in reading order', () => {
    const entries = dedupeHardWordsByLemma([
      { word: 'banks', lemma: 'bank', paragraphIndex: 1, start: 4, end: 9 },
      { word: 'bank', lemma: 'bank', paragraphIndex: 2, start: 0, end: 4 },
      { word: 'steep', lemma: 'steep', paragraphIndex: 1, start: 15, end: 20 },
    ]);
    expect(entries.map((e) => e.lemma)).toEqual(['bank', 'steep']);
    expect(entries[0]?.word).toBe('banks');
    expect(entries[0]?.anchor.paragraphIndex).toBe(1);
  });
});
