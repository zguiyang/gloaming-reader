import { isAbortError } from '@/lib/abort';

/**
 * TanStack Query passes an AbortSignal into apiRequest; React Strict Mode and
 * navigations cancel in-flight queries. That rejection is expected, but Next.js
 * 16 dev may surface it as an overlay unless the rejection is marked handled.
 */
if (process.env.NODE_ENV === 'development') {
  globalThis.addEventListener('unhandledrejection', (event) => {
    if (isAbortError(event.reason)) {
      event.preventDefault();
    }
  });
}
