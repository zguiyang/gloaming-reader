import { describe, expect, it } from 'vitest';

import { wordSpanAt } from '@/features/reader/reader-word-tap';

describe('wordSpanAt', () => {
  const text = 'There is a path through the willows';

  it('expands from a caret inside a word', () => {
    expect(wordSpanAt(text, 18)).toEqual({ start: 16, end: 23 });
    expect(text.slice(16, 23)).toBe('through');
  });

  it('resolves a caret on either edge of a word', () => {
    expect(wordSpanAt(text, 16)).toEqual({ start: 16, end: 23 });
    expect(wordSpanAt(text, 23)).toEqual({ start: 16, end: 23 });
  });

  it('falls back to the character before the caret', () => {
    expect(wordSpanAt('one, two', 3)).toEqual({ start: 0, end: 3 });
  });

  it('returns null when neither side of the caret is a word character', () => {
    expect(wordSpanAt('one, two', 4)).toBeNull();
    expect(wordSpanAt('   ', 1)).toBeNull();
    expect(wordSpanAt('42', 1)).toBeNull();
  });

  it('rejects single letters and out-of-range offsets', () => {
    expect(wordSpanAt(text, 9)).toBeNull();
    expect(wordSpanAt('I am here', 0)).toBeNull();
    expect(wordSpanAt(text, -1)).toBeNull();
    expect(wordSpanAt(text, text.length + 1)).toBeNull();
  });

  it('keeps inner apostrophes and drops wrapping ones', () => {
    expect(wordSpanAt("we don't know", 4)).toEqual({ start: 3, end: 8 });
    expect(wordSpanAt("dogs' bones", 1)).toEqual({ start: 0, end: 4 });
    expect(wordSpanAt("'tis fine", 2)).toEqual({ start: 1, end: 4 });
  });

  it('stops at hyphens and digits', () => {
    expect(wordSpanAt('jungle-up near 42', 2)).toEqual({ start: 0, end: 6 });
    expect(wordSpanAt('jungle-up near 42', 8)).toEqual({ start: 7, end: 9 });
  });
});
