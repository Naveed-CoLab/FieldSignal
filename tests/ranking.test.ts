import { describe, expect, it } from 'vitest';
import { chooseThreshold, evaluate, type LabelledScore } from '../src/domain/calibrate';
import { buildQueryVariants, escapeSearchPhrase } from '../src/domain/query';
import {
  componentMatch,
  dateContext,
  documentTypeRelevance,
  productMatch,
  rankCandidates,
  rankingScore,
  RETRIEVAL_CAVEAT,
} from '../src/domain/ranking';
import { TREND_LABEL, weeklyCounts } from '../src/domain/trend';

describe('ranking with missing-feature renormalisation', () => {
  it('excludes missing features from numerator and denominator', () => {
    const { score, available } = rankingScore({ text: 0.5, component: 1, product: null, date: null, documentType: null });
    // (0.40*0.5 + 0.25*1) / (0.40 + 0.25)
    expect(score).toBeCloseTo(0.692, 3);
    expect(available).toEqual(['text', 'component']);
  });

  it('keeps a known mismatch as zero', () => {
    const withMismatch = rankingScore({ text: 0.5, component: 0, product: null, date: null, documentType: null }).score!;
    const withMissing = rankingScore({ text: 0.5, component: null, product: null, date: null, documentType: null }).score!;
    expect(withMismatch).toBeCloseTo(0.308, 3);
    expect(withMissing).toBe(0.5);
    expect(withMismatch).toBeLessThan(withMissing);
  });

  it('returns unranked when no feature is available, and sorts unranked last', () => {
    const none = { text: null, component: null, product: null, date: null, documentType: null };
    expect(rankingScore(none).score).toBeNull();
    const ranked = rankCandidates([
      { item: 'unranked', features: none },
      { item: 'ranked', features: { ...none, text: 0.2 } },
    ]);
    expect(ranked.map((r) => r.item)).toEqual(['ranked', 'unranked']);
  });

  it('a Jira issue with no product or document type can still rank at the top', () => {
    // This was impossible under the V2.1 formula, where missing metadata counted as zero.
    const { score } = rankingScore({ text: 0.8, component: 1, product: null, date: 1, documentType: null });
    expect(score).toBeGreaterThan(0.85);
  });

  it('shows feature coverage and prefers higher coverage when scores are similar', () => {
    const ranked = rankCandidates([
      { item: 'sparse', features: { text: 0.82, component: null, product: null, date: null, documentType: null } },
      { item: 'full', features: { text: 0.8, component: 1, product: 0.5, date: 1, documentType: 1 } },
    ]);
    expect(ranked[0]!.item).toBe('full');
    expect(ranked.find((r) => r.item === 'sparse')!.coverage).toBe('based on 1 of 5 features');
    expect(ranked[0]!.caveat).toBe(RETRIEVAL_CAVEAT);
  });

  it('never lets a weak text mention score a result below having no evidence at all', () => {
    const base = { text: 0.55, component: null, product: null, date: 1, documentType: 1 };
    const withoutMention = rankingScore(base).score!;
    const naive = rankingScore({ ...base, component: 0.4 }).score!;
    const guarded = rankingScore({ ...base, component: 0.4 }, ['component']);
    expect(naive).toBeLessThan(withoutMention); // the inversion this guard exists for
    expect(guarded.score).toBe(withoutMention);
    expect(guarded.available).toContain('component'); // still counted as evidence for coverage
  });

  it('still lets a weak mention raise a result, and never shields a known mismatch', () => {
    const low = { text: 0.1, component: 0.4, product: null, date: null, documentType: null };
    expect(rankingScore(low, ['component']).score!).toBeGreaterThan(rankingScore({ ...low, component: null }).score!);
    const mismatch = { text: 0.6, component: 0, product: null, date: null, documentType: null };
    expect(rankingScore(mismatch, ['component']).score).toBe(rankingScore(mismatch).score);
  });

  it('rejects out-of-range feature values', () => {
    expect(() => rankingScore({ text: 1.2, component: null, product: null, date: null, documentType: null })).toThrow();
  });
});

describe('ranking feature helpers', () => {
  it('scores component evidence by provenance tier', () => {
    expect(componentMatch('structured_field', 'exact')).toBe(1);
    expect(componentMatch('label', 'alias')).toBe(0.7);
    expect(componentMatch('description', 'exact')).toBe(0.4);
    expect(componentMatch('structured_field', 'mismatch')).toBe(0);
    expect(componentMatch('unavailable', 'exact')).toBeNull();
  });
  it('scores product evidence by provenance tier', () => {
    expect(productMatch('structured_field', 'exact')).toBe(1);
    expect(productMatch('label', 'family')).toBe(0.5);
    expect(productMatch('summary', 'exact')).toBe(0.3);
    expect(productMatch('unavailable', 'exact')).toBeNull();
  });
  it('scores date context and treats a missing date as unavailable', () => {
    const start = '2026-09-01T00:00:00Z';
    const end = '2026-11-30T00:00:00Z';
    expect(dateContext('2026-10-10T00:00:00Z', start, end)).toBe(1);
    expect(dateContext('2026-03-01T00:00:00Z', start, end)).toBe(0.5);
    expect(dateContext('2023-03-01T00:00:00Z', start, end)).toBe(0.2);
    expect(dateContext(null, start, end)).toBeNull();
  });
  it('scores document type and treats unknown as unavailable', () => {
    expect(documentTypeRelevance('8D', ['8D', 'FMEA'], ['TEST_REPORT'])).toBe(1);
    expect(documentTypeRelevance('TEST_REPORT', ['8D', 'FMEA'], ['TEST_REPORT'])).toBe(0.5);
    expect(documentTypeRelevance('MEETING_NOTES', ['8D'], [])).toBe(0);
    expect(documentTypeRelevance(null, ['8D'], [])).toBeNull();
  });
});

describe('calibration', () => {
  const set = (pos: number[], neg: number[]): LabelledScore[] => [
    ...pos.map((score) => ({ score, positive: true })),
    ...neg.map((score) => ({ score, positive: false })),
  ];

  it('chooses the highest-recall threshold that meets the precision target', () => {
    const pairs = set(
      [0.9, 0.8, 0.75, 0.7, 0.66, 0.62, 0.6, 0.58, 0.55, 0.52],
      [0.56, 0.3, 0.2, 0.15, 0.1, 0.08, 0.06, 0.05, 0.04, 0.02],
    );
    const result = chooseThreshold(pairs, 0.9);
    // Including 0.52 gives precision 10/11 = 0.909, which meets 0.9 with full recall.
    expect(result.threshold).toBe(0.52);
    expect(result.calibration).toMatchObject({ truePositives: 10, falsePositives: 1, falseNegatives: 0 });
  });

  it('refuses to calibrate on a benchmark that is too small', () => {
    const result = chooseThreshold(set([0.9, 0.8], [0.1, 0.2]));
    expect(result.threshold).toBeNull();
    expect(result.reason).toMatch(/too small/);
  });

  it('reports precision, recall and F1', () => {
    const m = evaluate(set([0.9, 0.4], [0.6, 0.1]), 0.5);
    expect(m).toMatchObject({ truePositives: 1, falsePositives: 1, falseNegatives: 1, precision: 0.5, recall: 0.5, f1: 0.5 });
  });
});

describe('trend', () => {
  it('returns weekly record counts including empty weeks', () => {
    const series = weeklyCounts(['2026-09-02T00:00:00Z', '2026-09-03T10:00:00Z', '2026-09-22T00:00:00Z']);
    expect(series).toEqual([
      { weekStart: '2026-08-31', count: 2 },
      { weekStart: '2026-09-07', count: 0 },
      { weekStart: '2026-09-14', count: 0 },
      { weekStart: '2026-09-21', count: 1 },
    ]);
    expect(TREND_LABEL).toMatch(/not a failure rate/);
  });
});

describe('query variants', () => {
  it('builds component, concept-phrase and discriminative-term variants', () => {
    const q = buildQueryVariants(
      ['Steering assistance cuts out during parking manoeuvre', 'Assist dropout when manoeuvring in a car park'],
      'Electric steering assist',
      { 'Electric steering assist': ['EPS unit'] },
      ['Rear camera image flickers in reverse', 'Brake pedal feels spongy'],
    );
    expect(q.component).toEqual(['Electric steering assist', 'EPS unit']);
    expect(q.concepts).toEqual(['STEERING_ASSIST_INTERRUPTION']);
    expect(q.conceptPhrases).toContain('assist dropout');
    expect(q.discriminativeTerms.length).toBeGreaterThan(0);
    expect(q.discriminativeTerms.length).toBeLessThanOrEqual(10);
    expect(q.discriminativeTerms).not.toContain('customer');
  });

  it('escapes search syntax characters', () => {
    expect(escapeSearchPhrase('assist "cuts out" AND (lock)*')).toBe('assist cuts out AND lock');
  });
});
