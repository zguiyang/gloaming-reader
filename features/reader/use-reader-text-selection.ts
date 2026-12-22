'use client';

import { type RefObject, useEffect, useRef } from 'react';

import { englishOffsetAtBoundary, englishTextOf } from '@/features/content/inline-gloss';
import type { ReaderSelectionRect, ReaderTextAnchor } from '@/features/reader/reader-model';

export type ReaderTextSelectionPayload = {
  quote: string;
  paragraphId: string;
  contextSentence?: string;
  sentenceIndex?: number;
  anchor?: ReaderTextAnchor;
  rect?: ReaderSelectionRect;
  top: number;
  left: number;
};

type UseReaderTextSelectionArgs = {
  /** Scroll/content root that contains the reading `article`. */
  contentRef: RefObject<HTMLElement | null>;
  partId: string;
  onSelectText: (payload: ReaderTextSelectionPayload) => void;
  onClearSelection: () => void;
};

/** Extract the full sentence surrounding the selected quote from paragraph text. */
function extractContextSentence(paragraphText: string, quote: string): string {
  if (!paragraphText || !quote) return paragraphText;
  const sentences = paragraphText.match(/[^.!?。！？]+[.!?。！？]*/g) || [paragraphText];
  const matched = sentences.find((s) => s.toLowerCase().includes(quote.toLowerCase()));
  return (matched || paragraphText).trim();
}

/** Paragraph id from the server-injected data-p ordinal. */
function paragraphIdFromElement(el: HTMLElement | null, partId: string, fallback: string): string {
  const dataP = el?.getAttribute('data-p');
  if (dataP) {
    return `${partId}-p${Number(dataP) + 1}`;
  }
  return fallback;
}

function readingArticle(content: HTMLElement | null): HTMLElement | null {
  return content?.querySelector('article') ?? null;
}

function isReaderUiTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('[data-reader-ui]'));
}

/**
 * Scoped reading-area selection.
 *
 * First principle for Safari (desktop + iOS): opening a popup often collapses
 * the live DOM selection. The toolbar must therefore be driven by a captured
 * payload, not by whether `window.getSelection()` still has text. Empty
 * `selectionchange` events must not dismiss the toolbar; only an intentional
 * outside pointer/Escape dismisses it.
 */
export function useReaderTextSelection({
  contentRef,
  partId,
  onSelectText,
  onClearSelection,
}: UseReaderTextSelectionArgs): void {
  const onSelectTextRef = useRef(onSelectText);
  const onClearSelectionRef = useRef(onClearSelection);
  const partIdRef = useRef(partId);

  useEffect(() => {
    onSelectTextRef.current = onSelectText;
    onClearSelectionRef.current = onClearSelection;
    partIdRef.current = partId;
  }, [onSelectText, onClearSelection, partId]);

  useEffect(() => {
    const content = contentRef.current;
    const article = readingArticle(content);
    if (!content || !article) return;

    let pointerSelecting = false;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    /** True after a successful publish until the user intentionally dismisses. */
    let toolbarArmed = false;

    const clearSettleTimer = () => {
      if (settleTimer !== null) {
        clearTimeout(settleTimer);
        settleTimer = null;
      }
    };

    const publishSelection = (): boolean => {
      const selection = window.getSelection();
      const quote = selection?.toString().trim() ?? '';
      if (
        !quote ||
        quote.length < 2 ||
        !selection?.anchorNode ||
        !selection.focusNode ||
        !article.contains(selection.anchorNode) ||
        !article.contains(selection.focusNode)
      ) {
        return false;
      }

      const anchorEl =
        selection.anchorNode.nodeType === Node.ELEMENT_NODE
          ? (selection.anchorNode as Element)
          : selection.anchorNode.parentElement;
      if (!anchorEl || !article.contains(anchorEl)) return false;

      const paragraphEl = anchorEl.closest('[data-p]') as HTMLElement | null;
      const paragraphId = paragraphIdFromElement(paragraphEl, partIdRef.current, `${partIdRef.current}-p1`);
      // English-only text keeps bilingual zh slots and prior inline glosses out
      // of both the context sentence and the paragraph character offsets.
      const paragraphText = paragraphEl ? englishTextOf(paragraphEl) : '';
      const contextSentence = extractContextSentence(paragraphText, quote);
      const sentenceEl = anchorEl.closest('[data-sentence-index]') as HTMLElement | null;
      const sentenceIndexAttr = sentenceEl?.getAttribute('data-sentence-index');
      const sentenceIndex = sentenceIndexAttr ? Number(sentenceIndexAttr) : undefined;
      const range = selection.rangeCount ? selection.getRangeAt(0) : null;
      const rect = range?.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) return false;

      let anchor: ReaderTextAnchor | undefined;
      if (paragraphEl && range) {
        const dataP = paragraphEl.getAttribute('data-p');
        const paragraphIndex = dataP !== null && dataP.trim() !== '' ? Number(dataP) : Number.NaN;
        if (Number.isFinite(paragraphIndex)) {
          const start = englishOffsetAtBoundary(paragraphEl, range.startContainer, range.startOffset);
          const end = englishOffsetAtBoundary(paragraphEl, range.endContainer, range.endOffset);
          if (start !== null && end !== null && end > start) {
            anchor = { paragraphIndex, start, end };
          } else {
            const fallbackStart = paragraphText.toLowerCase().indexOf(quote.toLowerCase());
            if (fallbackStart >= 0) {
              anchor = { paragraphIndex, start: fallbackStart, end: fallbackStart + quote.length };
            }
          }
        }
      }

      onSelectTextRef.current({
        quote,
        paragraphId,
        contextSentence,
        sentenceIndex: sentenceIndex !== undefined && !Number.isNaN(sentenceIndex) ? sentenceIndex : undefined,
        anchor,
        rect: {
          top: rect.top,
          left: rect.left,
          bottom: rect.bottom,
          right: rect.right,
          width: rect.width,
          height: rect.height,
        },
        top: rect.bottom + 8,
        left: Math.min(Math.max(16, rect.left + rect.width / 2), window.innerWidth - 16),
      });
      toolbarArmed = true;
      return true;
    };

    const settleSelection = () => {
      clearSettleTimer();
      settleTimer = setTimeout(() => {
        settleTimer = null;
        // Only open/update from a live non-empty selection. Never clear here —
        // Safari collapses the selection when the toolbar mounts/focuses.
        void publishSelection();
      }, 0);
    };

    const dismissIfOutside = (target: EventTarget | null) => {
      if (!toolbarArmed) return;
      if (isReaderUiTarget(target)) return;
      if (target instanceof Node && article.contains(target)) {
        // Starting a new gesture inside the article: drop the old toolbar; a
        // fresh selection will re-arm on settle.
        toolbarArmed = false;
        onClearSelectionRef.current();
        return;
      }
      toolbarArmed = false;
      onClearSelectionRef.current();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (isReaderUiTarget(event.target)) {
        // Keep the captured selection when pressing toolbar actions.
        event.preventDefault();
        return;
      }
      if (article.contains(event.target as Node)) {
        pointerSelecting = true;
        if (toolbarArmed) {
          toolbarArmed = false;
          onClearSelectionRef.current();
        }
        return;
      }
      dismissIfOutside(event.target);
    };

    const onPointerUp = () => {
      if (!pointerSelecting) return;
      pointerSelecting = false;
      settleSelection();
    };

    const onSelectionChange = () => {
      if (pointerSelecting) return;
      const selection = window.getSelection();
      const quote = selection?.toString().trim() ?? '';
      if (quote.length >= 2) {
        settleSelection();
        return;
      }
      // Empty selectionchange is noise after Safari collapses the range for the
      // floating toolbar — keep the armed toolbar until outside dismiss.
    };

    const onContextMenu = (event: Event) => {
      event.preventDefault();
      pointerSelecting = false;
      settleSelection();
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== 'Shift') return;
      settleSelection();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !toolbarArmed) return;
      toolbarArmed = false;
      onClearSelectionRef.current();
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp, true);
    document.addEventListener('pointercancel', onPointerUp, true);
    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('keydown', onKeyDown, true);
    article.addEventListener('contextmenu', onContextMenu);
    article.addEventListener('keyup', onKeyUp);

    return () => {
      clearSettleTimer();
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', onPointerUp, true);
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('keydown', onKeyDown, true);
      article.removeEventListener('contextmenu', onContextMenu);
      article.removeEventListener('keyup', onKeyUp);
    };
  }, [contentRef, partId]);
}
