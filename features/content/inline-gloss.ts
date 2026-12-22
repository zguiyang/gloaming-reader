import type { DictionaryEntry } from '@/shared/dictionary';

export type InlineGlossStatus = 'loading' | 'ready' | 'notFound' | 'error';

export type InlineGlossAnchor = {
  paragraphIndex: number;
  start: number;
  end: number;
};

export type InlineGlossSpec = {
  key: string;
  paragraphIndex: number;
  start: number;
  end: number;
  status: InlineGlossStatus;
  text?: string;
};

export type InlineGlossRequest = {
  key: string;
  word: string;
  anchor: InlineGlossAnchor;
};

export type InlineGlossQuerySnapshot = {
  isPending: boolean;
  isError: boolean;
  data: DictionaryEntry | null | undefined;
};

export type InlineGlossLabels = {
  loadingAria: string;
  notFound: string;
  error: string;
};

/** Bilingual translations and previously inserted glosses never count as English reading text. */
export const INLINE_GLOSS_SKIP_SELECTOR = '[data-bilingual-translation], [data-inline-gloss]';

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

const INLINE_GLOSS_BASE_CLASS =
  'inline-gloss mx-1 cursor-pointer select-none font-sans text-[0.8em] font-medium not-italic align-baseline text-brand-deep hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

const INLINE_GLOSS_STATUS_CLASS: Record<InlineGlossStatus, string> = {
  loading: 'opacity-60',
  ready: '',
  notFound: 'opacity-70 underline decoration-dotted underline-offset-2',
  error: 'opacity-70 underline decoration-dotted underline-offset-2',
};

export function inlineGlossKey(anchor: InlineGlossAnchor): string {
  return `${anchor.paragraphIndex}:${anchor.start}:${anchor.end}`;
}

/**
 * Keep exactly one short sense: first line, first semicolon-delimited segment,
 * no wrapping punctuation. Model output is instructed to be single-sense, but
 * dictionary glosses can still carry multi-sense strings like "你好；喂".
 */
export function normalizeInlineGlossText(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const firstLine = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return null;
  const single = firstLine.split(/[;；]/)[0]?.trim() ?? '';
  const cleaned = single.replace(/^[-–—:：\s]+|[\s。.,，;；:：]+$/g, '');
  return cleaned || null;
}

function isEchoOfWord(gloss: string, word: string): boolean {
  return gloss.trim().toLowerCase() === word.trim().toLowerCase();
}

/**
 * Inline gloss priority:
 * 1. Request-scoped contextual sense produced by dictionary enrichment (glossZh).
 * 2. Fallback: the first Chinese dictionary definition, still single-sense.
 */
export function pickInlineGloss(entry: DictionaryEntry | null | undefined, word: string): string | null {
  if (!entry) return null;

  const contextual = normalizeInlineGlossText(entry.contextExamples?.[0]?.glossZh);
  if (contextual && !isEchoOfWord(contextual, word)) {
    return contextual;
  }

  for (const meaning of entry.meanings) {
    for (const definition of meaning.definitions) {
      const zh = normalizeInlineGlossText(definition.definitionZh);
      if (zh && !isEchoOfWord(zh, word)) {
        return zh;
      }
    }
  }

  return null;
}

export function buildInlineGlossSpecs(
  requests: readonly InlineGlossRequest[],
  snapshots: readonly InlineGlossQuerySnapshot[],
): InlineGlossSpec[] {
  return requests.map((request, index) => {
    const snapshot = snapshots[index];
    const base = {
      key: request.key,
      paragraphIndex: request.anchor.paragraphIndex,
      start: request.anchor.start,
      end: request.anchor.end,
    };

    if (!snapshot || snapshot.isPending) {
      return { ...base, status: 'loading' as const };
    }
    if (snapshot.isError) {
      return { ...base, status: 'error' as const };
    }

    const text = pickInlineGloss(snapshot.data, request.word);
    if (text) {
      return { ...base, status: 'ready' as const, text };
    }
    return { ...base, status: 'notFound' as const };
  });
}

function collectEligibleTextNodes(node: Node, out: Text[]): void {
  if (node.nodeType === TEXT_NODE) {
    out.push(node as Text);
    return;
  }
  if (node.nodeType === ELEMENT_NODE && (node as Element).matches(INLINE_GLOSS_SKIP_SELECTOR)) {
    return;
  }
  for (let child = node.firstChild; child; child = child.nextSibling) {
    collectEligibleTextNodes(child, out);
  }
}

/** English reading text of a paragraph, excluding translations and inline glosses. */
export function englishTextOf(root: Node): string {
  const nodes: Text[] = [];
  collectEligibleTextNodes(root, nodes);
  return nodes.map((node) => node.data).join('');
}

function countEnglishTextLength(node: Node): number {
  if (node.nodeType === TEXT_NODE) {
    return (node as Text).data.length;
  }
  if (node.nodeType === ELEMENT_NODE && (node as Element).matches(INLINE_GLOSS_SKIP_SELECTOR)) {
    return 0;
  }
  let total = 0;
  for (let child = node.firstChild; child; child = child.nextSibling) {
    total += countEnglishTextLength(child);
  }
  return total;
}

/**
 * English-only character offset of a DOM boundary inside `root`. Uses a cloned
 * prefix range so element/child boundaries and split text nodes behave the same.
 */
export function englishOffsetAtBoundary(root: HTMLElement, boundaryNode: Node, boundaryOffset: number): number | null {
  const doc = root.ownerDocument;
  if (!doc) return null;
  if (boundaryNode !== root && !root.contains(boundaryNode)) return null;

  try {
    const prefix = doc.createRange();
    prefix.setStart(root, 0);
    prefix.setEnd(boundaryNode, boundaryOffset);
    return countEnglishTextLength(prefix.cloneContents());
  } catch {
    return null;
  }
}

function inlineGlossDisplayText(spec: InlineGlossSpec, labels: InlineGlossLabels): string {
  if (spec.status === 'ready') {
    return spec.text?.trim() || labels.notFound;
  }
  if (spec.status === 'loading') {
    return '…';
  }
  if (spec.status === 'error') {
    return labels.error;
  }
  return labels.notFound;
}

function createInlineGlossElement(doc: Document, spec: InlineGlossSpec, labels: InlineGlossLabels): HTMLElement {
  const span = doc.createElement('span');
  span.setAttribute('data-inline-gloss', 'true');
  span.setAttribute('data-inline-gloss-key', spec.key);
  span.setAttribute('data-inline-gloss-status', spec.status);
  span.setAttribute('data-reader-ui', 'true');
  span.setAttribute('lang', 'zh');
  span.setAttribute('role', 'button');
  span.setAttribute('tabindex', '0');
  if (spec.status === 'loading') {
    span.setAttribute('aria-label', labels.loadingAria);
  }
  span.className = [INLINE_GLOSS_BASE_CLASS, INLINE_GLOSS_STATUS_CLASS[spec.status]].filter(Boolean).join(' ');
  span.textContent = inlineGlossDisplayText(spec, labels);
  return span;
}

function insertParagraphGlosses(
  doc: Document,
  paragraphEl: Element,
  specs: readonly InlineGlossSpec[],
  labels: InlineGlossLabels,
): void {
  const textNodes: Text[] = [];
  collectEligibleTextNodes(paragraphEl, textNodes);
  if (textNodes.length === 0) return;

  const segments: Array<{ node: Text; start: number; end: number }> = [];
  let cursor = 0;
  for (const node of textNodes) {
    const start = cursor;
    cursor += node.data.length;
    segments.push({ node, start, end: cursor });
  }
  const totalLength = cursor;

  const valid = specs
    .filter(
      (spec) =>
        Number.isFinite(spec.start) &&
        Number.isFinite(spec.end) &&
        spec.start >= 0 &&
        spec.end > spec.start &&
        spec.end <= totalLength,
    )
    .sort((a, b) => b.end - a.end);

  const insertedEnds = new Set<number>();
  for (const spec of valid) {
    if (insertedEnds.has(spec.end)) continue;
    const segment = segments.find((item) => spec.end > item.start && spec.end <= item.end);
    if (!segment) continue;
    insertedEnds.add(spec.end);

    const localOffset = spec.end - segment.start;
    const node = segment.node;
    const parent = node.parentNode;
    if (!parent) continue;
    // Descending ends mean earlier insertions are always to the right, so this
    // offset stays valid within the original text node even after splitText.
    // splitText returns the *remainder* node, so the gloss must be inserted
    // before it to land exactly at the anchor end; without a split it goes
    // right after the node.
    const insertBeforeNode: Node | null =
      localOffset < node.data.length ? node.splitText(localOffset) : node.nextSibling;
    const glossEl = createInlineGlossElement(doc, spec, labels);
    parent.insertBefore(glossEl, insertBeforeNode);
  }
}

export function insertInlineGlosses(
  doc: Document,
  glosses: readonly InlineGlossSpec[],
  labels: InlineGlossLabels,
): void {
  if (glosses.length === 0) return;

  const byParagraph = new Map<number, InlineGlossSpec[]>();
  for (const spec of glosses) {
    const list = byParagraph.get(spec.paragraphIndex) ?? [];
    list.push(spec);
    byParagraph.set(spec.paragraphIndex, list);
  }

  doc.querySelectorAll('[data-p]').forEach((paragraphEl) => {
    const paragraphIndex = Number(paragraphEl.getAttribute('data-p'));
    const specs = byParagraph.get(paragraphIndex);
    if (!specs?.length) return;
    insertParagraphGlosses(doc, paragraphEl, specs, labels);
  });
}
