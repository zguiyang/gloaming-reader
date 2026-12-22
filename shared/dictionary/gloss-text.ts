import type { DictionaryEntry } from './dictionary.ts';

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

/** True when a gloss only echoes the English word instead of translating it. */
export function isGlossEchoOfWord(gloss: string, word: string): boolean {
  return gloss.trim().toLowerCase() === word.trim().toLowerCase();
}

/** First usable single-sense Chinese gloss of a generic dictionary entry. */
export function firstDictionaryGlossZh(entry: DictionaryEntry, word: string): string | null {
  for (const meaning of entry.meanings) {
    for (const definition of meaning.definitions) {
      const zh = normalizeInlineGlossText(definition.definitionZh);
      if (zh && !isGlossEchoOfWord(zh, word)) {
        return zh;
      }
    }
  }
  return null;
}
