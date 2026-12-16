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
  return cosineWithNorms(a, b, squaredNorm(a), squaredNorm(b));
}

/** Sum of squares, added in the vector's own order so the result is the same number every time. */
function squaredNorm(v: Vector): number {
  let n = 0;
  for (const x of v.values()) n += x * x;
  return n;
}

/**
 * Cosine with the squared norms worked out once per document instead of once per pair.
 * The dot product is summed in the same order as before, so every score is unchanged.
 */
function cosineWithNorms(a: Vector, b: Vector, na: number, nb: number): number {
  if (na === 0 || nb === 0) return 0;
  let dot = 0;
  for (const [k, x] of a) {
    const y = b.get(k);
    if (y !== undefined) dot += x * y;
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export interface ScoredDoc {
  id: string;
  text: string;
}

/** Precomputed vectors and concepts for a set of documents sharing one IDF corpus. */
export interface Corpus {
  ids: string[];
  concepts: Set<string>[];
  /** Concepts each document explicitly negates or sets aside. */
  negated: Set<string>[];
  index: Map<string, number>;
  /** The same vectors as sorted id/weight arrays, for fast pair scoring. */
  wordSparse: Sparse[];
  charSparse: Sparse[];
}

/** A vector as ascending term ids with their weights, and its squared norm. */
interface Sparse {
  ids: Int32Array;
  w: Float64Array;
  norm: number;
}

/**
 * TF-IDF vectors (same weights as tfidfVectors) built straight into sorted id/weight arrays.
 * Weights and norms are computed in the same order as tfidfVectors, so every number is identical.
 */
function tfidfSparse(docs: string[][]): Sparse[] {
  const n = docs.length;
  const intern = new Map<string, number>();
  const tfs = docs.map((d) => {
    const tf = new Map<number, number>();
    for (const term of d) {
      let id = intern.get(term);
      if (id === undefined) {
        id = intern.size;
        intern.set(term, id);
      }
      tf.set(id, (tf.get(id) ?? 0) + 1);
    }
    return tf;
  });
  const df = new Int32Array(intern.size);
  for (const tf of tfs) for (const id of tf.keys()) df[id]!++;
  const idf = new Float64Array(intern.size);
  for (let id = 0; id < idf.length; id++) idf[id] = Math.log((1 + n) / (1 + df[id]!)) + 1;
  return tfs.map((tf) => {
    let norm = 0;
    for (const [id, count] of tf) {
      const x = count * idf[id]!;
      norm += x * x;
    }
    const ids = Int32Array.from(tf.keys()).sort();
    const w = new Float64Array(ids.length);
    for (let k = 0; k < ids.length; k++) w[k] = tf.get(ids[k]!)! * idf[ids[k]!]!;
    return { ids, w, norm };
  });
}

/** Cosine of two sparse vectors by walking both sorted id lists once: no hashing per pair. */
function sparseCosine(a: Sparse, b: Sparse): number {
  if (a.norm === 0 || b.norm === 0) return 0;
  let dot = 0;
  let i = 0;
  let j = 0;
  const ai = a.ids;
  const bi = b.ids;
  while (i < ai.length && j < bi.length) {
    const x = ai[i]!;
    const y = bi[j]!;
    if (x === y) {
      dot += a.w[i]! * b.w[j]!;
      i++;
      j++;
    } else if (x < y) i++;
    else j++;
  }
  return dot / (Math.sqrt(a.norm) * Math.sqrt(b.norm));
}

export function buildCorpus(docs: ScoredDoc[], dictionary: SymptomDictionary = STARTER_DICTIONARY): Corpus {
  return {
    ids: docs.map((d) => d.id),
    concepts: docs.map((d) => new Set(extractConcepts(d.text, dictionary).map((c) => c.concept))),
    negated: docs.map((d) => new Set(negatedConcepts(d.text, dictionary))),
    index: new Map(docs.map((d, i) => [d.id, i])),
    wordSparse: tfidfSparse(docs.map((d) => wordNgrams(d.text))),
    charSparse: tfidfSparse(docs.map((d) => charNgrams(d.text))),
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
  return pairFeaturesAt(corpus, i, j);
}

/** pairFeatures for documents i and j of the corpus, for callers that already know the positions. */
export function pairFeaturesAt(corpus: Corpus, i: number, j: number): PairFeatures {
  const idA = corpus.ids[i]!;
  const idB = corpus.ids[j]!;
  const ca = corpus.concepts[i]!;
  const cb = corpus.concepts[j]!;
  const shared: string[] = [];
  for (const c of ca) if (cb.has(c)) shared.push(c);
  const unionSize = ca.size + cb.size - shared.length;
  const lexicalFallback = unionSize === 0;
  const conceptMatch = lexicalFallback ? 0 : shared.length / unionSize;

  const wordSimilarity = sparseCosine(corpus.wordSparse[i]!, corpus.wordSparse[j]!);
  const charSimilarity = sparseCosine(corpus.charSparse[i]!, corpus.charSparse[j]!);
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
