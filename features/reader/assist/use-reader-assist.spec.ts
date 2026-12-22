import { describe, expect, it } from 'vitest';

import { buildInlineAssistRequestBody } from '@/features/reader/assist/use-reader-assist';

describe('buildInlineAssistRequestBody', () => {
  it('omits the conversation for a first inline request', () => {
    expect(buildInlineAssistRequestBody({ workId: 'w', partId: 'p', kind: 'explain', selection: 'a bank' })).toEqual({
      workId: 'w',
      partId: 'p',
      actionId: 'explain',
      selection: 'a bank',
    });
  });

  it('carries the conversation for a follow-up question', () => {
    expect(
      buildInlineAssistRequestBody({
        workId: 'w',
        partId: 'p',
        kind: 'ask',
        selection: 'a bank',
        question: 'why?',
        conversationId: 'conv-1',
      }),
    ).toEqual({
      workId: 'w',
      partId: 'p',
      actionId: 'qa',
      selection: 'a bank',
      question: 'why?',
      conversationId: 'conv-1',
    });
  });

  it('requires a question for ask', () => {
    expect(() =>
      buildInlineAssistRequestBody({ workId: 'w', partId: 'p', kind: 'ask', selection: 'a bank' }),
    ).toThrow();
  });
});
