import { describe, expect, it } from 'vitest';

import type { DictionaryEntry } from '@/shared/dictionary';

import {
  buildInlineGlossSpecs,
  type InlineGlossRequest,
  inlineGlossKey,
  normalizeInlineGlossText,
  pickInlineGloss,
} from '@/features/content/inline-gloss';

function entry(overrides: Partial<DictionaryEntry> = {}): DictionaryEntry {
  return {
    word: 'bank',
    phonetics: [],
    meanings: [
      {
        partOfSpeech: 'n.',
        definitions: [{ definition: 'financial institution', definitionZh: '银行；河岸' }],
      },
    ],
    ...overrides,
  };
}

describe('inlineGlossKey', () => {
  it('keys a gloss by paragraph and character range', () => {
    expect(inlineGlossKey({ paragraphIndex: 2, start: 10, end: 14 })).toBe('2:10:14');
  });
});

describe('normalizeInlineGlossText', () => {
  it('keeps only the first sense before a semicolon', () => {
    expect(normalizeInlineGlossText('银行；河岸')).toBe('银行');
    expect(normalizeInlineGlossText('银行; 河岸')).toBe('银行');
  });

  it('keeps only the first non-empty line', () => {
    expect(normalizeInlineGlossText('\n 治理；管理\nv. 统治')).toBe('治理');
  });

  it('strips wrapping dashes, colons, and trailing punctuation', () => {
    expect(normalizeInlineGlossText('  - 银行。 ')).toBe('银行');
  });

  it('returns null for empty input', () => {
    expect(normalizeInlineGlossText('')).toBeNull();
    expect(normalizeInlineGlossText('   \n ')).toBeNull();
    expect(normalizeInlineGlossText(undefined)).toBeNull();
    expect(normalizeInlineGlossText(null)).toBeNull();
  });
});

describe('pickInlineGloss', () => {
  it('prefers the request-scoped contextual gloss', () => {
    const value = entry({
      contextExamples: [{ sentence: 'We sat on the bank.', sentenceZh: '我们坐在河岸上。', glossZh: '河岸' }],
    });
    expect(pickInlineGloss(value, 'bank')).toBe('河岸');
  });

  it('normalizes the contextual gloss to a single sense', () => {
    const value = entry({
      contextExamples: [{ sentence: 'We sat on the bank.', glossZh: '河岸；堤岸' }],
    });
    expect(pickInlineGloss(value, 'bank')).toBe('河岸');
  });

  it('falls back to the first Chinese definition when no contextual gloss exists', () => {
    expect(pickInlineGloss(entry(), 'bank')).toBe('银行');
  });

  it('rejects a gloss that only echoes the English word', () => {
    const contextual = entry({
      contextExamples: [{ sentence: 'Bank.', glossZh: 'bank' }],
    });
    expect(pickInlineGloss(contextual, 'bank')).toBe('银行');

    const echoOnly = entry({
      meanings: [{ partOfSpeech: 'n.', definitions: [{ definition: 'bank', definitionZh: 'bank' }] }],
    });
    expect(pickInlineGloss(echoOnly, 'bank')).toBeNull();
  });

  it('returns null when there is no entry or no usable definition', () => {
    expect(pickInlineGloss(null, 'bank')).toBeNull();
    expect(pickInlineGloss(undefined, 'bank')).toBeNull();
    expect(pickInlineGloss(entry({ meanings: [] }), 'bank')).toBeNull();
  });
});

describe('buildInlineGlossSpecs', () => {
  const request: InlineGlossRequest = {
    key: '0:4:8',
    word: 'bank',
    anchor: { paragraphIndex: 0, start: 4, end: 8 },
  };

  it('marks pending or missing snapshots as loading', () => {
    expect(buildInlineGlossSpecs([request], [{ isPending: true, isError: false, data: undefined }])).toEqual([
      { ...request.anchor, key: request.key, status: 'loading' },
    ]);
    expect(buildInlineGlossSpecs([request], [])).toEqual([{ ...request.anchor, key: request.key, status: 'loading' }]);
  });

  it('marks failed lookups as error', () => {
    expect(buildInlineGlossSpecs([request], [{ isPending: false, isError: true, data: undefined }])).toEqual([
      { ...request.anchor, key: request.key, status: 'error' },
    ]);
  });

  it('uses the contextual gloss for ready lookups', () => {
    const data = entry({
      contextExamples: [{ sentence: 'We sat on the bank.', glossZh: '河岸' }],
    });
    expect(buildInlineGlossSpecs([request], [{ isPending: false, isError: false, data }])).toEqual([
      { ...request.anchor, key: request.key, status: 'ready', text: '河岸' },
    ]);
  });

  it('marks lookups without a usable gloss as notFound', () => {
    expect(buildInlineGlossSpecs([request], [{ isPending: false, isError: false, data: null }])).toEqual([
      { ...request.anchor, key: request.key, status: 'notFound' },
    ]);
  });
});
