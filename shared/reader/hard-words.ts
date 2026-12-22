import { z } from 'zod';

/** Widest paragraph span one request may ask for, so a batch stays bounded. */
export const HARD_WORDS_MAX_RANGE_SPAN = 300;

/** Default lemma-rank cutoff when a work has no suggested vocabulary size. */
export const HARD_WORDS_DEFAULT_RANK_THRESHOLD = 5000;

/** Inclusive paragraph range (by `data-p` ordinal) the reader currently shows. */
export const hardWordsRangeSchema = z
  .object({
    fromParagraph: z.coerce.number().int().min(0),
    toParagraph: z.coerce.number().int().min(0),
  })
  .refine((range) => range.toParagraph >= range.fromParagraph, { path: ['toParagraph'] })
  .refine((range) => range.toParagraph - range.fromParagraph <= HARD_WORDS_MAX_RANGE_SPAN, {
    path: ['toParagraph'],
  });

export type HardWordsRange = z.infer<typeof hardWordsRangeSchema>;

export const hardWordsQuerySchema = hardWordsRangeSchema;

export type HardWordsQuery = z.infer<typeof hardWordsQuerySchema>;

export const hardWordItemSchema = z.object({
  /** Surface form as it appears in the text. */
  word: z.string(),
  lemma: z.string(),
  paragraphIndex: z.number().int().min(0),
  /** Offsets in the paragraph's English reading stream (`englishTextOf`). */
  start: z.number().int().min(0),
  end: z.number().int().min(0),
});

export type HardWordItem = z.infer<typeof hardWordItemSchema>;

export const hardWordsResultSchema = z.object({
  items: z.array(hardWordItemSchema),
  cached: z.boolean(),
  /** Dictionary lookups are switched off for this instance. */
  disabled: z.boolean().optional(),
});

export type HardWordsResult = z.infer<typeof hardWordsResultSchema>;
