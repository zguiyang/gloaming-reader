/** Paragraph ordinals intersecting the viewport, expanded for prefetch. */
const RANGE_PAD_PARAGRAPHS = 2;

export type VisibleParagraphRange = {
  fromParagraph: number;
  toParagraph: number;
};

/**
 * Inclusive `data-p` range for paragraphs that intersect the viewport, plus a
 * small pad so scrolling does not flash unmarked text.
 */
export function visibleParagraphRange(root: ParentNode | null, viewportHeight: number): VisibleParagraphRange | null {
  if (!root) {
    return null;
  }
  const paragraphs = Array.from(root.querySelectorAll<HTMLElement>('[data-p]'));
  if (paragraphs.length === 0) {
    return null;
  }

  let from = Number.POSITIVE_INFINITY;
  let to = Number.NEGATIVE_INFINITY;
  for (const element of paragraphs) {
    const rect = element.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= viewportHeight) {
      continue;
    }
    const index = Number(element.getAttribute('data-p'));
    if (!Number.isFinite(index)) {
      continue;
    }
    from = Math.min(from, index);
    to = Math.max(to, index);
  }

  if (!Number.isFinite(from)) {
    return null;
  }

  const maxIndex = paragraphs.reduce((max, el) => {
    const index = Number(el.getAttribute('data-p'));
    return Number.isFinite(index) ? Math.max(max, index) : max;
  }, 0);

  return {
    fromParagraph: Math.max(0, from - RANGE_PAD_PARAGRAPHS),
    toParagraph: Math.min(maxIndex, to + RANGE_PAD_PARAGRAPHS),
  };
}
