'use client';

import { useQuery } from '@tanstack/react-query';
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { partHardWordsQueryOptions } from '@/features/reader/hard-words/reader-hard-words-api';
import { applyHardWordHighlights } from '@/features/reader/hard-words/reader-hard-words-highlight';
import {
  type VisibleParagraphRange,
  visibleParagraphRange,
} from '@/features/reader/hard-words/reader-hard-words-visible-range';

type UseReaderHardWordsArgs = {
  contentRef: RefObject<HTMLElement | null>;
  partId: string | null;
  /** Part HTML identity — refreshes viewport range after the article mounts. */
  contentVersion?: string | null;
  enabled: boolean;
};

type RangeState = {
  partId: string;
  range: VisibleParagraphRange;
};

export function useReaderHardWords({ contentRef, partId, contentVersion, enabled }: UseReaderHardWordsArgs) {
  const [rangeState, setRangeState] = useState<RangeState | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const range = enabled && partId && rangeState?.partId === partId ? rangeState.range : null;

  const refreshRange = useCallback(() => {
    if (!partId) {
      return;
    }
    const body = contentRef.current?.querySelector('.reading-body') ?? null;
    const next = visibleParagraphRange(body, window.innerHeight);
    if (!next) {
      return;
    }
    setRangeState((prev) => {
      if (
        prev?.partId === partId &&
        prev.range.fromParagraph === next.fromParagraph &&
        prev.range.toParagraph === next.toParagraph
      ) {
        return prev;
      }
      return { partId, range: next };
    });
  }, [contentRef, partId]);

  useEffect(() => {
    if (!enabled || !partId) {
      return;
    }
    const root = contentRef.current;
    if (!root) {
      return;
    }

    const schedule = () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      debounceRef.current = setTimeout(() => refreshRange(), 200);
    };

    const frame = window.requestAnimationFrame(() => refreshRange());

    root.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      root.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [enabled, partId, contentVersion, contentRef, refreshRange]);

  const query = useQuery({
    ...partHardWordsQueryOptions(partId, range),
    enabled: enabled && Boolean(partId && range),
  });

  useLayoutEffect(() => {
    const body = contentRef.current?.querySelector('.reading-body') ?? null;
    if (!enabled || query.isPending || query.isError || query.data?.disabled) {
      applyHardWordHighlights(body, []);
      return;
    }
    applyHardWordHighlights(body, query.data?.items ?? []);
  }, [contentRef, enabled, query.data, query.isError, query.isPending]);

  return query;
}
