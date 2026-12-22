'use client';

import type { MouseEvent, ReactNode, Ref, UIEvent } from 'react';
import { useLayoutEffect, useRef } from 'react';

import type { HardWordItem } from '@/shared/reader';

import { applyHardWordHighlights } from '@/features/reader/hard-words/reader-hard-words-highlight';

import { Skeleton } from '@/components/ui/skeleton';
import { type BilingualTranslationData, type InlineGlossSpec, ReadingPartView } from '@/features/content';
import type { ReaderFontSize } from '@/features/reader/reader-model';
import { isReaderCenterTapZone } from '@/features/reader/reader-content-tap-zone';
import {
  type ReaderTextSelectionPayload,
  type ReaderWordTapPayload,
  useReaderTextSelection,
} from '@/features/reader/use-reader-text-selection';
import { cn } from '@/lib/utils';

type ReaderPartProps = {
  partId: string;
  html: string;
  fontSize: ReaderFontSize;
  aiDrawerOpen: boolean;
  tocOpen?: boolean;
  isBilingual?: boolean;
  bilingualData?: BilingualTranslationData | null;
  focusedSentenceIndex?: number | null;
  onSentenceClick?: (index: number) => void;
  inlineGlosses?: readonly InlineGlossSpec[];
  onInlineGlossClick?: (key: string, element: HTMLElement) => void;
  hardWordItems?: readonly HardWordItem[];
  /** Scroll container — parent queries `.reading-body` for listen highlight. */
  contentRef?: Ref<HTMLDivElement | null>;
  onSelectText: (payload: ReaderTextSelectionPayload) => void;
  onClearSelection: () => void;
  onTapWord?: (payload: ReaderWordTapPayload) => void;
  onDismissCard?: () => void;
  isCardOpen?: () => boolean;
  onCenterTap: () => void;
  /** Handles relative EPUB links; the reader maps them to parts. */
  onContentLink?: (href: string) => void;
  onScroll: (event: UIEvent<HTMLElement>) => void;
  onBilingualRetry?: () => void;
  footer?: ReactNode;
};

function assignRef<T>(ref: Ref<T> | undefined, value: T) {
  if (!ref) return;
  if (typeof ref === 'function') {
    ref(value);
    return;
  }
  (ref as { current: T }).current = value;
}

export function ReaderPart({
  partId,
  html,
  fontSize,
  aiDrawerOpen,
  tocOpen = false,
  isBilingual = false,
  bilingualData,
  focusedSentenceIndex,
  onSentenceClick,
  inlineGlosses,
  onInlineGlossClick,
  hardWordItems = [],
  contentRef,
  onSelectText,
  onClearSelection,
  onTapWord,
  onDismissCard,
  isCardOpen,
  onCenterTap,
  onContentLink,
  onScroll,
  onBilingualRetry,
  footer,
}: ReaderPartProps) {
  const localContentRef = useRef<HTMLDivElement | null>(null);
  const readingBodyRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    applyHardWordHighlights(readingBodyRef.current, hardWordItems);
  }, [html, inlineGlosses, hardWordItems]);

  useReaderTextSelection({
    contentRef: localContentRef,
    partId,
    onSelectText,
    onClearSelection,
    onTapWord,
    onDismissCard,
    isCardOpen,
  });

  function handleContentClick(event: MouseEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    const link = target.closest('a');
    if (link) {
      const href = link.getAttribute('href')?.trim();
      event.preventDefault();
      if (!href) return;
      if (/^(https?:|mailto:)/i.test(href)) {
        window.open(href, '_blank', 'noopener,noreferrer');
        return;
      }
      // Non-navigational schemes are blocked; relative paths and fragments are reader-internal.
      if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return;
      onContentLink?.(href);
      return;
    }
    if (target.closest('button, [data-reader-ui]')) return;

    if (isReaderCenterTapZone(event.clientX, event.clientY)) {
      const selection = window.getSelection()?.toString().trim();
      if (selection) return;
      onCenterTap();
    }
  }

  return (
    <div
      ref={(node) => {
        localContentRef.current = node;
        assignRef(contentRef, node);
      }}
      data-reader-content
      className={cn(
        'relative h-full flex-1 overflow-y-auto transition-[margin,padding] duration-300 ease-out-soft',
        aiDrawerOpen && 'md:pr-96',
        tocOpen && 'md:ml-80',
      )}
      onScroll={onScroll}
      onClick={handleContentClick}
    >
      <ReadingPartView
        html={html}
        fontSize={fontSize}
        isBilingual={isBilingual}
        bilingualData={bilingualData}
        focusedSentenceIndex={focusedSentenceIndex}
        onSentenceClick={onSentenceClick}
        inlineGlosses={inlineGlosses}
        onInlineGlossClick={onInlineGlossClick}
        readingBodyRef={readingBodyRef}
        onBilingualRetry={onBilingualRetry}
        suppressNativeSelectionChrome
        footer={footer}
      />
    </div>
  );
}

export function ReaderPartSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-reading-column flex-col gap-6 px-4 py-16 md:px-5 md:py-20">
      <div className="mt-2 space-y-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton
            key={i}
            className="h-5 rounded bg-surface-container-high"
            style={{ width: `${88 - (i % 3) * 8}%` }}
          />
        ))}
      </div>
    </div>
  );
}

export type { ReaderTextSelectionPayload };
