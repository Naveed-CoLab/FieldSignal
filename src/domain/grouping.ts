import { STARTER_DICTIONARY, type SymptomDictionary } from './dictionary';
import { canonicalComponent, type AliasMap } from './normalize';
import { buildCorpus, pairFeaturesAt } from './similarity';
import { triage, type TriageConfig, DEFAULT_TRIAGE } from './triage';
import type { EngineVersions, PairFeatures, SourceRecord, SuggestedGroup } from './types';
import { recordKey } from './csv';

/**
 * Candidate grouping (docs/04_SIGNAL_ENGINE.md, steps 3 and 4).
 * Entry default is suggest-and-confirm: this module only proposes groups.
 */

export const ENGINE_VERSION = 'engine-0.2.0';

/**
 * Added to a pair's composite score when both records carry the same part number (engine-0.2.0).
 * Small on purpose: a shared part supports a match but cannot make one on its own, and it is never
 * added when one text sets the symptom aside. Records without part numbers score exactly as before.
 */
export const PART_NUMBER_BONUS = 0.1;

const partKey = (p: string | null | undefined) => (p ?? '').trim().toUpperCase().replace(/\s+/g, '');

export interface GroupingConfig {
  /** Composite score at or above which a pair is a candidate link. */
  threshold: number;
  /** Where the threshold came from; shown in the UI. */
  thresholdSource: EngineVersions['thresholdSource'];
  /** Pairs between borderlineFloor and threshold are shown as "possible related record". */
  borderlineFloor: number;
  /** A group whose weakest member pair is below this is flagged low-cohesion. */
  cohesionFloor: number;
  windowDays: number;
  aliases: AliasMap;
  dictionary: SymptomDictionary;
  triage: TriageConfig;
}

/**
 * Uncalibrated starting values. They exist so the engine can run in
 * suggest-and-confirm mode before a benchmark is available; they are NOT validated
 * cut-offs. Replace `threshold` with the calibrated operating point (see calibrate.ts).
 */
export const DEFAULT_GROUPING: GroupingConfig = {
  threshold: 0.4,
  thresholdSource: 'default_uncalibrated',
  borderlineFloor: 0.25,
  cohesionFloor: 0.25,
  windowDays: 90,
  aliases: {},
  dictionary: STARTER_DICTIONARY,
  triage: DEFAULT_TRIAGE,
};

const DAY_MS = 86_400_000;
export const recordId = (r: SourceRecord) => recordKey(r.sourceSystem, r.sourceRecordId);

class UnionFind {
  private parent = new Map<string, string>();
  find(x: string): string {
    let p = this.parent.get(x) ?? x;
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb);
  }
}

/** Stable id from sorted member ids (FNV-1a), so re-running produces the same id. */
export function groupId(memberIds: string[]): string {
  let h = 0x811c9dc5;
  for (const ch of [...memberIds].sort().join('|')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `FS-${h.toString(36).toUpperCase().padStart(7, '0')}`;
}

export interface GroupingResult {
  groups: SuggestedGroup[];
  /** Records left out of grouping, with the reason. */
  ungrouped: { id: string; reason: 'missing_component' | 'no_qualifying_pair' }[];
}

/**
 * Propose groups of records that plausibly describe the same symptom.
 * Records are compared only when they share a canonical component (or approved alias)
 * and fall within the rolling date window.
 */
export function suggestGroups(records: SourceRecord[], config: GroupingConfig = DEFAULT_GROUPING): GroupingResult {
  const ungrouped: GroupingResult['ungrouped'] = [];
  const byComponent = new Map<string, SourceRecord[]>();

  for (const r of records) {
    if (r.componentName === null) {
      ungrouped.push({ id: recordId(r), reason: 'missing_component' });
      continue;
    }
    const { canonical } = canonicalComponent(r.componentName, config.aliases);
    const key = canonical.toLowerCase();
    if (!byComponent.has(key)) byComponent.set(key, []);
    byComponent.get(key)!.push(r);
  }

  const groups: SuggestedGroup[] = [];
  const versions: EngineVersions = {
    engine: ENGINE_VERSION,
    dictionary: config.dictionary.version,
    threshold: config.threshold,
    thresholdSource: config.thresholdSource,
  };

  for (const members of byComponent.values()) {
    const component = canonicalComponent(members[0]!.componentName!, config.aliases).canonical;
    const sorted = [...members].sort((a, b) => recordId(a).localeCompare(recordId(b)));
    const byId = new Map(sorted.map((r) => [recordId(r), r]));
    const corpus = buildCorpus(
      sorted.map((r) => ({ id: recordId(r), text: r.complaintTextOriginal })),
      config.dictionary,
    );

    const uf = new UnionFind();
    const allPairs: PairFeatures[] = [];
    // Worked out once per record, not once per pair. The corpus holds the records in this same order.
    const times = sorted.map((r) => Date.parse(r.observedAt));
    const parts = sorted.map((r) => partKey(r.partNumber));
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const gapDays = Math.abs(times[i]! - times[j]!) / DAY_MS;
        if (gapDays > config.windowDays) continue;
        let f = pairFeaturesAt(corpus, i, j);
        const part = parts[i]!;
        if (part !== '' && part === parts[j] && f.contextCompatibility > 0) {
          f = { ...f, samePartNumber: true, composite: Math.min(1, Math.round((f.composite + PART_NUMBER_BONUS) * 1000) / 1000) };
        }
        allPairs.push(f);
        if (f.composite >= config.threshold) uf.union(f.a, f.b);
      }
    }

    const clusters = new Map<string, string[]>();
    for (const r of sorted) {
      const id = recordId(r);
      const root = uf.find(id);
      if (!clusters.has(root)) clusters.set(root, []);
      clusters.get(root)!.push(id);
    }

    // One pass over the pairs, sorted into the cluster they belong to, instead of one pass per cluster.
    // Pairs keep their original order, so each group lists them exactly as before.
    const pairsIn = new Map<string, PairFeatures[]>();
    const borderlineOf = new Map<string, Set<string>>();
    const addBorderline = (root: string, id: string) => {
      if (!borderlineOf.has(root)) borderlineOf.set(root, new Set());
      borderlineOf.get(root)!.add(id);
    };
    for (const p of allPairs) {
      const rootA = uf.find(p.a);
      const rootB = uf.find(p.b);
      if (rootA === rootB) {
        if (!pairsIn.has(rootA)) pairsIn.set(rootA, []);
        pairsIn.get(rootA)!.push(p);
      } else if (p.composite >= config.borderlineFloor && p.composite < config.threshold) {
        // Borderline: outside records linked to a member by a pair between floor and threshold.
        addBorderline(rootA, p.b);
        addBorderline(rootB, p.a);
      }
    }

    for (const [root, ids] of clusters) {
      if (ids.length < 2) {
        ungrouped.push({ id: ids[0]!, reason: 'no_qualifying_pair' });
        continue;
      }
      const pairs = (pairsIn.get(root) ?? []).sort((x, y) => y.composite - x.composite);
      const scores = pairs.map((p) => p.composite);
      const strongestPair = Math.max(...scores);
      const weakestPair = Math.min(...scores);
      const borderline = borderlineOf.get(root) ?? new Set<string>();

      const dates = ids.map((id) => byId.get(id)!.observedAt).sort();
      const concepts = [...new Set(pairs.flatMap((p) => p.sharedConcepts))].sort();
      const groupRecords = ids.map((id) => byId.get(id)!);
      const lowCohesion = weakestPair < config.cohesionFloor;
      const tri = triage(groupRecords, config.triage);

      groups.push({
        id: groupId(ids),
        component,
        memberIds: ids,
        borderlineIds: [...borderline].sort(),
        pairs,
        concepts,
        firstObservedAt: dates[0]!,
        lastObservedAt: dates[dates.length - 1]!,
        strongestPair,
        weakestPair,
        lowCohesion,
        triage: tri,
        explanation: explain(component, ids.length, concepts, strongestPair, weakestPair, lowCohesion, versions, pairs.filter((p) => p.samePartNumber).length, pairs.length),
        versions,
      });
    }
  }

  groups.sort((a, b) => b.memberIds.length - a.memberIds.length || a.id.localeCompare(b.id));
  ungrouped.sort((a, b) => a.id.localeCompare(b.id));
  return { groups, ungrouped };
}

/** "STEERING_ASSIST_INTERRUPTION" -> "steering assist interruption" */
const readableConcept = (concept: string): string => concept.toLowerCase().split('_').join(' ');

function explain(
  component: string,
  size: number,
  concepts: string[],
  strongest: number,
  weakest: number,
  lowCohesion: boolean,
  v: EngineVersions,
  samePartPairs = 0,
  pairCount = 0,
): string {
  const basis =
    concepts.length > 0
      ? `share the curated symptom concept "${concepts.map(readableConcept).join('", "')}"`
      : 'have similar wording (no curated symptom concept applied; lexical evidence only)';
  const parts =
    samePartPairs > 0
      ? ` ${samePartPairs} of ${pairCount} pairs share a part number, which adds ${PART_NUMBER_BONUS} to their score.`
      : '';
  const cohesion = lowCohesion
    ? ' Some members are linked only through other members; review before confirming.'
    : '';
  const calibration =
    v.thresholdSource === 'calibrated'
      ? `calibrated threshold ${v.threshold}`
      : `uncalibrated starting threshold ${v.threshold}`;
  return (
    `Suggested because ${size} records on component "${component}" ${basis}. ` +
    `Pair scores range from ${weakest} to ${strongest} (${calibration}).${parts}${cohesion} ` +
    'Similar wording is not proof of the same failure or root cause.'
  );
}
