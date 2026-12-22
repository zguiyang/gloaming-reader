import * as cheerio from 'cheerio';
import model from 'wink-eng-lite-web-model';
import winkNLP from 'wink-nlp';

import { HARD_WORDS_DEFAULT_RANK_THRESHOLD, type HardWordItem, type HardWordsRange } from '@/shared/reader';

import { lemmaRankForLemma } from '@/server/domains/reading/stats';

const nlp = winkNLP(model, ['pos']);
const its = nlp.its;

/** Same skip semantics as reader `englishTextOf` / inline gloss anchors. */
const SKIP_ATTRS = new Set(['data-bilingual-translation', 'data-inline-gloss']);

const MIN_WORD_LENGTH = 2;
const LETTER = /[A-Za-z]/;

type WinkToken = { out: (feature: unknown) => unknown };

export function englishPlainFromParagraphHtml(paragraphHtml: string): string {
  const $ = cheerio.load(paragraphHtml, null, false);
  const root = $.root().children().first();
  if (!root.length) {
    return '';
  }
  return collectEnglishPlain(root[0]);
}

type HtmlNode = {
  type?: string;
  data?: string;
  name?: string;
  attribs?: Record<string, string>;
  children?: HtmlNode[];
};

function shouldSkipElement(el: HtmlNode): boolean {
  if (el.type !== 'tag') {
    return false;
  }
  const attribs = el.attribs ?? {};
  for (const attr of SKIP_ATTRS) {
    if (attr in attribs) {
      return true;
    }
  }
  return false;
}

function collectEnglishPlain(el: HtmlNode): string {
  if (el.type === 'text') {
    return el.data ?? '';
  }
  if (el.type !== 'tag' || shouldSkipElement(el)) {
    return '';
  }
  let out = '';
  for (const child of el.children ?? []) {
    out += collectEnglishPlain(child);
  }
  return out;
}

export function hardWordsInPlainEnglishText(
  plain: string,
  paragraphIndex: number,
  rankThreshold: number,
): HardWordItem[] {
  if (!plain.trim()) {
    return [];
  }

  const items: HardWordItem[] = [];
  let offset = 0;
  nlp
    .readDoc(plain)
    .tokens()
    .each((token: WinkToken) => {
      offset += String(token.out(its.precedingSpaces)).length;
      const start = offset;
      const surface = String(token.out(its.value));
      offset += surface.length;

      if (token.out(its.type) !== 'word') {
        return;
      }
      if (token.out(its.pos) === 'PROPN') {
        return;
      }
      const letters = surface.replace(/[^A-Za-z]/g, '');
      if (letters.length < MIN_WORD_LENGTH) {
        return;
      }
      if (!LETTER.test(surface)) {
        return;
      }
      const lemma = String(token.out(its.lemma)).toLowerCase();
      if (!lemma) {
        return;
      }
      const rank = lemmaRankForLemma(lemma);
      if (rank <= rankThreshold) {
        return;
      }
      items.push({
        word: surface,
        lemma,
        paragraphIndex,
        start,
        end: offset,
      });
    });
  return items;
}

export function resolveHardWordRankThreshold(suggestedVocabSize: number | null | undefined): number {
  if (typeof suggestedVocabSize === 'number' && suggestedVocabSize > 0) {
    return suggestedVocabSize;
  }
  return HARD_WORDS_DEFAULT_RANK_THRESHOLD;
}

export function analyzePartHardWords(bodyHtml: string, range: HardWordsRange, rankThreshold: number): HardWordItem[] {
  const $ = cheerio.load(bodyHtml.trim() || '<div></div>', null, false);
  const items: HardWordItem[] = [];

  $('[data-p]').each((_, el) => {
    const paragraphIndex = Number($(el).attr('data-p'));
    if (!Number.isFinite(paragraphIndex)) {
      return;
    }
    if (paragraphIndex < range.fromParagraph || paragraphIndex > range.toParagraph) {
      return;
    }
    const paragraphHtml = $(el).html() ?? '';
    const plain = englishPlainFromParagraphHtml(`<x>${paragraphHtml}</x>`);
    items.push(...hardWordsInPlainEnglishText(plain, paragraphIndex, rankThreshold));
  });

  return items;
}
