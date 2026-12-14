import type { HistoryResult } from './history';

/**
 * "Reported again after closure" (docs/SOURCES_AND_DECISIONS.md, D65).
 *
 * The most common major finding in IATF 16949 audits is problem solving, and the IATF notes that
 * corrective actions often miss prevention of recurrence. This module answers one narrow question
 * with dates only: are complaints of the same symptom concept dated after an earlier work item on
 * that symptom was closed?
 *
 * It is a comparison of recorded dates. It never says why, and never says the earlier corrective
 * action failed. No Forge imports: pure and testable.
 */

export interface Closure {
  /** Calendar day the work item was closed, YYYY-MM-DD. */
  closedOn: string;
  /**
   * Where the date comes from:
   *  - label:           a label closed-YYYY-MM-DD on the work item (an explicit statement by a person)
   *  - jira_resolution: Jira's own resolution date
   *  - jira_status:     the day Jira moved the item into a Done status (when no resolution date exists)
   */
  source: 'label' | 'jira_resolution' | 'jira_status';
}

const CLOSED_LABEL = /^closed-(\d{4})-(\d{2})-(\d{2})$/i;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;

function isRealDay(year: number, month: number, dayOfMonth: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, dayOfMonth));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === dayOfMonth;
}

/** The calendar day of an ISO timestamp, as written (no time-zone shifting). */
export const dayOf = (iso: string): string => iso.slice(0, 10);

export interface ClosureInput {
  labels: readonly string[];
  /** Jira `resolutiondate`, or null. */
  resolvedAt: string | null;
  /** Jira status category key: "new", "indeterminate" or "done". */
  statusCategory: string | null;
  /** Jira `statuscategorychangedate`, or null. */
  statusChangedAt: string | null;
}

/**
 * When a work item was closed, or null when that is not recorded.
 *
 * 1. A label closed-YYYY-MM-DD wins. History migrated from another system carries the migration
 *    day as its Jira resolution date, so teams need a way to state the real closure day.
 * 2. Otherwise Jira's resolution date, when the status is in the Done category.
 * 3. Otherwise the day the status entered the Done category.
 *
 * The date is never read from free text.
 */
export function closureOf(item: ClosureInput): Closure | null {
  const stated: string[] = [];
  for (const label of item.labels) {
    const m = CLOSED_LABEL.exec(label.trim());
    if (m && isRealDay(Number(m[1]), Number(m[2]), Number(m[3]))) stated.push(`${m[1]}-${m[2]}-${m[3]}`);
  }
  if (stated.length > 0) return { closedOn: stated.sort()[stated.length - 1]!, source: 'label' };
  if (item.statusCategory !== 'done') return null;
  if (item.resolvedAt && ISO_DAY.test(item.resolvedAt)) return { closedOn: dayOf(item.resolvedAt), source: 'jira_resolution' };
  if (item.statusChangedAt && ISO_DAY.test(item.statusChangedAt)) return { closedOn: dayOf(item.statusChangedAt), source: 'jira_status' };
  return null;
}

export interface AfterCount {
  /** How many of the dated items fall on a later calendar day than the closure. */
  after: number;
  total: number;
  firstAfter: string | null;
  lastAfter: string | null;
}

/**
 * Counts dated items that fall on a later calendar day than the closure.
 * The closure day itself does not count: on that day the order of events is not known.
 */
export function countAfter(closedOn: string, dates: readonly string[]): AfterCount {
  const later = dates.map(dayOf).filter((d) => ISO_DAY.test(d) && d > closedOn).sort();
  return { after: later.length, total: dates.length, firstAfter: later[0] ?? null, lastAfter: later[later.length - 1] ?? null };
}

export interface ClosureRecurrence {
  /** The earlier, closed work item. */
  id: string;
  title: string;
  path: string;
  closedOn: string;
  closedSource: Closure['source'];
  /**
   * earlier_work:       found by the history search, sharing a symptom concept
   * own_investigation:  created from, or linked to, this signal by a person
   */
  relation: 'earlier_work' | 'own_investigation';
  sharedConcepts: string[];
  after: number;
  total: number;
  firstAfter: string;
  lastAfter: string;
}

/**
 * Earlier closed work on the same symptom concept that dated items come after.
 *
 * A retrieved work item qualifies only when all of these hold:
 *  - its closure day is recorded (see closureOf);
 *  - it shares a curated symptom concept with the query (similar wording alone is not enough);
 *  - its text does not set that symptom aside or report it as not observed;
 *  - its component is not a known mismatch.
 *
 * `dates` are the signal's record dates, or the creation date of the issue being viewed.
 */
export function recurrenceAfterClosure(results: readonly HistoryResult[], dates: readonly string[]): ClosureRecurrence[] {
  const out: ClosureRecurrence[] = [];
  for (const r of results) {
    const closure = r.item.closure;
    if (r.item.source !== 'jira' || !closure) continue;
    if (r.sharedConcepts.length === 0) continue;
    if ((r.features.text ?? 0) <= 0) continue;
    if (r.componentEvidence?.relation === 'mismatch') continue;
    const counted = countAfter(closure.closedOn, dates);
    if (counted.after === 0 || counted.firstAfter === null || counted.lastAfter === null) continue;
    out.push({
      id: r.item.id,
      title: r.item.title,
      path: r.item.path,
      closedOn: closure.closedOn,
      closedSource: closure.source,
      relation: 'earlier_work',
      sharedConcepts: r.sharedConcepts,
      after: counted.after,
      total: counted.total,
      firstAfter: counted.firstAfter,
      lastAfter: counted.lastAfter,
    });
  }
  // Most records after closure first; the more recent closure breaks ties.
  return out.sort((a, b) => b.after - a.after || b.closedOn.localeCompare(a.closedOn) || a.id.localeCompare(b.id));
}

/** One fixed sentence per finding, used by every screen and by the agent, so the wording cannot drift. */
export const REPORTED_AGAIN_CAVEAT =
  'This compares recorded dates on items that share a symptom concept. It does not show why the reports continued, and it does not show that the earlier corrective action failed.';

/** Where a closure day comes from, in words, so a reader can check it on the work item. */
export const closureSourceText = (source: Closure['source'], closedOn: string): string =>
  source === 'label' ? `stated by its label closed-${closedOn}` : source === 'jira_resolution' ? 'its Jira resolution date' : 'the day Jira moved it to Done';
