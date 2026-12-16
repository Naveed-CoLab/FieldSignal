import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importCsv } from '../src/domain/csv';
import { extractConcepts, STARTER_DICTIONARY, validateDictionary, type SymptomDictionary } from '../src/domain/dictionary';
import { DEFAULT_GROUPING, groupId, suggestGroups, type GroupingConfig } from '../src/domain/grouping';
import { canonicalComponent, charNgrams, wordNgrams } from '../src/domain/normalize';
import { buildCorpus, cosine, pairFeatures, tfidfVectors } from '../src/domain/similarity';
import { DEMO_COMPLAINTS_CSV } from '../src/demo/demoComplaints';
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

  it('needs the context close to the phrase, so long narratives do not cross-match', () => {
    // "assist" is far from "lost": no steering-assist symptom is read into this.
    const long = 'Vehicle lost a wheel trim on the motorway. Dealer refitted it, checked tyre pressures, rotated the tyres, topped up washer fluid and confirmed that the lane keeping camera and steering assist were calibrated.';
    expect(concepts(long)).not.toContain('STEERING_ASSIST_INTERRUPTION');
    // Another kind of assist next to the phrase is a look-alike, not steering assist.
    expect(concepts('Brake assist lost after the warning chime')).not.toContain('STEERING_ASSIST_INTERRUPTION');
  });

  it('covers symptom families beyond steering and brakes, each in several wordings', () => {
    const cases: [string, string[]][] = [
      ['AIR_CONDITIONING_NOT_COOLING', ['A/C blows warm air after ten minutes', 'Air conditioning stopped cooling on a hot day', 'Climate control only hot air from the vents']],
      ['DISPLAY_FREEZE_OR_BLANK', ['Touchscreen goes black and reboots', 'Infotainment display frozen, not responding to touch', 'Head unit restarts by itself']],
      ['DOOR_LATCH_FAULT', ['Rear door will not latch in cold weather', 'Tailgate pops open on rough roads', 'Driver door fails to lock with the remote']],
      ['WINDOW_INOPERATIVE', ['Passenger window stuck halfway', 'Driver window wont go up', 'Window regulator failed, glass dropped into the door']],
      ['CHARGING_FAULT', ['Charging stops after a few minutes', 'Car will not charge at home wallbox', 'Charge error shown when plugged in']],
      ['LOSS_OF_MOTIVE_POWER', ['Engine stalls at junctions', 'Car shut off while driving', 'Vehicle lost all power on the motorway']],
      ['WATER_INGRESS', ['Water ingress into the boot', 'Wet carpet in the passenger footwell', 'Condensation inside the headlamp']],
    ];
    for (const [concept, texts] of cases) for (const t of texts) expect(concepts(t), t).toContain(concept);
  });

  it('keeps look-alike faults on neighbouring parts apart', () => {
    expect(concepts('Driver window wont close fully and drops into the door')).toEqual(['WINDOW_INOPERATIVE']);
    expect(concepts('Radio cuts out while driving the car')).toEqual([]);
    expect(concepts('Control unit gets hot after 20 minutes')).toEqual(['MODULE_OVERHEAT']);
    expect(concepts('No loss of cooling from the air conditioning was found')).not.toContain('AIR_CONDITIONING_NOT_COOLING');
  });

  it('does not read a symptom into what might happen', () => {
    expect(concepts('Low oil level may lead to engine failure and stall')).toEqual([]);
    expect(concepts('I stopped driving because the engine could overheat')).toEqual([]);
    // Neither asserted nor negated: it must not cancel a real report of the same symptom.
    const c = buildCorpus([
      { id: 'a', text: 'Engine stalls at junctions' },
      { id: 'b', text: 'Engine stalled twice this week. Dealer says a faulty sensor may cause the engine to stall.' },
    ]);
    expect(pairFeatures(c, 'a', 'b').contextCompatibility).toBe(1);
    // "would" describes something that does happen.
    expect(concepts('The engine would stall at every junction')).toContain('LOSS_OF_MOTIVE_POWER');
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
    // A symptom the dictionary does not cover, to exercise the wording-only path.
    { id: 'cam', text: 'Cup holder insert comes loose when a bottle is removed' },
    { id: 'cam2', text: 'Cup holder insert comes loose every time a bottle is taken out' },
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

describe('fast pair scoring', () => {
  // The engine scores pairs with sorted id arrays and norms computed once per record. This pins it to
  // the plain definition (TF-IDF vectors as maps, cosine as written) on every pair of the demo records.
  it('gives the same similarities as the reference cosine for every pair', () => {
    const texts = importCsv(DEMO_COMPLAINTS_CSV).accepted.map((r) => r.complaintTextOriginal);
    const docs = texts.map((text, i) => ({ id: `d${i}`, text }));
    const corpus = buildCorpus(docs);
    const word = tfidfVectors(texts.map(wordNgrams));
    const char = tfidfVectors(texts.map(charNgrams));
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    let pairs = 0;
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const f = pairFeatures(corpus, `d${i}`, `d${j}`);
        expect(f.wordSimilarity).toBe(r3(cosine(word[i]!, word[j]!)));
        expect(f.charSimilarity).toBe(r3(cosine(char[i]!, char[j]!)));
        pairs++;
      }
    }
    expect(pairs).toBeGreaterThan(400);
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

describe('second demo dataset end to end', () => {
  const csv = readFileSync(fileURLToPath(new URL('../datasets/demo/complaints-b.csv', import.meta.url)), 'utf8');
  const report = importCsv(csv);
  const { groups, ungrouped } = suggestGroups(report.accepted, DEFAULT_GROUPING);
  const shortIds = (ids: string[]) => ids.map((id) => id.split('\u0000')[1]!).sort();
  const members = (concept: string) => shortIds(groups.find((g) => g.concepts.includes(concept))!.memberIds);

  it('imports with one duplicate and one rejected row', () => {
    expect(report.totalRows).toBe(32);
    expect(report.accepted).toHaveLength(30);
    expect(report.duplicates.map((d) => d.sourceRecordId)).toEqual(['DEMOB-009']);
    expect(report.rejected.map((e) => [e.field, e.rowNumber])).toEqual([['observed_date', 32]]);
  });

  it('finds five symptom groups on parts the first dataset does not touch', () => {
    expect(members('AIR_CONDITIONING_NOT_COOLING')).toEqual(['DEMOB-001', 'DEMOB-002', 'DEMOB-003', 'DEMOB-004', 'DEMOB-005', 'DEMOB-006']);
    expect(members('DISPLAY_FREEZE_OR_BLANK')).toEqual(['DEMOB-009', 'DEMOB-010', 'DEMOB-011', 'DEMOB-012', 'DEMOB-013']);
    expect(members('DOOR_LATCH_FAULT')).toEqual(['DEMOB-015', 'DEMOB-016', 'DEMOB-017', 'DEMOB-018']);
    expect(members('CHARGING_FAULT')).toEqual(['DEMOB-020', 'DEMOB-021', 'DEMOB-022', 'DEMOB-023']);
    expect(members('WINDOW_INOPERATIVE')).toEqual(['DEMOB-024', 'DEMOB-025', 'DEMOB-026']);
  });

  it('keeps same-part records with another or a negated symptom out', () => {
    const alone = ungrouped.filter((u) => u.reason === 'no_qualifying_pair').map((u) => u.id.split('\u0000')[1]);
    expect(alone).toEqual(['DEMOB-007', 'DEMOB-008', 'DEMOB-014', 'DEMOB-019']);
  });

  it('groups a symptom the dictionary does not know by wording alone, and says so', () => {
    const g = groups.find((x) => x.component === 'Seat heater')!;
    expect(shortIds(g.memberIds)).toEqual(['DEMOB-027', 'DEMOB-028']);
    expect(g.concepts).toEqual([]);
    expect(g.explanation).toMatch(/lexical evidence only/);
  });
});
