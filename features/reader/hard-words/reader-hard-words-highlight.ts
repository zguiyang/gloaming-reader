'use client';

import { englishRangeFromOffsets } from '@/features/content/inline-gloss';
import type { HardWordItem } from '@/shared/reader';

export const READER_HARD_WORD_ATTR = 'data-hard-word';

const READER_HARD_WORD_START_ATTR = 'data-hard-word-start';
const PULSE_OVERLAY_ATTR = 'data-hard-word-pulse-overlay';

/** Persistent in-text marker — stronger dotted underline so hard words read clearly. */
const READER_HARD_WORD_CLASS =
  'box-decoration-clone cursor-pointer rounded-[0.2em] px-[0.08em] -mx-[0.08em] underline decoration-2 decoration-dotted decoration-brand-deep underline-offset-[0.22em] hover:bg-primary/15';

const FLASH_VISIBLE_MS = 720;
const HIGHLIGHT_FREEZE_MS = 1100;

let highlightFreezeUntil = 0;

/** Skip DOM re-wrap while the user is jumping from the word list (avoids erasing the pulse). */
export function freezeHardWordHighlightsDuringNavigation(): void {
  highlightFreezeUntil = Date.now() + HIGHLIGHT_FREEZE_MS;
}

function highlightsFrozen(): boolean {
  return Date.now() < highlightFreezeUntil;
}

function unwrapHardWordSpans(root: ParentNode): void {
  const spans = root.querySelectorAll(`[${READER_HARD_WORD_ATTR}]`);
  for (const span of spans) {
    const parent = span.parentNode;
    if (!parent) continue;
    while (span.firstChild) {
      parent.insertBefore(span.firstChild, span);
    }
    parent.removeChild(span);
    if (parent.nodeType === Node.ELEMENT_NODE) {
      (parent as Element).normalize();
    }
  }
}

function wrapRange(range: Range, item: HardWordItem): boolean {
  if (range.collapsed) {
    return false;
  }
  const doc = range.startContainer.ownerDocument;
  if (!doc) {
    return false;
  }
  const span = doc.createElement('span');
  span.setAttribute(READER_HARD_WORD_ATTR, '1');
  span.setAttribute(READER_HARD_WORD_START_ATTR, String(item.start));
  span.className = READER_HARD_WORD_CLASS;
  try {
    range.surroundContents(span);
    return true;
  } catch {
    span.remove();
    return false;
  }
}

function findHardWordElement(readingBody: ParentNode, item: HardWordItem): HTMLElement | null {
  const paragraph = readingBody.querySelector<HTMLElement>(`[data-p="${item.paragraphIndex}"]`);
  if (!paragraph) {
    return null;
  }
  return paragraph.querySelector<HTMLElement>(
    `[${READER_HARD_WORD_ATTR}][${READER_HARD_WORD_START_ATTR}="${item.start}"]`,
  );
}

function wordTargetRect(readingBody: ParentNode, item: HardWordItem): DOMRect | null {
  const marked = findHardWordElement(readingBody, item);
  if (marked) {
    const rect = marked.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) {
      return rect;
    }
  }
  const paragraph = readingBody.querySelector<HTMLElement>(`[data-p="${item.paragraphIndex}"]`);
  if (!paragraph) {
    return null;
  }
  const range = englishRangeFromOffsets(paragraph, item.start, item.end);
  if (!range) {
    return null;
  }
  const rect = range.getBoundingClientRect();
  if (rect.width <= 0 && rect.height <= 0) {
    return null;
  }
  return rect;
}

function scrollRectIntoView(scrollRoot: HTMLElement, rect: DOMRect): void {
  const rootRect = scrollRoot.getBoundingClientRect();
  const targetTop = scrollRoot.scrollTop + (rect.top - rootRect.top) - scrollRoot.clientHeight / 2 + rect.height / 2;
  const maxScroll = scrollRoot.scrollHeight - scrollRoot.clientHeight;
  scrollRoot.scrollTo({
    top: Math.min(maxScroll, Math.max(0, targetTop)),
    // Instant jump from the word list so the locate pulse can appear on the next frame.
    behavior: 'instant',
  });
}

function removePulseOverlays(scrollRoot: HTMLElement): void {
  scrollRoot.querySelectorAll(`[${PULSE_OVERLAY_ATTR}]`).forEach((node) => node.remove());
}

/** Soft ember wash on the reading column — readable on night surfaces, fades quickly. */
function showPulseOverlay(scrollRoot: HTMLElement, rect: DOMRect): void {
  removePulseOverlays(scrollRoot);
  const rootRect = scrollRoot.getBoundingClientRect();
  const padX = 3;
  const padY = 2;
  const el = document.createElement('div');
  el.setAttribute(PULSE_OVERLAY_ATTR, '1');
  el.setAttribute('aria-hidden', 'true');
  el.className = 'pointer-events-none absolute z-30 rounded-[0.2em] bg-primary/38 ring-1 ring-inset ring-primary/50';
  el.style.left = `${rect.left - rootRect.left + scrollRoot.scrollLeft - padX}px`;
  el.style.top = `${rect.top - rootRect.top + scrollRoot.scrollTop - padY}px`;
  el.style.width = `${Math.max(rect.width, 6) + padX * 2}px`;
  el.style.height = `${Math.max(rect.height, 8) + padY * 2}px`;
  el.style.opacity = '0';
  el.style.transform = 'scale(0.98)';
  el.style.transformOrigin = 'center center';
  el.style.transition = 'opacity 100ms ease-out, transform 100ms ease-out';
  scrollRoot.appendChild(el);
  requestAnimationFrame(() => {
    el.style.opacity = '1';
    el.style.transform = 'scale(1)';
  });
  window.setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'scale(0.99)';
    el.style.transition = 'opacity 260ms ease-in, transform 260ms ease-in';
    window.setTimeout(() => el.remove(), 280);
  }, FLASH_VISIBLE_MS);
}

function pulseHardWord(scrollRoot: HTMLElement, readingBody: ParentNode, item: HardWordItem): void {
  const rect = wordTargetRect(readingBody, item);
  if (!rect) {
    return;
  }
  showPulseOverlay(scrollRoot, rect);
}

function runPulseAfterLayout(run: () => void): void {
  requestAnimationFrame(() => {
    requestAnimationFrame(run);
  });
}

export function applyHardWordHighlights(root: ParentNode | null, items: readonly HardWordItem[]): void {
  if (!root) {
    return;
  }
  if (highlightsFrozen()) {
    return;
  }
  unwrapHardWordSpans(root);

  const byParagraph = new Map<number, HardWordItem[]>();
  for (const item of items) {
    const bucket = byParagraph.get(item.paragraphIndex) ?? [];
    bucket.push(item);
    byParagraph.set(item.paragraphIndex, bucket);
  }

  for (const [paragraphIndex, paragraphItems] of byParagraph) {
    const paragraph = root.querySelector<HTMLElement>(`[data-p="${paragraphIndex}"]`);
    if (!paragraph) {
      continue;
    }
    const sorted = [...paragraphItems].sort((a, b) => b.start - a.start);
    for (const item of sorted) {
      const range = englishRangeFromOffsets(paragraph, item.start, item.end);
      if (!range) {
        continue;
      }
      if (range.startContainer.parentElement?.closest(`[${READER_HARD_WORD_ATTR}], [data-inline-gloss]`)) {
        continue;
      }
      wrapRange(range, item);
    }
  }
}

/**
 * Scroll the reading scroll container to a hard-word hit and briefly emphasize it.
 * `scrollRoot` is `[data-reader-content]`; `readingBody` is `.reading-body`.
 */
export function scrollToHardWordItem(
  scrollRoot: HTMLElement | null,
  readingBody: ParentNode | null,
  item: HardWordItem,
): boolean {
  if (!scrollRoot || !readingBody) {
    return false;
  }

  const rect = wordTargetRect(readingBody, item);
  if (!rect) {
    return false;
  }

  freezeHardWordHighlightsDuringNavigation();
  scrollRectIntoView(scrollRoot, rect);
  runPulseAfterLayout(() => {
    pulseHardWord(scrollRoot, readingBody, item);
  });

  return true;
}
