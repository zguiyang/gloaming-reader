'use client';

import { englishRangeFromOffsets } from '@/features/content/inline-gloss';
import type { HardWordItem } from '@/shared/reader';

export const READER_HARD_WORD_ATTR = 'data-hard-word';

const READER_HARD_WORD_START_ATTR = 'data-hard-word-start';

const READER_HARD_WORD_CLASS =
  'box-decoration-clone cursor-pointer rounded-[0.15em] px-[0.06em] -mx-[0.06em] underline decoration-brand-deep/45 decoration-dotted underline-offset-[0.18em] hover:bg-primary/10 hover:decoration-brand-deep';

const READER_HARD_WORD_FLASH_CLASS = 'bg-primary/25 decoration-brand-deep';

const FLASH_MS = 1200;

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

function findHardWordElement(root: ParentNode, item: HardWordItem): HTMLElement | null {
  const paragraph = root.querySelector<HTMLElement>(`[data-p="${item.paragraphIndex}"]`);
  if (!paragraph) {
    return null;
  }
  return paragraph.querySelector<HTMLElement>(
    `[${READER_HARD_WORD_ATTR}][${READER_HARD_WORD_START_ATTR}="${item.start}"]`,
  );
}

export function applyHardWordHighlights(root: ParentNode | null, items: readonly HardWordItem[]): void {
  if (!root) {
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

/** Scroll the reading column to a hard-word hit and briefly emphasize it. */
export function scrollToHardWordItem(root: ParentNode | null, item: HardWordItem): boolean {
  if (!root) {
    return false;
  }
  const target = findHardWordElement(root, item);
  if (!target) {
    return false;
  }
  target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  target.classList.add(READER_HARD_WORD_FLASH_CLASS);
  window.setTimeout(() => {
    target.classList.remove(READER_HARD_WORD_FLASH_CLASS);
  }, FLASH_MS);
  return true;
}
