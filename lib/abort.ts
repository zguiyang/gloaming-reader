/** True when a fetch/query was cancelled via AbortSignal (navigation, unmount, superseded query). */
export function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return true;
  }
  return error instanceof Error && error.name === 'AbortError';
}
