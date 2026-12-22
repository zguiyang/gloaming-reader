'use client';

import { englishRangeFromOffsets } from '@/features/content/inline-gloss';
import type { HardWordItem } from '@/shared/reader';

export const READER_HARD_WORD_ATTR = 'data-hard-word';

const READER_HARD_WORD_CLASS =
  'box-decoration-clone cursor-pointer rounded-[0.15em] px-[0.06em] -mx-[0.06em] underline decoration-brand-deep/45 decoration-dotted underline-offset-[0.18em] hover:bg-primary/10 hover:decoration-brand-deep';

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

function wrapRange(range: Range): boolean {
  if (range.collapsed) {
    return false;
  }
  const doc = range.startContainer.ownerDocument;
  if (!doc) {
    return false;
  }
  const span = doc.createElement('span');
  span.setAttribute(READER_HARD_WORD_ATTR, '1');
  span.className = READER_HARD_WORD_CLASS;
  try {
    range.surroundContents(span);
    return true;
  } catch {
    span.remove();
    return false;
  }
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
      wrapRange(range);
    }
  }
}
