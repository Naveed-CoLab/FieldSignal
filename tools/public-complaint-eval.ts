/**
 * Measures the symptom dictionary and the grouping engine on public consumer complaint text
 * (NHTSA complaints, https://www.nhtsa.gov/nhtsa-datasets-and-apis), which nobody on this project wrote.
 *
 * It reports NUMBERS ONLY. Complaint narratives are read from a local folder, never written to the
 * repository, never shown in the app and never used as demo data (docs/10_DEMO_DATA_POLICY.md).
 * NHTSA complaints are consumer reports: not warranty claims, not verified defects, not root causes.
 *
 * Usage (after bundling, see tools/README.md):
 *   node eval.cjs <folder with NHTSA complaintsByVehicle JSON files> [--cap 300] [--sample 40]
 *
 * --sample prints short snippets around matched phrases to the terminal so a person can judge
 * whether each match is right. Nothing is saved.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractConcepts, STARTER_DICTIONARY } from '../src/domain/dictionary';
import { DEFAULT_GROUPING, suggestGroups } from '../src/domain/grouping';
import { normalizeText } from '../src/domain/normalize';
import type { SourceRecord } from '../src/domain/types';

interface Complaint {
  odiNumber: number;
  components: string;
  summary: string;
  dateOfIncident?: string;
  dateComplaintFiled?: string;
}

/** NHTSA component categories in which each concept is an expected kind of complaint. */
const FAMILY: Record<string, string[]> = {
  STEERING_ASSIST_INTERRUPTION: ['STEERING'],
  STEERING_EFFORT_HIGH: ['STEERING'],
  STEERING_VIBRATION: ['STEERING', 'WHEELS', 'TIRES', 'SUSPENSION', 'SERVICE BRAKES'],
  STEERING_NOISE: ['STEERING', 'SUSPENSION'],
  VEHICLE_PULLS_TO_SIDE: ['STEERING', 'SUSPENSION', 'SERVICE BRAKES', 'TIRES', 'WHEELS', 'LANE DEPARTURE'],
  BRAKE_PEDAL_SOFT: ['SERVICE BRAKES', 'HYDRAULIC'],
  BRAKE_NOISE: ['SERVICE BRAKES', 'PARKING BRAKE'],
  BRAKE_VIBRATION: ['SERVICE BRAKES'],
  MODULE_OVERHEAT: ['ELECTRICAL SYSTEM', 'FUEL/PROPULSION SYSTEM', 'ENGINE'],
  DISPLAY_FREEZE_OR_BLANK: ['ELECTRICAL SYSTEM', 'BACK OVER PREVENTION', 'VISIBILITY', 'EQUIPMENT'],
  CAMERA_IMAGE_FAULT: ['BACK OVER PREVENTION', 'ELECTRICAL SYSTEM', 'VISIBILITY'],
  BATTERY_DRAIN: ['ELECTRICAL SYSTEM'],
  NO_START: ['ELECTRICAL SYSTEM', 'ENGINE', 'FUEL/PROPULSION SYSTEM', 'FUEL SYSTEM', 'POWER TRAIN'],
  LOSS_OF_MOTIVE_POWER: ['ENGINE', 'POWER TRAIN', 'FUEL/PROPULSION SYSTEM', 'FUEL SYSTEM', 'ELECTRICAL SYSTEM', 'VEHICLE SPEED CONTROL'],
  TRANSMISSION_SHIFT_QUALITY: ['POWER TRAIN'],
  FLUID_LEAK: ['ENGINE', 'POWER TRAIN', 'FUEL SYSTEM', 'FUEL/PROPULSION SYSTEM', 'SERVICE BRAKES', 'HYDRAULIC', 'SUSPENSION', 'ENGINE AND ENGINE COOLING', 'STEERING'],
  WATER_INGRESS: ['STRUCTURE', 'VISIBILITY', 'EXTERIOR LIGHTING', 'ELECTRICAL SYSTEM', 'VISIBILITY/WIPER'],
  AIR_CONDITIONING_NOT_COOLING: ['EQUIPMENT', 'ELECTRICAL SYSTEM', 'ENGINE AND ENGINE COOLING', 'UNKNOWN OR OTHER', 'VISIBILITY'],
  INTERIOR_RATTLE: ['STRUCTURE', 'SEATS', 'EQUIPMENT', 'UNKNOWN OR OTHER'],
  WINDOW_INOPERATIVE: ['VISIBILITY', 'STRUCTURE', 'ELECTRICAL SYSTEM', 'VISIBILITY/WIPER'],
  DOOR_LATCH_FAULT: ['LATCHES/LOCKS/LINKAGES', 'STRUCTURE', 'ELECTRICAL SYSTEM'],
  CHARGING_FAULT: ['ELECTRICAL SYSTEM', 'FUEL/PROPULSION SYSTEM'],
  WARNING_LAMP_ON: ['ELECTRICAL SYSTEM', 'ENGINE', 'POWER TRAIN', 'AIR BAGS', 'SERVICE BRAKES', 'FUEL/PROPULSION SYSTEM', 'FUEL SYSTEM', 'STEERING', 'ELECTRONIC STABILITY CONTROL (ESC)', 'TIRES', 'VEHICLE SPEED CONTROL', 'FORWARD COLLISION AVOIDANCE'],
  FALSE_ACTIVATION: ['FORWARD COLLISION AVOIDANCE', 'LANE DEPARTURE', 'SERVICE BRAKES', 'ELECTRONIC STABILITY CONTROL (ESC)', 'VEHICLE SPEED CONTROL', 'BACK OVER PREVENTION'],
  WIPER_FAULT: ['VISIBILITY', 'VISIBILITY/WIPER'],
  SUSPENSION_NOISE: ['SUSPENSION', 'STEERING', 'WHEELS'],
  SMOKE_OR_BURNING_SMELL: ['ELECTRICAL SYSTEM', 'ENGINE', 'FUEL SYSTEM', 'FUEL/PROPULSION SYSTEM', 'POWER TRAIN', 'SERVICE BRAKES', 'UNKNOWN OR OTHER', 'ENGINE AND ENGINE COOLING', 'EXTERIOR LIGHTING'],
  FUEL_SMELL: ['FUEL SYSTEM', 'FUEL/PROPULSION SYSTEM', 'ENGINE'],
  EXTERIOR_LIGHT_FAULT: ['EXTERIOR LIGHTING', 'ELECTRICAL SYSTEM'],
  UNINTENDED_ACCELERATION: ['VEHICLE SPEED CONTROL', 'ENGINE', 'POWER TRAIN', 'FUEL/PROPULSION SYSTEM'],
  ENGINE_ROUGH_RUNNING: ['ENGINE', 'FUEL SYSTEM', 'FUEL/PROPULSION SYSTEM', 'POWER TRAIN', 'VEHICLE SPEED CONTROL'],
  ENGINE_OVERHEAT: ['ENGINE', 'ENGINE AND ENGINE COOLING'],
};

const args = process.argv.slice(2);
const folder = args[0];
if (!folder) {
  console.error('Give the folder that holds the NHTSA JSON files.');
  process.exit(1);
}
const flag = (name: string, fallback: number) => {
  const i = args.indexOf(name);
  return i >= 0 ? Number(args[i + 1]) : fallback;
};
const cap = flag('--cap', 300);
const sampleSize = flag('--sample', 0);
/** Tuning aid: print the start of complaints in one category that matched nothing. Use on the tuning set only. */
const unmatchedCategory = args.includes('--unmatched') ? String(args[args.indexOf('--unmatched') + 1]) : null;
const unmatched: string[] = [];

/** Deterministic sample: sort by complaint number, take every k-th. */
function pick<T extends { odiNumber: number }>(items: T[], n: number): T[] {
  const sorted = [...items].sort((a, b) => a.odiNumber - b.odiNumber);
  if (sorted.length <= n) return sorted;
  const step = sorted.length / n;
  return Array.from({ length: n }, (_, i) => sorted[Math.floor(i * step)]!);
}

const categoriesOf = (c: Complaint) => (c.components ?? '').split(',').map((s) => s.trim()).filter((s) => s !== '');

/** MM/DD/YYYY -> ISO, or null. */
const iso = (d: string | undefined): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d ?? '');
  return m ? `${m[3]}-${m[1]}-${m[2]}T00:00:00.000Z` : null;
};

let complaints = 0;
let withConcept = 0;
let conceptHits = 0;
let consistentHits = 0;
const perConcept = new Map<string, { hits: number; consistent: number }>();
const perCategory = new Map<string, { n: number; covered: number }>();
const snippets: string[] = [];
const grouping: { file: string; records: number; groups: number; grouped: number; largest: number; wordingOnly: number }[] = [];

for (const file of readdirSync(folder).filter((f) => f.endsWith('.json')).sort()) {
  const all = (JSON.parse(readFileSync(join(folder, file), 'utf8')) as { results: Complaint[] }).results.filter((c) => (c.summary ?? '').trim().length >= 10);
  const sample = pick(all, cap);
  const records: SourceRecord[] = [];

  sample.forEach((c, i) => {
    complaints++;
    const cats = categoriesOf(c);
    const found = extractConcepts(c.summary, STARTER_DICTIONARY);
    if (found.length > 0) withConcept++;
    else if (unmatchedCategory && cats.includes(unmatchedCategory)) unmatched.push(normalizeText(c.summary).split(' ').slice(0, 45).join(' '));
    for (const cat of cats) {
      const s = perCategory.get(cat) ?? { n: 0, covered: 0 };
      s.n++;
      if (found.length > 0) s.covered++;
      perCategory.set(cat, s);
    }
    for (const f of found) {
      conceptHits++;
      const ok = (FAMILY[f.concept] ?? []).some((cat) => cats.includes(cat));
      if (ok) consistentHits++;
      const s = perConcept.get(f.concept) ?? { hits: 0, consistent: 0 };
      s.hits++;
      if (ok) s.consistent++;
      perConcept.set(f.concept, s);
      if (sampleSize > 0) {
        const norm = normalizeText(c.summary);
        const at = norm.indexOf(f.matchedPhrase);
        const before = norm.slice(0, Math.max(0, at)).split(' ').slice(-14).join(' ');
        const after = norm.slice(at + f.matchedPhrase.length).split(' ').slice(0, 14).join(' ');
        snippets.push(`${f.concept} | ${cats.join('+')} | ...${before} [${f.matchedPhrase}] ${after}...`);
      }
    }
    const date = iso(c.dateOfIncident) ?? iso(c.dateComplaintFiled);
    if (date && cats.length > 0) {
      records.push({
        sourceRecordId: String(c.odiNumber),
        sourceSystem: 'NHTSA_PUBLIC_COMPLAINTS',
        observedAt: date,
        observedDateOriginal: date.slice(0, 10),
        complaintTextOriginal: c.summary,
        componentName: cats[0]!,
        productFamily: null,
        modelCode: null,
        modelYear: null,
        sourceCategory: null,
        sourceStatus: null,
        ungroupedReason: null,
        rowNumber: i + 1,
      });
    }
  });

  const { groups } = suggestGroups(records, DEFAULT_GROUPING);
  grouping.push({
    file: file.replace(/\.json$/, '').replace(/^[a-z]+_[a-z0-9]+_/, 'vehicle_'),
    records: records.length,
    groups: groups.length,
    grouped: groups.reduce((n, g) => n + g.memberIds.length, 0),
    largest: groups.reduce((n, g) => Math.max(n, g.memberIds.length), 0),
    wordingOnly: groups.filter((g) => g.concepts.length === 0).length,
  });
}

const pct = (a: number, b: number) => (b === 0 ? null : Math.round((1000 * a) / b) / 10);
console.log(
  JSON.stringify(
    {
      dictionary: STARTER_DICTIONARY.version,
      concepts: new Set(STARTER_DICTIONARY.entries.map((e) => e.concept)).size,
      threshold: DEFAULT_GROUPING.threshold,
      complaints,
      withAtLeastOneConcept: withConcept,
      coveragePercent: pct(withConcept, complaints),
      conceptMatches: conceptHits,
      matchesInAnExpectedCategoryPercent: pct(consistentHits, conceptHits),
      perCategory: Object.fromEntries([...perCategory].filter(([, s]) => s.n >= 20).sort((a, b) => b[1].n - a[1].n).map(([k, s]) => [k, { complaints: s.n, coveragePercent: pct(s.covered, s.n) }])),
      perConcept: Object.fromEntries([...perConcept].sort((a, b) => b[1].hits - a[1].hits).map(([k, s]) => [k, { matches: s.hits, inExpectedCategoryPercent: pct(s.consistent, s.hits) }])),
      grouping,
    },
    null,
    1,
  ),
);

if (sampleSize > 0) {
  // Deterministic spread over all matches.
  const step = Math.max(1, Math.floor(snippets.length / sampleSize));
  console.log('\n--- snippets for manual review (not saved) ---');
  for (let i = 0; i < snippets.length && i / step < sampleSize; i += step) console.log(snippets[i]);
}

if (unmatchedCategory) {
  console.log(`\n--- unmatched in ${unmatchedCategory} (not saved) ---`);
  const step = Math.max(1, Math.floor(unmatched.length / 30));
  for (let i = 0; i < unmatched.length; i += step) console.log(unmatched[i]);
}
