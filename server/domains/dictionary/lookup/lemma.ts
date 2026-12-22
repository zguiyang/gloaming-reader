import model from 'wink-eng-lite-web-model';
import winkNLP from 'wink-nlp';

const nlp = winkNLP(model, ['pos', 'ner']);
const its = nlp.its;

type WinkToken = { out: (feature: unknown) => unknown };

/**
 * Lemma of a single English word, or null when the surface form is already its
 * lemma or is not one word token ("don't" tokenizes into two, so it is left
 * alone). Used to retry a dictionary lookup that missed on an inflected form.
 */
export function dictionaryLemma(word: string): string | null {
  const clean = word.trim().toLowerCase();
  if (!clean) return null;

  const lemmas: string[] = [];
  nlp
    .readDoc(clean)
    .tokens()
    .each((token: WinkToken) => {
      if (token.out(its.type) !== 'word') return;
      lemmas.push(String(token.out(its.lemma)).toLowerCase());
    });

  if (lemmas.length !== 1) return null;
  const lemma = lemmas[0]!;
  if (!lemma || lemma === clean) return null;
  return lemma;
}
