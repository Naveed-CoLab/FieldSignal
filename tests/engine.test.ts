import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importCsv } from '../src/domain/csv';
import { extractConcepts, STARTER_DICTIONARY, validateDictionary, type SymptomDictionary } from '../src/domain/dictionary';
import { DEFAULT_GROUPING, groupId, suggestGroups, type GroupingConfig } from '../src/domain/grouping';
import { canonicalComponent } from '../src/domain/normalize';
import { buildCorpus, pairFeatures } from '../src/domain/similarity';
import { triage } from '../src/domain/triage';
import type { SourceRecord } from '../src/domain/types';

const concepts = (t: string) => extractConcepts(t).map((c) => c.concept);

const ALIASES = { 'Electric steering assist': ['EPS unit', 'EPS'] };
const CONFIG: GroupingConfig = { ...DEFAULT_GROUPING, aliases: ALIASES };

const rec = (id: string, text: string, date = '2026-10-01', component: string | null = 'Electric steering assist'): SourceRecord => ({
  sourceRecordId: id,
  sourceSystem: 'T',
  observedAt: `${date}T00:00:00.000Z`,
  observedDateOriginal: date,
  complaintTextOriginal: text,
  componentName: component,
  productFamily: null,
  modelCode: null,
  modelYear: null,
  sourceCategory: null,
  sourceStatus: null,
  ungroupedReason: component === null ? 'missing_component' : null,
  rowNumber: 1,
});

const EXAMPLE_1 = 'Intermittent loss of steering assist during a low speed turn';
const EXAMPLE_2 = 'Steering assistance cuts out during parking manoeuvre';

describe('symptom dictionary', () => {
  it('passes its own examples and structural checks', () => {
    expect(validateDictionary(STARTER_DICTIONARY)).toEqual([]);
  });

  it('maps different wording of assist interruption to one concept', () => {
    for (const t of [EXAMPLE_1, EXAMPLE_2, 'Assist dropout when manoeuvring in a car park', 'EPS assist interruption on full lock', 'Lost steering assist while turning slowly']) {
      expect(concepts(t), t).toContain('STEERING_ASSIST_INTERRUPTION');
    }
  });

  it('keeps steering effort as a different concept from assist interruption', () => {
    expect(concepts('Heavy steering at all speeds, increased steering effort')).toEqual(['STEERING_EFFORT_HIGH']);
  });

  it('requires context: "loss of" alone never maps', () => {
    expect(concepts('Loss of coolant after a long drive')).toEqual([]);
    expect(concepts('Radio cuts out on rough roads')).toEqual([]);
  });

  it('respects negation', () => {
    expect(concepts('No loss of assist observed after alignment')).not.toContain('STEERING_ASSIST_INTERRUPTION');
    expect(concepts('Steering assist did not cut out during the test drive')).not.toContain('STEERING_ASSIST_INTERRUPTION');
  });

  it('treats "unrelated to", "ruled out" and "rather than" as setting a symptom aside', () => {
    expect(concepts('Heavy steering when cold. Unrelated to assist interruption events.')).toEqual(['STEERING_EFFORT_HIGH']);
    expect(concepts('Steering checked, loss of assist ruled out by test')).not.toContain('STEERING_ASSIST_INTERRUPTION');
    // A dealer failing to reproduce a complaint does not cancel the complaint.
    expect(concepts('Assist cuts out when parking; dealer could not reproduce')).toContain('STEERING_ASSIST_INTERRUPTION');
    expect(concepts('Test ruled out assist dropout as a contributor')).not.toContain('STEERING_ASSIST_INTERRUPTION');
    expect(concepts('Constant stiffness rather than assist cutting out')).not.toContain('STEERING_ASSIST_INTERRUPTION');
  });

  it('reports which phrase and entry produced a mapping', () => {
    const [m] = extractConcepts(EXAMPLE_2);
    expect(m).toMatchObject({ concept: 'STEERING_ASSIST_INTERRUPTION', matchedPhrase: 'cuts out', entryId: 'steer-assist-interrupt-1' });
  });

  it('rejects a broad mapping without required context', () => {
    const broad: SymptomDictionary = {
      version: 't',
      entries: [{ id: 'bad', concept: 'X', pattern: 'loss of|noise', requiredContext: null, exclusions: [], owner: 'o', rationale: 'r', examples: [{ text: 'loss of power', matches: true }] }],
    };
    expect(validateDictionary(broad).join(' ')).toMatch(/generic phrase/);
  });
});

describe('pair scoring', () => {
  const docs = [
    { id: 'e1', text: EXAMPLE_1 },
    { id: 'e2', text: EXAMPLE_2 },
    { id: 'heavy', text: 'Heavy steering at all speeds since delivery, increased steering effort' },
    { id: 'vib', text: 'Steering wheel vibration at highway speed above 110' },
    { id: 'neg', text: 'Steering inspected after alignment, no loss of assist observed' },
    { id: 'cam', text: 'Rear camera image flickers when reverse gear is selected' },
    { id: 'cam2', text: 'Rear camera picture flickers in reverse' },
  ];
  const corpus = buildCorpus(docs);

  it('scores the two CSV contract example rows as a strong pair despite different wording', () => {
    const f = pairFeatures(corpus, 'e1', 'e2');
    expect(f.sharedConcepts).toEqual(['STEERING_ASSIST_INTERRUPTION']);
    expect(f.conceptMatch).toBe(1);
    expect(f.composite).toBeGreaterThanOrEqual(0.5);
  });

  it('keeps same-component, different-symptom pairs well below the positive pair', () => {
    const positive = pairFeatures(corpus, 'e1', 'e2').composite;
    for (const other of ['heavy', 'vib']) {
      const f = pairFeatures(corpus, 'e1', other);
      expect(f.composite, other).toBeLessThan(0.2);
      expect(f.composite).toBeLessThan(positive);
    }
  });

  it('gates a negated complaint to zero against a positive one', () => {
    const f = pairFeatures(corpus, 'e1', 'neg');
    expect(f.contextCompatibility).toBe(0);
    expect(f.composite).toBe(0);
  });

  it('does not gate a pair because of a negated mention of some other symptom', () => {
    const c = buildCorpus([
      { id: 'a', text: EXAMPLE_1 },
      { id: 'b', text: 'Steering assist cuts out when parking. No brake squeal noticed from the brakes.' },
    ]);
    const f = pairFeatures(c, 'a', 'b');
    expect(f.contextCompatibility).toBe(1);
    expect(f.sharedConcepts).toEqual(['STEERING_ASSIST_INTERRUPTION']);
  });

  it('falls back to lexical evidence, and says so, when no concept applies', () => {
    const f = pairFeatures(corpus, 'cam', 'cam2');
    expect(f.lexicalFallback).toBe(true);
    expect(f.composite).toBeGreaterThan(0.3);
  });

  it('is deterministic', () => {
    expect(pairFeatures(buildCorpus(docs), 'e1', 'e2')).toEqual(pairFeatures(corpus, 'e1', 'e2'));
  });
});

describe('grouping', () => {
  it('groups paraphrases, excludes hard negatives, and resolves component aliases', () => {
    const records = [
      rec('1', EXAMPLE_1),
      rec('2', EXAMPLE_2),
      rec('3', 'Assist dropout when manoeuvring in a car park', '2026-10-05', 'EPS unit'),
      rec('4', 'Heavy steering at all speeds, increased steering effort'),
      rec('5', 'Steering inspected, no loss of assist observed'),
      rec('6', 'Steering assist cut out twice while parking', '2026-10-06', null),
    ];
    const { groups, ungrouped } = suggestGroups(records, CONFIG);
    expect(groups).toHaveLength(1);
    const g = groups[0]!;
    expect(g.memberIds.map((id) => id.split('\u0000')[1]).sort()).toEqual(['1', '2', '3']);
    expect(g.component).toBe('Electric steering assist');
    expect(g.concepts).toEqual(['STEERING_ASSIST_INTERRUPTION']);
    expect(g.explanation).toMatch(/not proof/);
    expect(g.versions).toMatchObject({ dictionary: STARTER_DICTIONARY.version, thresholdSource: 'default_uncalibrated' });
    expect(ungrouped).toContainEqual({ id: 'T\u00006', reason: 'missing_component' });
    expect(ungrouped.filter((u) => u.reason === 'no_qualifying_pair').map((u) => u.id.split('\u0000')[1])).toEqual(['4', '5']);
  });

  it('does not compare records on different components', () => {
    const { groups } = suggestGroups([rec('1', EXAMPLE_1), rec('2', EXAMPLE_2, '2026-10-01', 'Brake booster')], CONFIG);
    expect(groups).toHaveLength(0);
  });

  it('enforces the rolling date window', () => {
    const { groups } = suggestGroups([rec('1', EXAMPLE_1, '2026-01-01'), rec('2', EXAMPLE_2, '2026-10-01')], CONFIG);
    expect(groups).toHaveLength(0);
  });

  it('produces stable ids and identical output when re-run or reordered', () => {
    const records = [rec('1', EXAMPLE_1), rec('2', EXAMPLE_2), rec('3', 'Assist dropout in car park')];
    const a = suggestGroups(records, CONFIG);
    const b = suggestGroups([...records].reverse(), CONFIG);
    expect(b).toEqual(a);
    expect(groupId(['b', 'a'])).toBe(groupId(['a', 'b']));
  });

  it('flags a low-cohesion group formed through a chain', () => {
    // a~b and b~c are linked, a~c is forced weak by a high cohesion floor.
    const records = [rec('a', EXAMPLE_1), rec('b', EXAMPLE_2), rec('c', 'Assist dropout in car park')];
    const { groups } = suggestGroups(records, { ...CONFIG, cohesionFloor: 0.99 });
    expect(groups[0]!.lowCohesion).toBe(true);
    expect(groups[0]!.explanation).toMatch(/review before confirming/);
  });
});

describe('triage', () => {
  const many = (n: number, spanDays: number) =>
    Array.from({ length: n }, (_, i) => {
      const d = new Date(Date.UTC(2026, 9, 1) + Math.floor((i * spanDays) / Math.max(1, n - 1)) * 86_400_000);
      return rec(String(i), EXAMPLE_1, d.toISOString().slice(0, 10));
    });

  it('applies P1, P2, P3 and insufficient-evidence rules and reports the rule that fired', () => {
    expect(triage(many(10, 20)).priority).toBe('P1');
    expect(triage(many(10, 20)).rule).toMatch(/10 records in 30 days/);
    expect(triage(many(6, 80)).priority).toBe('P2');
    expect(triage(many(3, 40)).priority).toBe('P3');
    expect(triage(many(1, 1)).priority).toBe('INSUFFICIENT_EVIDENCE');
  });

  it('does not give P1 or P2 when all records share one date', () => {
    const sameDay = Array.from({ length: 12 }, (_, i) => rec(String(i), EXAMPLE_1, '2026-10-01'));
    expect(triage(sameDay).priority).toBe('P3');
  });
});

describe('component aliases', () => {
  it('resolves approved aliases only', () => {
    expect(canonicalComponent('eps unit', ALIASES)).toEqual({ canonical: 'Electric steering assist', viaAlias: true });
    expect(canonicalComponent('Steering rack', ALIASES)).toEqual({ canonical: 'Steering rack', viaAlias: false });
  });
});

describe('demo dataset end to end', () => {
  const csv = readFileSync(fileURLToPath(new URL('../datasets/demo/complaints.csv', import.meta.url)), 'utf8');
  const report = importCsv(csv);
  const { groups, ungrouped } = suggestGroups(report.accepted, CONFIG);
  const shortIds = (ids: string[]) => ids.map((id) => id.split('\u0000')[1]!).sort();

  it('imports with the expected validation outcome', () => {
    expect(report.fileError).toBeNull();
    expect(report.totalRows).toBe(32);
    expect(report.accepted).toHaveLength(29);
    expect(report.duplicates.map((d) => d.sourceRecordId)).toEqual(['DEMO-002']);
    expect(report.rejected.map((e) => [e.field, e.rowNumber])).toEqual([
      ['observed_date', 31],
      ['complaint_text', 32],
    ]);
    expect(report.accepted.filter((r) => r.ungroupedReason === 'missing_component')).toHaveLength(3);
  });

  it('finds the main steering-assist signal with all nine records and none of the hard negatives', () => {
    const main = groups.find((g) => g.concepts.includes('STEERING_ASSIST_INTERRUPTION'))!;
    expect(shortIds(main.memberIds)).toEqual(['DEMO-001', 'DEMO-002', 'DEMO-003', 'DEMO-004', 'DEMO-005', 'DEMO-006', 'DEMO-007', 'DEMO-008', 'DEMO-009']);
    expect(main.triage.priority).toBe('P2');
    for (const neg of ['DEMO-010', 'DEMO-011', 'DEMO-012', 'DEMO-013']) {
      expect(shortIds(main.memberIds)).not.toContain(neg);
    }
  });

  it('finds the three smaller groups and keeps them apart', () => {
    const byConcept = (c: string) => shortIds(groups.find((g) => g.concepts.includes(c))!.memberIds);
    expect(byConcept('BRAKE_NOISE')).toEqual(['DEMO-014', 'DEMO-015', 'DEMO-016', 'DEMO-017']);
    expect(byConcept('BRAKE_PEDAL_SOFT')).toEqual(['DEMO-018', 'DEMO-019', 'DEMO-020']);
    expect(byConcept('MODULE_OVERHEAT')).toEqual(['DEMO-021', 'DEMO-022', 'DEMO-023']);
  });

  it('leaves missing-component records ungrouped instead of guessing', () => {
    const missing = ungrouped.filter((u) => u.reason === 'missing_component').map((u) => u.id.split('\u0000')[1]);
    expect(missing).toEqual(['DEMO-027', 'DEMO-028', 'DEMO-029']);
  });
});
