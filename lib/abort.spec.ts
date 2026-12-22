import { describe, expect, it } from 'vitest';

import { isAbortError } from './abort';

describe('isAbortError', () => {
  it('detects DOMException AbortError', () => {
    expect(isAbortError(new DOMException('signal is aborted without reason', 'AbortError'))).toBe(true);
  });

  it('detects Error named AbortError', () => {
    const error = new Error('cancelled');
    error.name = 'AbortError';
    expect(isAbortError(error)).toBe(true);
  });

  it('rejects unrelated errors', () => {
    expect(isAbortError(new Error('network'))).toBe(false);
  });
});
