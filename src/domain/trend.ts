/**
 * Record-volume trend (docs/06A_JIRA_NATIVE_EXPERIENCE.md, section 6).
 * Weekly counts only. This is record volume, never a failure rate, and no forecast is made.
 */

export const TREND_LABEL = 'Record volume - not a failure rate';

export interface WeekBucket {
  /** ISO date (UTC) of the Monday starting the week. */
  weekStart: string;
  count: number;
}

const DAY_MS = 86_400_000;

function mondayOf(t: number): number {
  const d = new Date(t);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - day * DAY_MS;
}

/** Weekly counts from the first to the last record, including empty weeks. */
export function weeklyCounts(observedAt: string[]): WeekBucket[] {
  const times = observedAt.map((s) => Date.parse(s)).filter((t) => !Number.isNaN(t));
  if (times.length === 0) return [];
  const first = mondayOf(Math.min(...times));
  const last = mondayOf(Math.max(...times));
  const counts = new Map<number, number>();
  for (const t of times) counts.set(mondayOf(t), (counts.get(mondayOf(t)) ?? 0) + 1);
  const out: WeekBucket[] = [];
  for (let w = first; w <= last; w += 7 * DAY_MS) {
    out.push({ weekStart: new Date(w).toISOString().slice(0, 10), count: counts.get(w) ?? 0 });
  }
  return out;
}
