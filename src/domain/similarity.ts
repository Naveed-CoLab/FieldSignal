import { extractConcepts, negatedConcepts, type SymptomDictionary, STARTER_DICTIONARY } from './dictionary';
import { charNgrams, wordNgrams } from './normalize';
import type { PairFeatures } from './types';

/**
 * Pair scoring (docs/04_SIGNAL_ENGINE.md, step 3).
 * Deterministic and explainable: every number can be traced to tokens and dictionary entries.
 */

export const FEATURE_WEIGHTS = { concept: 0.5, word: 0.3, char: 0.2 } as const;

type Vector = Map<string, number>;

/** TF-IDF vectors with smoothed IDF: idf = ln((1 + N) / (1 + df)) + 1. */
export function tfidfVectors(docs: string[][]): Vector[] {
  const n = docs.length;
  const df = new Map<string, number>();
  for (const d of docs) for (const term of new Set(d)) df.set(term, (df.get(term) ?? 0) + 1);
  return docs.map((d) => {
    const tf = new Map<string, number>();
    for (const term of d) tf.set(term, (tf.get(term) ?? 0) + 1);
    const v: Vector = new Map();
    for (const [term, count] of tf) v.set(term, count * (Math.log((1 + n) / (1 + (df.get(term) ?? 0))) + 1));
    return v;
  });
}

export function cosine(a: Vector, b: Vector): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, x] of a) {
    na += x * x;
    const y = b.get(k);
    if (y !== undefined) dot += x * y;
  }
  for (const y of b.values()) nb += y * y;
  return na === 0 || nb === 0 ? 0 : dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export interface ScoredDoc {
  id: string;
  text: string;
}

/** Precomputed vectors and concepts for a set of documents sharing one IDF corpus. */
export interface Corpus {
  ids: string[];
  word: Vector[];
  char: Vector[];
  concepts: Set<string>[];
  /** Concepts each document explicitly negates or sets aside. */
  negated: Set<string>[];
  index: Map<string, number>;
}

export function buildCorpus(docs: ScoredDoc[], dictionary: SymptomDictionary = STARTER_DICTIONARY): Corpus {
  return {
    ids: docs.map((d) => d.id),
    word: tfidfVectors(docs.map((d) => wordNgrams(d.text))),
    char: tfidfVectors(docs.map((d) => charNgrams(d.text))),
    concepts: docs.map((d) => new Set(extractConcepts(d.text, dictionary).map((c) => c.concept))),
    negated: docs.map((d) => new Set(negatedConcepts(d.text, dictionary))),
    index: new Map(docs.map((d, i) => [d.id, i])),
  };
}

const round = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Features for one pair.
 * - conceptMatch: Jaccard overlap of curated symptom concepts.
 * - contextCompatibility: 0 when one side negates or sets aside a concept the other asserts, otherwise 1.
 * - composite: weighted sum times the context gate. When neither side has a curated
 *   concept, the pair is scored on lexical evidence only and flagged as a fallback.
 */
export function pairFeatures(corpus: Corpus, idA: string, idB: string): PairFeatures {
  const i = corpus.index.get(idA);
  const j = corpus.index.get(idB);
  if (i === undefined || j === undefined) throw new Error(`Unknown document id: ${i === undefined ? idA : idB}`);

  const ca = corpus.concepts[i]!;
  const cb = corpus.concepts[j]!;
  const shared = [...ca].filter((c) => cb.has(c));
  const union = new Set([...ca, ...cb]);
  const lexicalFallback = union.size === 0;
  const conceptMatch = lexicalFallback ? 0 : shared.length / union.size;

  const wordSimilarity = cosine(corpus.word[i]!, corpus.word[j]!);
  const charSimilarity = cosine(corpus.char[i]!, corpus.char[j]!);
  // Conflict only when one side sets aside a concept that the other side asserts.
  // A negated mention of some unrelated symptom elsewhere in a long document does not gate the pair.
  const conflicts = (negated: Set<string>, own: Set<string>, other: Set<string>) =>
    [...negated].some((concept) => other.has(concept) && !own.has(concept));
  const contextCompatibility =
    conflicts(corpus.negated[i]!, ca, cb) || conflicts(corpus.negated[j]!, cb, ca) ? 0 : 1;

  const lexical = lexicalFallback
    ? // Renormalise over the lexical features only; never treat "no concept" as evidence of mismatch.
      (FEATURE_WEIGHTS.word * wordSimilarity + FEATURE_WEIGHTS.char * charSimilarity) /
      (FEATURE_WEIGHTS.word + FEATURE_WEIGHTS.char)
    : FEATURE_WEIGHTS.concept * conceptMatch +
      FEATURE_WEIGHTS.word * wordSimilarity +
      FEATURE_WEIGHTS.char * charSimilarity;

  return {
    a: idA,
    b: idB,
    conceptMatch: round(conceptMatch),
    wordSimilarity: round(wordSimilarity),
    charSimilarity: round(charSimilarity),
    contextCompatibility,
    composite: round(lexical * contextCompatibility),
    sharedConcepts: shared.sort(),
    lexicalFallback,
  };
}
