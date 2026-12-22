'use client';

import { type RefObject, useEffect, useRef } from 'react';

import { englishOffsetAtBoundary, englishTextOf } from '@/features/content/inline-gloss';
import type { ReaderSelectionRect, ReaderTextAnchor } from '@/features/reader/reader-model';
import { READER_HARD_WORD_ATTR } from '@/features/reader/hard-words/reader-hard-words-highlight';
import { resolveTappedWord, type TappedWord } from '@/features/reader/reader-word-tap';

export type ReaderTextSelectionPayload = {
  quote: string;
  paragraphId: string;
  contextSentence?: string;
  sentenceIndex?: number;
  rect?: ReaderSelectionRect;
  top: number;
  left: number;
};

/** First hop of the inline gloss flow: a clean tap that resolved to a word. */
export type ReaderWordTapPayload = {
  word: string;
  paragraphId: string;
  contextSentence?: string;
  anchor: ReaderTextAnchor;
  rect: ReaderSelectionRect;
};

type UseReaderTextSelectionArgs = {
  /** Scroll/content root that contains the reading `article`. */
  contentRef: RefObject<HTMLElement | null>;
  partId: string;
  onSelectText: (payload: ReaderTextSelectionPayload) => void;
  onClearSelection: () => void;
  /** A clean tap on an English word — look it up inline. */
  onTapWord?: (payload: ReaderWordTapPayload) => void;
  /** Tap a server-marked hard word — open the dictionary card directly. */
  onTapHardWord?: (payload: ReaderWordTapPayload) => void;
  /** A tap on blank reading space while the dictionary card is open — close it. */
  onDismissCard?: () => void;
  /** Whether the dictionary card is open; blank taps only consume then. */
  isCardOpen?: () => boolean;
};

/** Pointer travel that turns a tap into a drag; such clicks own no tap action. */
const TAP_MOVE_SLOP_PX = 10;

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

/** Word tap → anchor payload, or null when the tap cannot be anchored. */
function wordTapPayload(tapped: TappedWord, partId: string): ReaderWordTapPayload | null {
  const dataP = tapped.paragraphEl.getAttribute('data-p');
  const paragraphIndex = dataP !== null && dataP.trim() !== '' ? Number(dataP) : Number.NaN;
  if (!Number.isFinite(paragraphIndex)) return null;

  const start = englishOffsetAtBoundary(tapped.paragraphEl, tapped.textNode, tapped.start);
  const end = englishOffsetAtBoundary(tapped.paragraphEl, tapped.textNode, tapped.end);
  if (start === null || end === null || end <= start) return null;

  return {
    word: tapped.word,
    paragraphId: paragraphIdFromElement(tapped.paragraphEl, partId, `${partId}-p1`),
    contextSentence: extractContextSentence(englishTextOf(tapped.paragraphEl), tapped.word),
    anchor: { paragraphIndex, start, end },
    rect: {
      top: tapped.rect.top,
      left: tapped.rect.left,
      bottom: tapped.rect.bottom,
      right: tapped.rect.right,
      width: tapped.rect.width,
      height: tapped.rect.height,
    },
  };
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
function hardWordTapPayload(hardEl: HTMLElement, partId: string): ReaderWordTapPayload | null {
  const paragraphEl = hardEl.closest<HTMLElement>('[data-p]');
  if (!paragraphEl) {
    return null;
  }
  const dataP = paragraphEl.getAttribute('data-p');
  const paragraphIndex = dataP !== null && dataP.trim() !== '' ? Number(dataP) : Number.NaN;
  if (!Number.isFinite(paragraphIndex)) {
    return null;
  }
  const word = hardEl.textContent?.trim() ?? '';
  if (word.length < 2) {
    return null;
  }
  const rect = hardEl.getBoundingClientRect();
  return {
    word,
    paragraphId: paragraphIdFromElement(paragraphEl, partId, `${partId}-p1`),
    contextSentence: extractContextSentence(englishTextOf(paragraphEl), word),
    anchor: { paragraphIndex, start: 0, end: word.length },
    rect: {
      top: rect.top,
      left: rect.left,
      bottom: rect.bottom,
      right: rect.right,
      width: rect.width,
      height: rect.height,
    },
  };
}

export function useReaderTextSelection({
  contentRef,
  partId,
  onSelectText,
  onClearSelection,
  onTapWord,
  onTapHardWord,
  onDismissCard,
  isCardOpen,
}: UseReaderTextSelectionArgs): void {
  const onSelectTextRef = useRef(onSelectText);
  const onClearSelectionRef = useRef(onClearSelection);
  const onTapWordRef = useRef(onTapWord);
  const onTapHardWordRef = useRef(onTapHardWord);
  const onDismissCardRef = useRef(onDismissCard);
  const isCardOpenRef = useRef(isCardOpen);
  const partIdRef = useRef(partId);

  useEffect(() => {
    onSelectTextRef.current = onSelectText;
    onClearSelectionRef.current = onClearSelection;
    onTapWordRef.current = onTapWord;
    onTapHardWordRef.current = onTapHardWord;
    onDismissCardRef.current = onDismissCard;
    isCardOpenRef.current = isCardOpen;
    partIdRef.current = partId;
  }, [onSelectText, onClearSelection, onTapWord, onTapHardWord, onDismissCard, isCardOpen, partId]);

  useEffect(() => {
    const content = contentRef.current;
    const article = readingArticle(content);
    if (!content || !article) return;

    let pointerSelecting = false;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    /** True after a successful publish until the user intentionally dismisses. */
    let toolbarArmed = false;
    let pointerDownAt: { x: number; y: number } | null = null;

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
      // English-only text keeps bilingual zh slots and inline glosses out of
      // the context sentence.
      const paragraphText = paragraphEl ? englishTextOf(paragraphEl) : '';
      const contextSentence = extractContextSentence(paragraphText, quote);
      const sentenceEl = anchorEl.closest('[data-sentence-index]') as HTMLElement | null;
      const sentenceIndexAttr = sentenceEl?.getAttribute('data-sentence-index');
      const sentenceIndex = sentenceIndexAttr ? Number(sentenceIndexAttr) : undefined;
      const range = selection.rangeCount ? selection.getRangeAt(0) : null;
      const rect = range?.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) return false;

      onSelectTextRef.current({
        quote,
        paragraphId,
        contextSentence,
        sentenceIndex: sentenceIndex !== undefined && !Number.isNaN(sentenceIndex) ? sentenceIndex : undefined,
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
      pointerDownAt = { x: event.clientX, y: event.clientY };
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

    /**
     * Word taps own the click: a clean tap on an English word starts (or
     * advances) the inline gloss flow, and a blank tap closes an open card.
     * Captured on the article so a consumed tap never reaches the center-tap
     * chrome toggle or the sentence focus toggle below it.
     */
    const onArticleClick = (event: MouseEvent) => {
      if (event.button !== 0) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (isReaderUiTarget(target) || target.closest('a')) return;

      // A live selection means the reader is selecting text, not tapping.
      const liveSelection = window.getSelection();
      if (liveSelection && !liveSelection.isCollapsed && liveSelection.toString().trim()) return;
      if (
        pointerDownAt &&
        Math.hypot(event.clientX - pointerDownAt.x, event.clientY - pointerDownAt.y) > TAP_MOVE_SLOP_PX
      ) {
        return;
      }

      const hardEl = target.closest<HTMLElement>(`[${READER_HARD_WORD_ATTR}]`);
      if (hardEl && onTapHardWordRef.current) {
        const hardPayload = hardWordTapPayload(hardEl, partIdRef.current);
        if (hardPayload) {
          event.stopPropagation();
          onTapHardWordRef.current(hardPayload);
          return;
        }
      }

      const tapped = resolveTappedWord(article, event.clientX, event.clientY);
      const payload = tapped ? wordTapPayload(tapped, partIdRef.current) : null;
      if (payload) {
        event.stopPropagation();
        onTapWordRef.current?.(payload);
        return;
      }

      if (isCardOpenRef.current?.()) {
        event.stopPropagation();
        onDismissCardRef.current?.();
      }
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp, true);
    document.addEventListener('pointercancel', onPointerUp, true);
    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('keydown', onKeyDown, true);
    article.addEventListener('contextmenu', onContextMenu);
    article.addEventListener('keyup', onKeyUp);
    article.addEventListener('click', onArticleClick, true);

    return () => {
      clearSettleTimer();
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', onPointerUp, true);
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('keydown', onKeyDown, true);
      article.removeEventListener('contextmenu', onContextMenu);
      article.removeEventListener('keyup', onKeyUp);
      article.removeEventListener('click', onArticleClick, true);
    };
  }, [contentRef, partId]);
}
