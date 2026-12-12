/**
 * History ranking (docs/05_ATLASSIAN_MATCHING_SPEC.md).
 * Search is responsible for recall; this module only orders and explains what was retrieved.
 * A ranking score is not a probability.
 */

export const RANKING_WEIGHTS = {
  text: 0.4,
  component: 0.25,
  product: 0.15,
  date: 0.1,
  documentType: 0.1,
} as const;

export type FeatureName = keyof typeof RANKING_WEIGHTS;

/** null means "unavailable": excluded from numerator and denominator. 0 means a known mismatch. */
export type FeatureValues = Record<FeatureName, number | null>;

export type EvidenceTier = 'structured_field' | 'label' | 'summary' | 'description' | 'unavailable';

export interface RankedCandidate<T> {
  item: T;
  /** null when no meaningful feature was available: "unranked - insufficient metadata". */
  score: number | null;
  features: FeatureValues;
  available: FeatureName[];
  unavailable: FeatureName[];
  /** For display: "based on N of 5 features". */
  coverage: string;
  caveat: string;
}

export const RETRIEVAL_CAVEAT = 'Retrieval match - not confirmation of the same failure mode.';

const FEATURES = Object.keys(RANKING_WEIGHTS) as FeatureName[];
const round = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Weighted mean over available features only.
 *
 * `weakPositive` names features whose value is weak supporting evidence, such as a component
 * that is only mentioned in text. With renormalisation, a weak mention (0.3 to 0.4) would score a
 * result LOWER than having no evidence at all. A weak positive is therefore left out of the mean
 * whenever including it would reduce the score. It still counts as available evidence for coverage.
 */
export function rankingScore(
  features: FeatureValues,
  weakPositive: readonly FeatureName[] = [],
): { score: number | null; available: FeatureName[] } {
  const available = FEATURES.filter((f) => features[f] !== null);
  if (available.length === 0) return { score: null, available };
  for (const f of available) {
    const v = features[f]!;
    if (v < 0 || v > 1) throw new Error(`Feature ${f} must be in [0,1], got ${v}`);
  }
  const mean = (names: FeatureName[]): number | null => {
    if (names.length === 0) return null;
    let num = 0;
    let den = 0;
    for (const f of names) {
      num += RANKING_WEIGHTS[f] * features[f]!;
      den += RANKING_WEIGHTS[f];
    }
    return num / den;
  };

  let used = available;
  for (const f of weakPositive) {
    if (!used.includes(f) || features[f]! <= 0) continue;
    const without = mean(used.filter((x) => x !== f));
    if (without !== null && features[f]! < without) used = used.filter((x) => x !== f);
  }
  return { score: round(mean(used)!), available };
}

/** Scores closer than this are treated as similar, and coverage decides the order. */
const SIMILAR_SCORE = 0.05;

/**
 * Rank retrieved candidates. Unranked items go last. When two scores are similar,
 * the candidate backed by more features comes first.
 */
export function rankCandidates<T>(
  candidates: { item: T; features: FeatureValues; weakPositive?: readonly FeatureName[] }[],
): RankedCandidate<T>[] {
  const ranked = candidates.map(({ item, features, weakPositive }) => {
    const { score, available } = rankingScore(features, weakPositive);
    return {
      item,
      score,
      features,
      available,
      unavailable: FEATURES.filter((f) => !available.includes(f)),
      coverage: `based on ${available.length} of ${FEATURES.length} features`,
      caveat: RETRIEVAL_CAVEAT,
    };
  });
  return ranked.sort((a, b) => {
    if (a.score === null || b.score === null) return a.score === null ? (b.score === null ? 0 : 1) : -1;
    if (Math.abs(a.score - b.score) <= SIMILAR_SCORE && a.available.length !== b.available.length) {
      return b.available.length - a.available.length;
    }
    return b.score - a.score;
  });
}

/** component_match: exact structured match 1; approved alias 0.7; weak narrative mention 0.4; checked mismatch 0. */
export function componentMatch(tier: EvidenceTier, relation: 'exact' | 'alias' | 'mismatch'): number | null {
  if (tier === 'unavailable') return null;
  if (relation === 'mismatch') return 0;
  if (tier === 'summary' || tier === 'description') return 0.4;
  return relation === 'exact' ? 1 : 0.7;
}

/** product_match: exact identifier 1; family-only 0.5; weak text mention 0.3; checked mismatch 0. */
export function productMatch(tier: EvidenceTier, relation: 'exact' | 'family' | 'mismatch'): number | null {
  if (tier === 'unavailable') return null;
  if (relation === 'mismatch') return 0;
  if (tier === 'summary' || tier === 'description') return 0.3;
  return relation === 'exact' ? 1 : 0.5;
}

const DAY_MS = 86_400_000;

/** date_context: within the signal window 1; within one year 0.5; older 0.2; missing date unavailable. */
export function dateContext(candidateDate: string | null, windowStart: string, windowEnd: string): number | null {
  if (!candidateDate) return null;
  const t = Date.parse(candidateDate);
  if (Number.isNaN(t)) return null;
  const start = Date.parse(windowStart);
  const end = Date.parse(windowEnd);
  if (t >= start && t <= end) return 1;
  const gap = t < start ? start - t : t - end;
  return gap <= 365 * DAY_MS ? 0.5 : 0.2;
}

/** document_type_relevance: configured relevant type 1; related 0.5; unrelated known type 0; unknown unavailable. */
export function documentTypeRelevance(
  type: string | null,
  relevant: readonly string[],
  related: readonly string[],
): number | null {
  if (!type) return null;
  if (relevant.includes(type)) return 1;
  if (related.includes(type)) return 0.5;
  return 0;
}
