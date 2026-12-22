import { describe, expect, it } from 'vitest';

import { hardWordsInPlainEnglishText } from '@/server/domains/reading/hard-words/analyze';

describe('hardWordsInPlainEnglishText', () => {
  it('marks rare lemmas above the rank threshold', () => {
    const items = hardWordsInPlainEnglishText('The crystallography was novel.', 0, 100);
    const words = items.map((item) => item.word.toLowerCase());
    expect(words).toContain('crystallography');
    expect(words).not.toContain('the');
  });

  it('skips short tokens and proper nouns', () => {
    const items = hardWordsInPlainEnglishText('I met Alice in May.', 2, 100);
    expect(items.every((item) => item.word.length >= 2)).toBe(true);
    expect(items.map((item) => item.word)).not.toContain('Alice');
  });

  it('returns English-stream offsets', () => {
    const plain = 'zzqxj zzqxj';
    const items = hardWordsInPlainEnglishText(plain, 1, 1);
    const word = items.find((item) => item.word === 'zzqxj');
    expect(word?.paragraphIndex).toBe(1);
    expect(word?.start).toBe(0);
    expect(word?.end).toBe('zzqxj'.length);
  });
});
