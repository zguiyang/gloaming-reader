import type { HardWordItem } from '@/shared/reader';

export type HardWordListEntry = {
  lemma: string;
  /** Surface form shown in the list (first occurrence in reading order). */
  word: string;
  /** First highlighted occurrence — used to scroll the reading column. */
  anchor: HardWordItem;
};

/** Collapse viewport hard-word hits to one row per lemma (document order). */
export function dedupeHardWordsByLemma(items: readonly HardWordItem[]): HardWordListEntry[] {
  const seen = new Set<string>();
  const entries: HardWordListEntry[] = [];
  const ordered = [...items].sort((a, b) => a.paragraphIndex - b.paragraphIndex || a.start - b.start);
  for (const item of ordered) {
    const key = item.lemma.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    entries.push({ lemma: item.lemma, word: item.word, anchor: item });
  }
  return entries;
}
