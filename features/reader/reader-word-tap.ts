'use client';

/**
 * Reading-area word taps — the first hop of the inline gloss flow.
 *
 * A tap resolves to the English word under the pointer, expressed as an
 * English-text range inside its paragraph so it can be anchored exactly like a
 * selection-driven lookup.
 */

const TEXT_NODE = 3;

const WORD_CHAR = /[A-Za-z']/;
const LETTER = /[A-Za-z]/;

/** Glosses, translation slots, reader chrome, and links never resolve as words. */
const NON_WORD_SELECTOR = '[data-inline-gloss], [data-bilingual-translation], [data-reader-ui], a';

/** Single letters ("a", "I") are skipped — a lookup for them is noise. */
export const MIN_TAPPED_WORD_LENGTH = 2;

/** Tolerance around a word's box, so a tap on a letter edge still counts. */
const TAP_RECT_SLOP_PX = 4;

export type TappedWord = {
  word: string;
  paragraphEl: HTMLElement;
  textNode: Text;
  /** Offsets inside `textNode`. */
  start: number;
  end: number;
  /** Live box of the word, used for hit-testing and card placement. */
  rect: DOMRect;
};

type CaretPoint = { node: Node; offset: number } | null;

type CaretDocument = Document & {
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
};

/**
 * Word span around a caret offset inside one text node. The character after
 * the caret wins, then the one before it, so a tap on a letter edge still
 * resolves; wrapping apostrophes ("dogs'", "'tis") are dropped while inner
 * ones ("don't") are kept.
 */
export function wordSpanAt(data: string, offset: number): { start: number; end: number } | null {
  if (offset < 0 || offset > data.length) return null;

  let probe = -1;
  if (offset < data.length && WORD_CHAR.test(data[offset]!)) {
    probe = offset;
  } else if (offset > 0 && WORD_CHAR.test(data[offset - 1]!)) {
    probe = offset - 1;
  }
  if (probe < 0) return null;

  let start = probe;
  while (start > 0 && WORD_CHAR.test(data[start - 1]!)) start -= 1;
  let end = probe + 1;
  while (end < data.length && WORD_CHAR.test(data[end]!)) end += 1;

  while (start < end && !LETTER.test(data[start]!)) start += 1;
  while (end > start && !LETTER.test(data[end - 1]!)) end -= 1;

  if (end - start < MIN_TAPPED_WORD_LENGTH) return null;
  return { start, end };
}

function caretPointAt(doc: Document, clientX: number, clientY: number): CaretPoint {
  const caretDoc = doc as CaretDocument;
  const range = caretDoc.caretRangeFromPoint?.(clientX, clientY);
  if (range) {
    return { node: range.startContainer, offset: range.startOffset };
  }
  // Firefox has no caretRangeFromPoint.
  const position = caretDoc.caretPositionFromPoint?.(clientX, clientY);
  if (position) {
    return { node: position.offsetNode, offset: position.offset };
  }
  return null;
}

function wordRect(textNode: Text, start: number, end: number): DOMRect | null {
  const doc = textNode.ownerDocument;
  if (!doc) return null;
  try {
    const range = doc.createRange();
    range.setStart(textNode, start);
    range.setEnd(textNode, end);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return null;
    return rect;
  } catch {
    return null;
  }
}

/** English word under the pointer, or null when the tap hit no word. */
export function resolveTappedWord(article: HTMLElement, clientX: number, clientY: number): TappedWord | null {
  const doc = article.ownerDocument;
  if (!doc) return null;

  const point = caretPointAt(doc, clientX, clientY);
  if (!point || point.node.nodeType !== TEXT_NODE || !article.contains(point.node)) return null;

  const textNode = point.node as Text;
  const parent = textNode.parentElement;
  if (!parent || parent.closest(NON_WORD_SELECTOR)) return null;

  const paragraphEl = parent.closest<HTMLElement>('[data-p]');
  if (!paragraphEl) return null;

  const span = wordSpanAt(textNode.data, point.offset);
  if (!span) return null;

  // The caret snaps to the nearest character boundary, so a tap in a gap
  // between words still reports a word edge. Require the pointer to be inside
  // the word's own box: gaps, line spacing, punctuation, and margins stay
  // "blank" and keep dismissing instead of looking words up.
  const rect = wordRect(textNode, span.start, span.end);
  if (!rect) return null;
  if (
    clientX < rect.left - TAP_RECT_SLOP_PX ||
    clientX > rect.right + TAP_RECT_SLOP_PX ||
    clientY < rect.top - TAP_RECT_SLOP_PX ||
    clientY > rect.bottom + TAP_RECT_SLOP_PX
  ) {
    return null;
  }

  return {
    word: textNode.data.slice(span.start, span.end),
    paragraphEl,
    textNode,
    start: span.start,
    end: span.end,
    rect,
  };
}
