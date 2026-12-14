/**
 * Recall retrospective on public data.
 *
 * Question: for each safety recall of a vehicle, were consumer complaints of the same symptom already
 * groupable by the engine before the recall was filed, and how long before?
 *
 * METHOD. Written down before the first run and not changed after seeing results:
 *  1. A recall's symptom concepts are whatever the dictionary finds in the recall's own Summary and
 *     Consequence text. No person assigns them.
 *  2. A recall's component family is the first segment of its NHTSA Component, mapped to a coarse
 *     family by keyword (FAMILY_RULES). Complaint categories go through the same mapping.
 *  3. Only complaints filed with NHTSA strictly before the recall's Report Received Date are used.
 *     Each complaint becomes a record: component = its first NHTSA category, date = the day it was filed.
 *  4. The complaints in the recall's component family are grouped by the engine with its default,
 *     uncalibrated settings. A group is a MATCH when it shares at least one concept with the recall.
 *  5. For the largest matching group, "third report" is the filing day of its third member, and "P2"
 *     is the first day on which the app's P2 triage rule held (the rule is read from DEFAULT_TRIAGE).
 *     Lead time is the recall date minus that day.
 *  6. Every recall is reported, including those with no dictionary concept and those with no match.
 *
 * What it cannot show: that the complaints caused the recall, that the manufacturer did not already
 * know from its own warranty data, or that an engineer would have acted on the signal. NHTSA complaints
 * are consumer reports, not verified defects.
 *
 * NUMBERS ONLY. No complaint or recall text is printed or saved, and vehicles are not named.
 *
 * Usage (after bundling, see tools/README.md):
 *   node retro.cjs <folder>
 * where <folder> holds  <set>/<vehicle>.json  (NHTSA complaintsByVehicle) for each set folder, and
 * recalls/<vehicle>.json (NHTSA recallsByVehicle) with the same file names.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { extractConcepts } from '../src/domain/dictionary';
import { recordId, suggestGroups } from '../src/domain/grouping';
import { DEFAULT_TRIAGE } from '../src/domain/triage';
import type { SourceRecord } from '../src/domain/types';

interface Complaint {
  odiNumber: number;
  components: string;
  summary: string;
  dateComplaintFiled?: string;
}
interface Recall {
  NHTSACampaignNumber: string;
  ReportReceivedDate: string;
  Component: string;
  Summary?: string;
  Consequence?: string;
}

/** Coarse component families shared by the complaint and the recall taxonomies. First rule that matches wins. */
const FAMILY_RULES: [RegExp, string][] = [
  [/SEAT BELT/, 'SEAT BELTS'],
  [/AIR BAG/, 'AIR BAGS'],
  [/STEERING/, 'STEERING'],
  [/BRAKE/, 'BRAKES'],
  [/FUEL/, 'FUEL'],
  [/POWER TRAIN/, 'POWER TRAIN'],
  [/ENGINE/, 'ENGINE'],
  [/ELECTRICAL/, 'ELECTRICAL'],
  [/LIGHTING/, 'LIGHTING'],
  [/SUSPENSION/, 'SUSPENSION'],
  [/TIRE|WHEEL/, 'TIRES AND WHEELS'],
  [/BACK OVER/, 'BACK OVER PREVENTION'],
  [/FORWARD COLLISION/, 'FORWARD COLLISION AVOIDANCE'],
  [/LANE DEPARTURE/, 'LANE DEPARTURE'],
  [/VEHICLE SPEED/, 'VEHICLE SPEED CONTROL'],
  [/VISIBILITY/, 'VISIBILITY'],
  [/LATCH/, 'LATCHES AND LOCKS'],
  [/SEAT/, 'SEATS'],
  [/STRUCTURE/, 'STRUCTURE'],
];
const family = (component: string): string => {
  const top = (component ?? '').split(':')[0]!.trim().toUpperCase();
  for (const [pattern, name] of FAMILY_RULES) if (pattern.test(top)) return name;
  return top || 'UNKNOWN';
};

/** MM/DD/YYYY (complaints) -> YYYY-MM-DD */
const complaintDay = (d: string | undefined): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d ?? '');
  return m ? `${m[3]}-${m[1]}-${m[2]}` : null;
};
/** DD/MM/YYYY (recalls) -> YYYY-MM-DD */
const recallDay = (d: string | undefined): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d ?? '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

/** First day on which the app's P2 rule held for a sorted list of days, or null. */
function firstP2Day(days: string[]): string | null {
  const { minRecords, windowDays, minDistinctDates } = DEFAULT_TRIAGE.p2;
  for (let i = minRecords - 1; i < days.length; i++) {
    const end = Date.parse(days[i]!);
    const inWindow = days.slice(0, i + 1).filter((d) => end - Date.parse(d) <= windowDays * DAY_MS);
    if (inWindow.length >= minRecords && new Set(inWindow).size >= minDistinctDates) return days[i]!;
  }
  return null;
}

const root = process.argv[2];
if (!root || !existsSync(join(root, 'recalls'))) {
  console.error('Give the folder that holds the set folders and the recalls folder.');
  process.exit(1);
}

interface Row {
  set: string;
  vehicle: string;
  recall: string;
  family: string;
  recallConcepts: number;
  complaintsBefore: number;
  familyComplaintsBefore: number;
  matched: boolean;
  groupSize: number;
  groupsInFamily: number;
  rankBySize: number | null;
  leadThird: number | null;
  leadP2: number | null;
}
const rows: Row[] = [];

const sets = readdirSync(root).filter((d) => d !== 'recalls' && statSync(join(root, d)).isDirectory()).sort();
for (const set of sets) {
  const files = readdirSync(join(root, set)).filter((f) => f.endsWith('.json')).sort();
  files.forEach((file, vehicleIndex) => {
    const recallPath = join(root, 'recalls', file);
    if (!existsSync(recallPath)) return;
    const complaints = (JSON.parse(readFileSync(join(root, set, file), 'utf8')) as { results: Complaint[] }).results
      .filter((c) => (c.summary ?? '').trim().length >= 10)
      .map((c) => ({ ...c, day: complaintDay(c.dateComplaintFiled), fam: family((c.components ?? '').split(',')[0] ?? '') }))
      .filter((c): c is typeof c & { day: string } => c.day !== null);
    const recalls = (JSON.parse(readFileSync(recallPath, 'utf8')) as { results: Recall[] }).results
      .map((r) => ({ ...r, day: recallDay(r.ReportReceivedDate) }))
      .filter((r): r is typeof r & { day: string } => r.day !== null)
      .sort((a, b) => a.day.localeCompare(b.day));

    recalls.forEach((recall, recallIndex) => {
      const fam = family(recall.Component);
      const concepts = new Set(extractConcepts(`${recall.Summary ?? ''}. ${recall.Consequence ?? ''}`).map((m) => m.concept));
      const before = complaints.filter((c) => c.day < recall.day);
      const inFamily = before.filter((c) => c.fam === fam);
      const row: Row = {
        set,
        vehicle: `${set[0]!.toUpperCase()}${vehicleIndex + 1}`,
        recall: `R${recallIndex + 1}`,
        family: fam,
        recallConcepts: concepts.size,
        complaintsBefore: before.length,
        familyComplaintsBefore: inFamily.length,
        matched: false,
        groupSize: 0,
        groupsInFamily: 0,
        rankBySize: null,
        leadThird: null,
        leadP2: null,
      };
      if (concepts.size > 0 && inFamily.length >= 2) {
        const records: SourceRecord[] = inFamily.map((c, i) => ({
          sourceRecordId: String(c.odiNumber),
          sourceSystem: 'NHTSA',
          observedAt: `${c.day}T00:00:00.000Z`,
          observedDateOriginal: c.dateComplaintFiled ?? '',
          complaintTextOriginal: c.summary,
          componentName: (c.components ?? '').split(',')[0]!.trim() || null,
          productFamily: null,
          modelCode: null,
          modelYear: null,
          sourceCategory: null,
          sourceStatus: null,
          ungroupedReason: null,
          rowNumber: i + 1,
        }));
        const dayById = new Map(records.map((r) => [recordId(r), r.observedAt.slice(0, 10)]));
        const groups = suggestGroups(records).groups.sort((a, b) => b.memberIds.length - a.memberIds.length);
        row.groupsInFamily = groups.length;
        const index = groups.findIndex((g) => g.concepts.some((c) => concepts.has(c)));
        if (index >= 0) {
          const group = groups[index]!;
          const days = group.memberIds.map((id) => dayById.get(id)!).sort();
          row.matched = true;
          row.groupSize = days.length;
          row.rankBySize = index + 1;
          if (days.length >= 3) row.leadThird = daysBetween(days[2]!, recall.day);
          const p2 = firstP2Day(days);
          if (p2) row.leadP2 = daysBetween(p2, recall.day);
        }
      }
      rows.push(row);
    });
  });
}

const median = (values: number[]) => {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : Math.round((s[s.length / 2 - 1]! + s[s.length / 2]!) / 2);
};

console.log('set | vehicle | recall | family | concepts in recall text | complaints before (all / family) | match | group size | groups in family | rank | lead to 3rd report (days) | lead to P2 (days)');
for (const r of rows) {
  console.log(
    [r.set, r.vehicle, r.recall, r.family, r.recallConcepts, `${r.complaintsBefore} / ${r.familyComplaintsBefore}`, r.matched ? 'yes' : 'no', r.groupSize || '-', r.groupsInFamily || '-', r.rankBySize ?? '-', r.leadThird ?? '-', r.leadP2 ?? '-'].join(' | '),
  );
}

const summarise = (label: string, subset: Row[]) => {
  const inScope = subset.filter((r) => r.recallConcepts > 0);
  const answerable = inScope.filter((r) => r.familyComplaintsBefore >= 3);
  const matched = inScope.filter((r) => r.matched);
  const third = matched.filter((r) => r.leadThird !== null);
  const p2 = matched.filter((r) => r.leadP2 !== null);
  console.log(
    JSON.stringify({
      set: label,
      recalls: subset.length,
      noDictionaryConceptInRecallText: subset.length - inScope.length,
      withConcept: inScope.length,
      withConceptAndAtLeast3FamilyComplaintsBefore: answerable.length,
      matchedGroupBeforeRecall: matched.length,
      reachedThirdReportBeforeRecall: third.length,
      medianLeadToThirdReportDays: median(third.map((r) => r.leadThird!)),
      reachedP2BeforeRecall: p2.length,
      medianLeadToP2Days: median(p2.map((r) => r.leadP2!)),
    }),
  );
};
for (const set of sets) summarise(set, rows.filter((r) => r.set === set));
summarise('all', rows);
