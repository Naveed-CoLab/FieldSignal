/**
 * Threshold calibration (docs/04_SIGNAL_ENGINE.md, step 3).
 * Choose the highest-recall threshold that meets a predeclared precision target on the
 * calibration set, then report performance on an untouched held-out set.
 *
 * When the benchmark is self-authored, these numbers are a regression test,
 * not evidence of field accuracy. Say so wherever they are shown.
 */

export interface LabelledScore {
  score: number;
  /** true = same underlying symptom; false = different. Ambiguous pairs are excluded before calling. */
  positive: boolean;
}

export interface Metrics {
  threshold: number;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  precision: number | null;
  recall: number | null;
  f1: number | null;
}

export function evaluate(pairs: LabelledScore[], threshold: number): Metrics {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  for (const p of pairs) {
    const predicted = p.score >= threshold;
    if (predicted && p.positive) tp++;
    else if (predicted && !p.positive) fp++;
    else if (!predicted && p.positive) fn++;
  }
  const precision = tp + fp === 0 ? null : tp / (tp + fp);
  const recall = tp + fn === 0 ? null : tp / (tp + fn);
  const f1 = precision === null || recall === null || precision + recall === 0 ? null : (2 * precision * recall) / (precision + recall);
  return { threshold, truePositives: tp, falsePositives: fp, falseNegatives: fn, precision, recall, f1 };
}

export interface CalibrationResult {
  /** null when no threshold meets the precision target: keep automatic grouping off. */
  threshold: number | null;
  calibration: Metrics | null;
  reason: string;
}

/** Minimum labelled pairs of each class before a calibrated threshold is trusted. */
export const MIN_PAIRS_PER_CLASS = 10;

export function chooseThreshold(calibrationSet: LabelledScore[], precisionTarget = 0.85): CalibrationResult {
  const positives = calibrationSet.filter((p) => p.positive).length;
  const negatives = calibrationSet.length - positives;
  if (positives < MIN_PAIRS_PER_CLASS || negatives < MIN_PAIRS_PER_CLASS) {
    return {
      threshold: null,
      calibration: null,
      reason: `Benchmark too small (${positives} positive, ${negatives} negative pairs; need at least ${MIN_PAIRS_PER_CLASS} of each). Keep suggest-and-confirm.`,
    };
  }

  // Candidate thresholds: every observed score, lowest first, so the first hit has the highest recall.
  const candidates = [...new Set(calibrationSet.map((p) => p.score))].sort((a, b) => a - b);
  for (const t of candidates) {
    const m = evaluate(calibrationSet, t);
    if (m.precision !== null && m.precision >= precisionTarget && m.truePositives > 0) {
      return { threshold: t, calibration: m, reason: `Highest-recall threshold meeting precision >= ${precisionTarget}.` };
    }
  }
  return {
    threshold: null,
    calibration: null,
    reason: `No threshold reaches precision >= ${precisionTarget}. Keep suggest-and-confirm.`,
  };
}
