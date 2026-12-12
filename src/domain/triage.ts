import type { SourceRecord, TriageResult } from './types';

/**
 * Triage priority (docs/02_PRD.md). Review priority only: never call it severity or risk.
 * Counts are record volume, not a failure rate.
 */

export interface TriageConfig {
  version: string;
  p1: { minRecords: number; windowDays: number; minDistinctDates: number };
  p2: { minRecords: number; windowDays: number; minDistinctDates: number };
  p3: { minRecords: number; windowDays: number };
}

/** Demo defaults, not industry thresholds. Admin changes must be versioned. */
export const DEFAULT_TRIAGE: TriageConfig = {
  version: 'triage-0.1.0',
  p1: { minRecords: 10, windowDays: 30, minDistinctDates: 2 },
  p2: { minRecords: 5, windowDays: 90, minDistinctDates: 2 },
  p3: { minRecords: 2, windowDays: 90 },
};

const DAY_MS = 86_400_000;

/** Records within `windowDays` ending at the most recent record in the group. */
function inWindow(records: SourceRecord[], windowDays: number): SourceRecord[] {
  const latest = Math.max(...records.map((r) => Date.parse(r.observedAt)));
  return records.filter((r) => latest - Date.parse(r.observedAt) <= windowDays * DAY_MS);
}

const distinctDates = (records: SourceRecord[]) => new Set(records.map((r) => r.observedAt.slice(0, 10))).size;

export function triage(records: SourceRecord[], config: TriageConfig = DEFAULT_TRIAGE): TriageResult {
  const usable = records.filter((r) => !Number.isNaN(Date.parse(r.observedAt)));
  if (usable.length < 2) {
    return { priority: 'INSUFFICIENT_EVIDENCE', rule: 'Fewer than 2 records with usable dates.' };
  }

  const w1 = inWindow(usable, config.p1.windowDays);
  const hasComponent = usable.every((r) => r.componentName !== null);
  if (w1.length >= config.p1.minRecords && distinctDates(w1) >= config.p1.minDistinctDates && hasComponent) {
    return {
      priority: 'P1',
      rule: `P1 Review soon: ${w1.length} records in ${config.p1.windowDays} days (rule: at least ${config.p1.minRecords}), on ${distinctDates(w1)} distinct dates (rule: at least ${config.p1.minDistinctDates}), component present.`,
    };
  }

  const w2 = inWindow(usable, config.p2.windowDays);
  if (w2.length >= config.p2.minRecords && distinctDates(w2) >= config.p2.minDistinctDates) {
    return {
      priority: 'P2',
      rule: `P2 Review: ${w2.length} records in ${config.p2.windowDays} days (rule: at least ${config.p2.minRecords}), on ${distinctDates(w2)} distinct dates (rule: at least ${config.p2.minDistinctDates}).`,
    };
  }

  const w3 = inWindow(usable, config.p3.windowDays);
  if (w3.length >= config.p3.minRecords) {
    return {
      priority: 'P3',
      rule: `P3 Watch: ${w3.length} records in ${config.p3.windowDays} days (rule: at least ${config.p3.minRecords}).`,
    };
  }

  return { priority: 'INSUFFICIENT_EVIDENCE', rule: 'Too few records inside the review window.' };
}
