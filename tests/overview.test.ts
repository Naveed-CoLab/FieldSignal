import { describe, expect, it } from 'vitest';
import { FieldSignalService } from '../src/app/service';
import { DEMO_ALIASES } from '../src/demo/demoAliases';
import { DEMO_COMPLAINTS_CSV } from '../src/demo/demoComplaints';
import { DEMO_B_COMPLAINTS_CSV } from '../src/demo/demoComplaintsB';
import { MemoryKeyValue } from '../src/storage/keyValue';

/** The Overview tab: counts and charts built from the stored records and signals. */

async function demoService() {
  const service = new FieldSignalService(new MemoryKeyValue(), undefined, () => new Date('2026-12-11T10:00:00Z'));
  await service.mergeAliases(DEMO_ALIASES);
  await service.importComplaints(DEMO_COMPLAINTS_CSV, 'a.csv', 'acc-1');
  await service.importComplaints(DEMO_B_COMPLAINTS_CSV, 'b.csv', 'acc-1');
  return service;
}

describe('overview', () => {
  it('is empty and says so when nothing is imported', async () => {
    const o = await new FieldSignalService(new MemoryKeyValue()).overview();
    expect(o).toMatchObject({ recordCount: 0, signalCount: 0, components: [], symptoms: [], weekly: [], topSignals: [], firstObservedAt: null });
  });

  it('agrees with the signal list and counts every record exactly once', async () => {
    const service = await demoService();
    const [o, list] = await Promise.all([service.overview(), service.listSignals()]);
    expect(o.recordCount).toBe(list.recordCount);
    expect(o.signalCount).toBe(list.signals.length);
    expect(o.syntheticOnly).toBe(true);
    const grouped = new Set(list.signals.flatMap((s) => s.id)).size;
    expect(grouped).toBe(o.signalCount);
    // Weekly buckets add up to all records with a usable date.
    expect(o.weekly.reduce((n, w) => n + w.count, 0)).toBe(o.recordCount);
    expect(o.firstObservedAt! <= o.lastObservedAt!).toBe(true);
  });

  it('builds a component Pareto with alias names folded into the canonical component', async () => {
    const service = await demoService();
    const o = await service.overview();
    const names = o.components.map((c) => c.component);
    // The demo uses the alias "EPS unit" for electric steering assist; it must not appear as its own bar.
    expect(names).toContain('Electric steering assist');
    expect(names.some((n) => n.toLowerCase() === 'eps unit')).toBe(false);
    for (let i = 1; i < o.components.length; i++) expect(o.components[i - 1]!.records).toBeGreaterThanOrEqual(o.components[i]!.records);
    for (const c of o.components) expect(c.inSignals).toBeLessThanOrEqual(c.records);
    expect(o.components.length).toBeLessThanOrEqual(8);
  });

  it('counts records in signals per shared symptom, and lists the largest signals first', async () => {
    const service = await demoService();
    const o = await service.overview();
    const steering = o.symptoms.find((s) => s.symptom === 'STEERING_ASSIST_INTERRUPTION');
    expect(steering).toMatchObject({ records: 9, signals: 1 });
    expect(o.topSignals[0]).toMatchObject({ component: 'Electric steering assist', records: 9, priority: 'P2', state: 'candidate', reportedAgain: false });
    expect(o.topSignals.length).toBeLessThanOrEqual(5);
  });

  it('reflects review decisions, investigation links and the reported-again flag', async () => {
    const service = await demoService();
    const before = await service.overview();
    const id = before.topSignals[0]!.id;
    await service.addInvestigationLink(id, 'KAN-10', 'created', 'acc-1');
    await service.noteReportedAgain(id, 'earlier', 9);
    const after = await service.overview();
    expect(after.investigatingCount).toBe(before.investigatingCount + 1);
    expect(after.reportedAgainCount).toBe(1);
    expect(after.topSignals[0]).toMatchObject({ id, reportedAgain: true });
    expect(after.reviewSoonCount).toBeGreaterThanOrEqual(1);
  });
});
