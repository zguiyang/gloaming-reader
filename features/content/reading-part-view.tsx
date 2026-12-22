'use client';

import DOMPurify from 'dompurify';
import { type KeyboardEvent, type MouseEvent, type ReactNode, type Ref, useMemo } from 'react';

import { AiSettingsCta } from '@/components/ai-settings-cta';
import { Button } from '@/components/ui/button';

import { t } from '@/i18n';
import type { TranslateSentenceEn } from '@/shared/translate';

import type { BilingualTranslationData } from '@/features/content/bilingual-translation';
import { type InlineGlossLabels, type InlineGlossSpec, insertInlineGlosses } from '@/features/content/inline-gloss';
import { isModelNotConfiguredMessage } from '@/lib/ai-config-guidance';
import { useLocale } from '@/lib/locale-context';
import { cn } from '@/lib/utils';

export type ReadingPartFontSize = 'sm' | 'md' | 'lg';

const FONT_CLASS: Record<ReadingPartFontSize, string> = {
  sm: 'text-lg leading-8 md:text-[18px] md:leading-8',
  md: 'text-[20px] leading-[1.8] md:leading-9',
  lg: 'text-[22px] leading-9 md:text-2xl md:leading-10',
};

export type ReadingPartViewProps = {
  html: string;
  fontSize?: ReadingPartFontSize;
  className?: string;
  /**
   * Optional desktop keyboard selection settle — learner Reader prefers
   * document-level selection listeners; admin preview may still pass this.
   */
  onArticleMouseUp?: (event: MouseEvent<HTMLElement>) => void;
  onArticleKeyUp?: (event: KeyboardEvent<HTMLElement>) => void;
  /**
   * When true, suppress iOS/WebKit touch callout and native context chrome on
   * the reading body so the learner custom selection toolbar can own the UI.
   * Scoped to this column only — page chrome keeps browser defaults.
   */
  suppressNativeSelectionChrome?: boolean;
  /** Optional content after the reading body (e.g. the learner's chapter-end footer). */
  footer?: ReactNode;
  isBilingual?: boolean;
  bilingualData?: BilingualTranslationData | null;
  focusedSentenceIndex?: number | null;
  onSentenceClick?: (index: number) => void;
  inlineGlosses?: readonly InlineGlossSpec[];
  onInlineGlossClick?: (key: string, element: HTMLElement) => void;
  /** Optional ref to `.reading-body` for imperative overlays (e.g. hard-word marks). */
  readingBodyRef?: Ref<HTMLDivElement | null>;
  onBilingualRetry?: () => void;
};

type BilingualTransformLabels = {
  pendingTranslation: string;
  missingTranslation: string;
  isStreaming: boolean;
};

function appendZhSlot(
  doc: Document,
  pairEl: HTMLElement,
  sentenceIndex: number,
  zh: string | undefined,
  labels: BilingualTransformLabels,
  isFocused: boolean,
  focusedSentenceIndex?: number | null,
) {
  const trimmedZh = zh?.trim();
  if (trimmedZh) {
    const zhSpan = doc.createElement('span');
    zhSpan.setAttribute('data-bilingual-translation', 'true');
    zhSpan.setAttribute('data-sentence-index', String(sentenceIndex));
    zhSpan.setAttribute('lang', 'zh');
    zhSpan.className = cn(
      'sentence-zh block text-sm font-sans text-muted-foreground/75 leading-relaxed mt-1 select-text transition-[opacity,color] duration-150 group-hover/sentence:text-foreground group-hover/sentence:opacity-100',
      isFocused
        ? 'text-foreground opacity-100 font-medium'
        : focusedSentenceIndex !== null && focusedSentenceIndex !== undefined
          ? 'opacity-40'
          : '',
    );
    zhSpan.textContent = trimmedZh;
    pairEl.appendChild(zhSpan);
    return;
  }

  const slotSpan = doc.createElement('span');
  slotSpan.setAttribute('data-bilingual-translation', 'true');
  slotSpan.setAttribute('data-sentence-index', String(sentenceIndex));
  slotSpan.setAttribute('data-translation-status', labels.isStreaming ? 'pending' : 'missing');
  slotSpan.setAttribute('lang', 'zh');
  slotSpan.className = cn(
    'sentence-zh block text-sm font-sans leading-relaxed mt-1 italic',
    labels.isStreaming ? 'text-muted-foreground/50' : 'text-muted-foreground/70',
  );
  slotSpan.textContent = labels.isStreaming ? labels.pendingTranslation : labels.missingTranslation;
  pairEl.appendChild(slotSpan);
}

function splitElementIntoSentences(
  doc: Document,
  el: Element,
  pSentences: TranslateSentenceEn[],
  translationsByIndex: Record<number, string>,
  labels: BilingualTransformLabels,
  focusedSentenceIndex?: number | null,
) {
  if (pSentences.length === 1) {
    const sentence = pSentences[0]!;
    const zh = translationsByIndex[sentence.index];
    const isFocused = focusedSentenceIndex === sentence.index;

    const pairEl = doc.createElement('span');
    pairEl.className = cn(
      'sentence-pair group/sentence block my-2 first:mt-0 last:mb-0 rounded-md px-1.5 py-1 transition-colors duration-150',
      isFocused
        ? 'bg-amber-500/10 dark:bg-amber-400/10 ring-1 ring-amber-500/20'
        : 'hover:bg-amber-500/10 dark:hover:bg-amber-400/10',
    );
    pairEl.setAttribute('data-sentence-pair', 'true');
    pairEl.setAttribute('data-sentence-index', String(sentence.index));

    const enSpan = doc.createElement('span');
    enSpan.className = 'sentence-en block text-foreground font-reading';
    enSpan.setAttribute('data-sentence-index', String(sentence.index));

    while (el.firstChild) {
      enSpan.appendChild(el.firstChild);
    }
    pairEl.appendChild(enSpan);

    appendZhSlot(doc, pairEl, sentence.index, zh, labels, isFocused, focusedSentenceIndex);

    el.appendChild(pairEl);
    return;
  }

  const textNodes: Text[] = [];
  const showText = typeof NodeFilter !== 'undefined' ? NodeFilter.SHOW_TEXT : 4;
  const walker = doc.createTreeWalker(el, showText);
  let curr = walker.nextNode();
  while (curr) {
    if (curr.nodeType === (typeof Node !== 'undefined' ? Node.TEXT_NODE : 3)) {
      textNodes.push(curr as Text);
    }
    curr = walker.nextNode();
  }

  if (textNodes.length === 0) {
    return;
  }

  let fullText = '';
  const nodeRanges: { node: Text; start: number; end: number }[] = [];
  for (const node of textNodes) {
    const start = fullText.length;
    fullText += node.data;
    nodeRanges.push({ node, start, end: fullText.length });
  }

  let searchPos = 0;
  const sentenceCharRanges: { start: number; end: number; sentence: TranslateSentenceEn }[] = [];

  for (const s of pSentences) {
    let idx = fullText.indexOf(s.en, searchPos);
    if (idx === -1) {
      const normalizedEn = s.en.replace(/\s+/g, ' ').trim();
      const slice = fullText.slice(searchPos);
      const approx = slice.indexOf(normalizedEn);
      if (approx !== -1) {
        idx = searchPos + approx;
      }
    }

    if (idx !== -1) {
      sentenceCharRanges.push({
        start: idx,
        end: idx + s.en.length,
        sentence: s,
      });
      searchPos = idx + s.en.length;
    }
  }

  if (sentenceCharRanges.length !== pSentences.length) {
    // Fallback: If exact range matching failed, append translations sequentially to avoid broken rendering
    const fallbackContainer = doc.createElement('div');
    fallbackContainer.className = 'mt-1 mb-2 space-y-1';
    for (const s of pSentences) {
      const zh = translationsByIndex[s.index];
      const trimmedZh = zh?.trim();
      const fallbackZh = doc.createElement('div');
      fallbackZh.setAttribute('data-bilingual-translation', 'true');
      fallbackZh.setAttribute('data-sentence-index', String(s.index));
      fallbackZh.setAttribute('lang', 'zh');
      if (trimmedZh) {
        fallbackZh.className = 'text-sm font-sans text-muted-foreground/75 leading-relaxed select-text';
        fallbackZh.textContent = trimmedZh;
      } else {
        fallbackZh.setAttribute('data-translation-status', labels.isStreaming ? 'pending' : 'missing');
        fallbackZh.className = cn(
          'text-sm font-sans leading-relaxed italic',
          labels.isStreaming ? 'text-muted-foreground/50' : 'text-muted-foreground/70',
        );
        fallbackZh.textContent = labels.isStreaming ? labels.pendingTranslation : labels.missingTranslation;
      }
      fallbackContainer.appendChild(fallbackZh);
    }
    if (fallbackContainer.childNodes.length > 0) {
      el.insertAdjacentElement('afterend', fallbackContainer);
    }
    return;
  }

  function getNodeAndOffset(pos: number): { node: Text; offset: number } {
    for (const item of nodeRanges) {
      if (pos >= item.start && pos <= item.end) {
        return { node: item.node, offset: Math.min(item.node.data.length, Math.max(0, pos - item.start)) };
      }
    }
    const last = nodeRanges[nodeRanges.length - 1]!;
    return { node: last.node, offset: last.node.data.length };
  }

  const pairs: HTMLElement[] = [];
  for (const { start, end, sentence } of sentenceCharRanges) {
    const isFocused = focusedSentenceIndex === sentence.index;
    const pairEl = doc.createElement('span');
    pairEl.className = cn(
      'sentence-pair group/sentence block my-2 first:mt-0 last:mb-0 rounded-md px-1.5 py-1 transition-colors duration-150',
      isFocused
        ? 'bg-amber-500/10 dark:bg-amber-400/10 ring-1 ring-amber-500/20'
        : 'hover:bg-amber-500/10 dark:hover:bg-amber-400/10',
    );
    pairEl.setAttribute('data-sentence-pair', 'true');
    pairEl.setAttribute('data-sentence-index', String(sentence.index));

    const enSpan = doc.createElement('span');
    enSpan.className = 'sentence-en block text-foreground font-reading';
    enSpan.setAttribute('data-sentence-index', String(sentence.index));

    let isAppended = false;
    if (doc.createRange) {
      try {
        const range = doc.createRange();
        const startPoint = getNodeAndOffset(start);
        const endPoint = getNodeAndOffset(end);
        range.setStart(startPoint.node, startPoint.offset);
        range.setEnd(endPoint.node, endPoint.offset);
        const cloned = range.cloneContents();
        if (cloned.childNodes.length > 0 && (cloned.textContent?.length ?? 0) > 0) {
          enSpan.appendChild(cloned);
          isAppended = true;
        }
      } catch {
        // ignore and fallback
      }
    }
    if (!isAppended) {
      enSpan.textContent = sentence.en;
    }
    pairEl.appendChild(enSpan);

    const zh = translationsByIndex[sentence.index];
    appendZhSlot(doc, pairEl, sentence.index, zh, labels, isFocused, focusedSentenceIndex);

    pairs.push(pairEl);
  }

  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
  for (const pair of pairs) {
    el.appendChild(pair);
  }
}

function sanitizeHtml(html: string): string {
  // DOMPurify needs a browser DOM. Server rendering has no sanitizer available,
  // and reading HTML is fetched client-side, so fail closed instead of emitting
  // raw (potentially EPUB-authored) markup into the SSR payload.
  if (typeof window === 'undefined' || typeof DOMPurify?.sanitize !== 'function') {
    return '';
  }
  return DOMPurify.sanitize(html);
}

export function transformBilingualHtml(
  html: string,
  options: {
    isBilingual?: boolean;
    bilingualData?: BilingualTranslationData | null;
    focusedSentenceIndex?: number | null;
    parserDoc?: Document;
    labels: BilingualTransformLabels;
    inlineGlosses?: readonly InlineGlossSpec[];
    inlineGlossLabels?: InlineGlossLabels;
  },
): string {
  const {
    isBilingual = false,
    bilingualData,
    focusedSentenceIndex,
    parserDoc,
    labels,
    inlineGlosses = [],
    inlineGlossLabels,
  } = options;
  const sanitizedHtml = sanitizeHtml(html);
  const sentences = bilingualData?.sentences ?? [];
  const shouldSplitBilingual = Boolean(isBilingual && bilingualData && sentences.length > 0);
  const hasInlineGlosses = inlineGlosses.length > 0;
  if ((!shouldSplitBilingual && !hasInlineGlosses) || !sanitizedHtml) {
    return sanitizedHtml;
  }

  let doc = parserDoc;
  if (!doc) {
    if (typeof DOMParser === 'undefined') {
      return sanitizedHtml;
    }
    const parser = new DOMParser();
    doc = parser.parseFromString(sanitizedHtml, 'text/html');
  }

  if (shouldSplitBilingual && bilingualData) {
    const { translationsByIndex } = bilingualData;
    const sentencesByParagraph = new Map<number, TranslateSentenceEn[]>();
    for (const sentence of sentences) {
      const list = sentencesByParagraph.get(sentence.paragraphIndex) ?? [];
      list.push(sentence);
      sentencesByParagraph.set(sentence.paragraphIndex, list);
    }

    doc.querySelectorAll('[data-p]').forEach((el) => {
      const pIndex = Number(el.getAttribute('data-p'));
      const pSentences = sentencesByParagraph.get(pIndex);
      if (pSentences && pSentences.length > 0) {
        splitElementIntoSentences(doc!, el, pSentences, translationsByIndex, labels, focusedSentenceIndex);
      }
    });
  }

  if (hasInlineGlosses && inlineGlossLabels) {
    insertInlineGlosses(doc, inlineGlosses, inlineGlossLabels);
  }

  return doc.body.innerHTML;
}

/**
 * Pure reading typography shared by the learner Reader and the admin preview —
 * the single place that renders normalized reading HTML in a reading column.
 * Outer article is chrome (column width + padding); `.reading-body` is a
 * scoped document-flow surface — spacing comes from content tags, not flex gap.
 */
export function ReadingPartView({
  html,
  fontSize = 'md',
  className,
  onArticleMouseUp,
  onArticleKeyUp,
  suppressNativeSelectionChrome = false,
  footer,
  isBilingual = false,
  bilingualData,
  focusedSentenceIndex,
  onSentenceClick,
  inlineGlosses,
  onInlineGlossClick,
  readingBodyRef,
  onBilingualRetry,
}: ReadingPartViewProps) {
  const { locale } = useLocale();
  const bilingualLabels = useMemo(
    () => ({
      pendingTranslation: t(locale, 'content.reader.bilingual.sentencePending'),
      missingTranslation: t(locale, 'content.reader.bilingual.sentenceMissing'),
      isStreaming: Boolean(bilingualData?.isStreaming),
    }),
    [locale, bilingualData?.isStreaming],
  );
  const inlineGlossLabels = useMemo<InlineGlossLabels>(
    () => ({
      loadingAria: t(locale, 'content.reader.dictionary.inlineGlossLoading'),
      notFound: t(locale, 'content.reader.dictionary.inlineGlossNotFound'),
      error: t(locale, 'content.reader.dictionary.inlineGlossError'),
    }),
    [locale],
  );

  const renderedHtml = useMemo(
    () =>
      transformBilingualHtml(html, {
        isBilingual,
        bilingualData,
        focusedSentenceIndex,
        labels: bilingualLabels,
        inlineGlosses,
        inlineGlossLabels,
      }),
    [html, isBilingual, bilingualData, focusedSentenceIndex, bilingualLabels, inlineGlosses, inlineGlossLabels],
  );

  const missingTranslationCount = useMemo(() => {
    if (!isBilingual || !bilingualData || bilingualData.isLoading || bilingualData.isStreaming || bilingualData.error) {
      return 0;
    }
    return bilingualData.sentences.filter((sentence) => !bilingualData.translationsByIndex[sentence.index]?.trim())
      .length;
  }, [isBilingual, bilingualData]);

  const handleArticleClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null;
    const glossEl = target?.closest<HTMLElement>('[data-inline-gloss]');
    if (glossEl) {
      const key = glossEl.getAttribute('data-inline-gloss-key');
      if (key && onInlineGlossClick) {
        event.stopPropagation();
        onInlineGlossClick(key, glossEl);
      }
      return;
    }
    if (!onSentenceClick) return;
    const sentenceEl = target?.closest('[data-sentence-index]');
    if (sentenceEl) {
      const idxAttr = sentenceEl.getAttribute('data-sentence-index');
      if (idxAttr) {
        onSentenceClick(Number(idxAttr));
      }
    }
  };

  const handleArticleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target as HTMLElement | null;
    const glossEl = target?.closest<HTMLElement>('[data-inline-gloss]');
    if (!glossEl || !onInlineGlossClick) return;
    const key = glossEl.getAttribute('data-inline-gloss-key');
    if (!key) return;
    event.preventDefault();
    onInlineGlossClick(key, glossEl);
  };

  return (
    <article
      onMouseUp={onArticleMouseUp}
      onKeyUp={onArticleKeyUp}
      tabIndex={onArticleKeyUp || suppressNativeSelectionChrome ? 0 : undefined}
      aria-label={onArticleKeyUp || suppressNativeSelectionChrome ? t(locale, 'content.reader.readingArea') : undefined}
      onClick={handleArticleClick}
      onKeyDown={handleArticleKeyDown}
      className={cn(
        // Readest-aligned page insets: 16/20 L-R, compact top; large pb clears TTS/chrome.
        'mx-auto w-full max-w-reading-column px-4 pb-24 pt-6 md:px-5 md:pt-8',
        FONT_CLASS[fontSize],
        (onArticleKeyUp || suppressNativeSelectionChrome) &&
          'focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2',
        className,
      )}
    >
      {isBilingual && bilingualData?.isLoading ? (
        <p className="mb-4 text-center text-sm text-muted-foreground" role="status">
          {t(locale, 'content.reader.bilingual.loading')}
        </p>
      ) : null}

      {isBilingual && bilingualData?.error ? (
        <div
          className="mb-4 rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-center text-sm text-destructive"
          role="alert"
        >
          <p>{bilingualData.error || t(locale, 'content.reader.bilingual.error')}</p>
          {isModelNotConfiguredMessage(bilingualData.error) ? (
            <div className="mt-2">
              <AiSettingsCta className="text-destructive" />
            </div>
          ) : null}
          {onBilingualRetry ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2 h-8 rounded-lg text-xs"
              onClick={onBilingualRetry}
            >
              {t(locale, 'content.reader.bilingual.retry')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {isBilingual && missingTranslationCount > 0 ? (
        <div
          className="mb-4 flex flex-col items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-center text-sm text-foreground/90 sm:flex-row sm:justify-between sm:text-left"
          role="status"
        >
          <p>{t(locale, 'content.reader.bilingual.partialMissing', { count: missingTranslationCount })}</p>
          {onBilingualRetry ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 shrink-0 rounded-lg text-xs"
              onClick={onBilingualRetry}
            >
              {t(locale, 'content.reader.bilingual.retry')}
            </Button>
          ) : null}
        </div>
      ) : null}

      <div
        ref={readingBodyRef}
        // Reading content is English (system UI locale may be zh-CN); lang="en"
        // scopes hyphenation and screen-reader pronunciation to the content.
        lang="en"
        className={cn(
          'reading-body font-reading text-foreground/90 text-pretty selection:bg-accent selection:text-brand-deep',
          // iOS/WebKit: suppress native callout inside reading text only.
          suppressNativeSelectionChrome && '[-webkit-touch-callout:none]',
        )}
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />

      {footer}
    </article>
  );
}
