/**
 * How long the grouping engine takes on public complaint text (NHTSA complaints), measured, not
 * estimated. Prints NUMBERS ONLY; complaint text is read from a local folder outside the repository
 * and never written anywhere (docs/10_DEMO_DATA_POLICY.md).
 *
 * It builds the same records as public-complaint-eval.ts (same deterministic sample, same fields),
 * then times suggestGroups on all of them in ONE batch, which is harder than the per-vehicle runs in
 * the evaluation: every component's records are compared with each other. Each size is run several
 * times after one warm-up run; the median and the fastest run are reported.
 *
 * Usage (after bundling, see tools/README.md):
 *   node timing.cjs <folder with NHTSA complaintsByVehicle JSON files> [--cap 300] [--runs 7]
 */
import { cpus } from 'node:os';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { STARTER_DICTIONARY } from '../src/domain/dictionary';
import { DEFAULT_GROUPING, ENGINE_VERSION, suggestGroups } from '../src/domain/grouping';
import type { SourceRecord } from '../src/domain/types';

interface Complaint {
  odiNumber: number;
  summary: string;
  components?: string;
  dateOfIncident?: string;
  dateComplaintFiled?: string;
}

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
const runs = flag('--runs', 7);

function pick<T extends { odiNumber: number }>(items: T[], n: number): T[] {
  const sorted = [...items].sort((a, b) => a.odiNumber - b.odiNumber);
  if (sorted.length <= n) return sorted;
  const step = sorted.length / n;
  return Array.from({ length: n }, (_, i) => sorted[Math.floor(i * step)]!);
}

const iso = (d: string | undefined): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d ?? '');
  return m ? `${m[3]}-${m[1]}-${m[2]}T00:00:00.000Z` : null;
};

function load(perVehicle: number): SourceRecord[] {
  const records: SourceRecord[] = [];
  for (const file of readdirSync(folder!).filter((f) => f.endsWith('.json')).sort()) {
    const all = (JSON.parse(readFileSync(join(folder!, file), 'utf8')) as { results: Complaint[] }).results.filter((c) => (c.summary ?? '').trim().length >= 10);
    pick(all, perVehicle).forEach((c, i) => {
      const cats = (c.components ?? '').split(',').map((s) => s.trim()).filter((s) => s !== '');
      const date = iso(c.dateOfIncident) ?? iso(c.dateComplaintFiled);
      if (!date || cats.length === 0) return;
      records.push({
        sourceRecordId: `${file}:${c.odiNumber}`,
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
    });
  }
  return records;
}

function time(records: SourceRecord[]) {
  suggestGroups(records, DEFAULT_GROUPING); // warm-up
  const ms: number[] = [];
  let groups = 0;
  let grouped = 0;
  for (let r = 0; r < runs; r++) {
    const t = performance.now();
    const result = suggestGroups(records, DEFAULT_GROUPING);
    ms.push(performance.now() - t);
    groups = result.groups.length;
    grouped = result.groups.reduce((n, g) => n + g.memberIds.length, 0);
  }
  ms.sort((a, b) => a - b);
  const components = new Set(records.map((r) => r.componentName)).size;
  return { records: records.length, components, groups, grouped, medianMs: Math.round(ms[Math.floor(ms.length / 2)]!), fastestMs: Math.round(ms[0]!) };
}

console.log(
  JSON.stringify(
    {
      engine: ENGINE_VERSION,
      dictionary: STARTER_DICTIONARY.version,
      node: process.version,
      cpu: cpus()[0]?.model.trim() ?? 'unknown',
      runs,
      sample: time(load(cap)),
      allComplaints: time(load(Number.MAX_SAFE_INTEGER)),
    },
    null,
    2,
  ),
);
