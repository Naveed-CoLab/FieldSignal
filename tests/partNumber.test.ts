import { describe, expect, it } from 'vitest';
import { buildJql } from '../src/domain/atlassianQueries';
import { importCsv } from '../src/domain/csv';
import { DEFAULT_GROUPING, PART_NUMBER_BONUS, suggestGroups } from '../src/domain/grouping';
import { rankHistory, type HistoryCandidate } from '../src/domain/history';
import { buildQueryVariants } from '../src/domain/query';
import { buildCorpus, pairFeatures } from '../src/domain/similarity';
import type { SourceRecord } from '../src/domain/types';

/** Optional part numbers (engine-0.2.0): a small, explained boost, never a match on their own. */

const rec = (id: string, text: string, partNumber: string | null, date = '2026-10-01'): SourceRecord => ({
  sourceRecordId: id,
  sourceSystem: 'TEST',
  observedAt: `${date}T00:00:00.000Z`,
  observedDateOriginal: date,
  complaintTextOriginal: text,
  componentName: 'Electric steering assist',
  productFamily: null,
  modelCode: null,
  partNumber,
  modelYear: null,
  sourceCategory: null,
  sourceStatus: null,
  ungroupedReason: null,
  rowNumber: 1,
});

const composite = (a: string, b: string) => {
  const corpus = buildCorpus([{ id: 'a', text: a }, { id: 'b', text: b }]);
  return pairFeatures(corpus, 'a', 'b').composite;
};

describe('CSV', () => {
  it('reads an optional part_number column and rejects an implausibly long one', () => {
    const csv = [
      'source_record_id,source_system,observed_date,complaint_text,component_name,part_number',
      'A-1,TEST,2026-10-01,Steering assist cuts out when parking,Electric steering assist,EPS-TS-0411',
      'A-2,TEST,2026-10-02,Steering assist cuts out when parking again,Electric steering assist,',
      `A-3,TEST,2026-10-03,Steering assist cuts out when parking once more,Electric steering assist,${'X'.repeat(61)}`,
    ].join('\n');
    const report = importCsv(csv, new Set(), undefined, new Date('2026-12-01T00:00:00Z'));
    expect(report.unknownColumns).toEqual([]);
    expect(report.accepted.map((r) => r.partNumber)).toEqual(['EPS-TS-0411', null]);
    expect(report.rejected).toEqual([expect.objectContaining({ rowNumber: 3, field: 'part_number' })]);
  });
});

describe('grouping', () => {
  it('adds the bonus to a pair that shares a part number, and says so in the explanation', () => {
    const a = 'Steering assistance cuts out during parking manoeuvre';
    const b = 'Assist goes away briefly when reversing into a space';
    const base = composite(a, b);
    expect(base).toBeGreaterThanOrEqual(DEFAULT_GROUPING.threshold);
    const withPart = suggestGroups([rec('1', a, 'EPS-TS-0411'), rec('2', b, 'eps-ts-0411')]).groups[0]!;
    expect(withPart.pairs[0]).toMatchObject({ samePartNumber: true });
    expect(withPart.pairs[0]!.composite).toBeCloseTo(Math.min(1, base + PART_NUMBER_BONUS), 3);
    expect(withPart.explanation).toMatch(/1 of 1 pairs share a part number, which adds 0\.1 to their score/);
    expect(withPart.versions.engine).toBe('engine-0.2.0');

    const without = suggestGroups([rec('1', a, null), rec('2', b, null)]).groups[0]!;
    expect(without.pairs[0]!.composite).toBeCloseTo(base, 3);
    expect(without.pairs[0]!.samePartNumber).toBeUndefined();
    expect(without.explanation).not.toMatch(/part number/);
  });

  it('does not add the bonus for different part numbers, or when one text sets the symptom aside', () => {
    const a = 'Steering assistance cuts out during parking manoeuvre';
    const b = 'Assist goes away briefly when reversing into a space';
    const different = suggestGroups([rec('1', a, 'EPS-TS-0411'), rec('2', b, 'EPS-TS-0999')]).groups[0]!;
    expect(different.pairs[0]!.samePartNumber).toBeUndefined();

    const negated = 'Customer asked about the steering assist; no loss of assist observed during the test drive';
    const result = suggestGroups([rec('1', a, 'EPS-TS-0411'), rec('2', negated, 'EPS-TS-0411')]);
    const pair = result.groups.flatMap((g) => g.pairs)[0];
    expect(pair?.samePartNumber).toBeUndefined();
  });

  it('leaves records without part numbers exactly as engine-0.1.0 scored them', () => {
    const texts = ['Steering assistance cuts out during parking manoeuvre', 'EPS assist interruption on full lock, comes back by itself', 'Lost steering assist while turning out of a junction slowly'];
    const records = texts.map((t, i) => rec(String(i), t, null));
    const groups = suggestGroups(records);
    // The same corpus the engine builds for this component: all three texts.
    const corpus = buildCorpus(records.map((r) => ({ id: `TEST\u0000${r.sourceRecordId}`, text: r.complaintTextOriginal })));
    const pairs = groups.groups.flatMap((g) => g.pairs);
    expect(pairs.length).toBeGreaterThan(0);
    for (const p of pairs) expect(p.composite).toBeCloseTo(pairFeatures(corpus, p.a, p.b).composite, 3);
  });
});

describe('history search', () => {
  it('searches the part number first and explains a match on it', () => {
    const variants = { ...buildQueryVariants(['Steering assist cuts out when parking'], 'Electric steering assist'), partNumbers: ['EPS-TS-0411'] };
    const jql = buildJql(variants, { projectKeys: ['KAN'], issueTypes: [] });
    expect(jql[0]).toMatch(/text ~ "EPS TS 0411"/);

    const candidate: HistoryCandidate = {
      source: 'jira',
      id: 'KAN-1',
      title: 'Torque sensor connector fretting',
      path: '/browse/KAN-1',
      text: 'Intermittent steering assist interruption traced to torque sensor part EPS-TS-0411 connector fretting.',
      components: null,
      labels: [],
      typeName: 'Task',
      status: 'Done',
      date: '2026-10-10T00:00:00Z',
      container: 'KAN',
    };
    const [ranked] = rankHistory(
      { texts: ['Steering assist cuts out when parking'], component: null, aliases: {}, productTerms: [], partNumbers: ['EPS-TS-0411'], windowStart: '2026-09-01T00:00:00Z', windowEnd: '2026-11-01T00:00:00Z', relevantIssueTypes: [] },
      [candidate],
    );
    expect(ranked!.reasons).toContain('Part number "EPS-TS-0411" mentioned in text.');
    expect(ranked!.features.product).not.toBeNull();
  });
});
