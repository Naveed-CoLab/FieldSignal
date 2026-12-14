import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decodeFileData, FieldSignalService } from '../src/app/service';
import { DEMO_ALIASES } from '../src/demo/demoAliases';
import { DEMO_COMPLAINTS_CSV } from '../src/demo/demoComplaints';
import { DEMO_B_COMPLAINTS_CSV } from '../src/demo/demoComplaintsB';
import { ChunkedList, MemoryKeyValue } from '../src/storage/keyValue';

const NOW = () => new Date('2026-12-11T10:00:00Z');
const ALIASES = { 'Electric steering assist': ['EPS unit'] };

async function seeded() {
  const kv = new MemoryKeyValue();
  const service = new FieldSignalService(kv, undefined, NOW);
  await service.saveConfig({ aliases: ALIASES });
  const result = await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
  return { kv, service, result };
}

describe('bundled demo dataset', () => {
  it('matches datasets/demo/complaints.csv', () => {
    const file = readFileSync(fileURLToPath(new URL('../datasets/demo/complaints.csv', import.meta.url)), 'utf8');
    expect(DEMO_COMPLAINTS_CSV).toBe(file.replace(/\r\n/g, '\n'));
  });

  it('matches datasets/demo/complaints-b.csv', () => {
    const file = readFileSync(fileURLToPath(new URL('../datasets/demo/complaints-b.csv', import.meta.url)), 'utf8');
    expect(DEMO_B_COMPLAINTS_CSV).toBe(file.replace(/\r\n/g, '\n'));
  });
});

describe('FieldSignalService import', () => {
  it('imports, summarises and marks the dataset synthetic', async () => {
    const { result } = await seeded();
    expect(result.fileError).toBeNull();
    expect(result.summary).toMatchObject({
      fileName: 'demo.csv',
      actorAccountId: 'acc-1',
      totalRows: 32,
      acceptedCount: 29,
      duplicateCount: 1,
      rejectedCount: 2,
      ungroupedMissingComponent: 3,
      synthetic: true,
    });
    expect(result.rejected).toHaveLength(2);
  });

  it('is idempotent: importing the same file again adds nothing', async () => {
    const { service } = await seeded();
    const before = await service.listSignals();
    const again = await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
    expect(again.summary).toMatchObject({ acceptedCount: 0, duplicateCount: 30 });
    const after = await service.listSignals();
    expect(after.recordCount).toBe(before.recordCount);
    expect(after.signals).toEqual(before.signals);
    expect(await service.listImports()).toHaveLength(2);
  });

  it('returns a file error and stores nothing for a bad file', async () => {
    const kv = new MemoryKeyValue();
    const service = new FieldSignalService(kv, undefined, NOW);
    const result = await service.importComplaints('a,b\n1,2', 'bad.csv', 'acc-1');
    expect(result.fileError).toMatch(/Missing required column/);
    expect((await service.listSignals()).recordCount).toBe(0);
  });
});

describe('FieldSignalService signals', () => {
  it('lists suggested signals as candidates, largest first', async () => {
    const { service } = await seeded();
    const { signals, recordCount, syntheticOnly } = await service.listSignals();
    expect(recordCount).toBe(29);
    expect(syntheticOnly).toBe(true);
    expect(signals[0]).toMatchObject({ component: 'Electric steering assist', recordCount: 9, triagePriority: 'P2', state: 'candidate' });
    expect(signals.map((s) => s.recordCount)).toEqual([9, 4, 3, 3, 2]);
  });

  it('returns signal detail with original records, mapped phrases and a weekly volume series', async () => {
    const { service } = await seeded();
    const { signals } = await service.listSignals();
    const detail = (await service.getSignal(signals[0]!.id))!;
    expect(detail.records).toHaveLength(9);
    expect(detail.records[0]!.complaintTextOriginal).toBe('Intermittent loss of steering assist during a low speed turn');
    expect(detail.records.every((r) => r.concepts.some((c) => c.concept === 'STEERING_ASSIST_INTERRUPTION'))).toBe(true);
    expect(detail.trend.reduce((n, w) => n + w.count, 0)).toBe(9);
    expect(detail.trendLabel).toMatch(/not a failure rate/);
    expect(await service.getSignal('FS-NOPE')).toBeNull();
  });

  it('records a review decision with reason, actor and time, and requires a reason', async () => {
    const { service } = await seeded();
    const id = (await service.listSignals()).signals[0]!.id;
    expect(await service.reviewSignal(id, 'reviewed', '', 'acc-2')).toMatchObject({ ok: false });
    expect(await service.reviewSignal(id, 'reviewed', 'Looks like one pattern', 'acc-2')).toEqual({ ok: true });
    const detail = (await service.getSignal(id))!;
    expect(detail.state).toBe('reviewed');
    expect(detail.decision).toMatchObject({ reason: 'Looks like one pattern', actorAccountId: 'acc-2', decidedAt: '2026-12-11T10:00:00.000Z' });
    expect((await service.reviewSignal('FS-NOPE', 'dismissed', 'no', 'acc-2')).ok).toBe(false);
  });

  it('keeps a human decision when the same signal is recomputed', async () => {
    const { service } = await seeded();
    const id = (await service.listSignals()).signals[0]!.id;
    await service.reviewSignal(id, 'investigating', 'Opened investigation', 'acc-2');
    await service.recomputeSignals();
    expect((await service.listSignals()).signals.find((s) => s.id === id)!.state).toBe('investigating');
  });

  it('lists records that are ungrouped for a missing component', async () => {
    const { service } = await seeded();
    const incomplete = await service.listIncompleteRecords();
    expect(incomplete.map((r) => r.sourceRecordId)).toEqual(['DEMO-027', 'DEMO-028', 'DEMO-029']);
  });

  it('clearData removes records, signals, decisions and import history', async () => {
    const { service } = await seeded();
    await service.clearData();
    expect(await service.listSignals()).toMatchObject({ signals: [], recordCount: 0 });
    expect(await service.listImports()).toEqual([]);
  });
});

describe('demo load path', () => {
  it('seeds the demo aliases so the main signal has all nine records, even when data was imported first', async () => {
    const service = new FieldSignalService(new MemoryKeyValue(), undefined, NOW);
    // Imported without aliases: the "EPS unit" record is treated as a different component.
    await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
    expect((await service.listSignals()).signals[0]!.recordCount).toBe(8);
    // Loading the demo again merges the aliases and recomputes, without duplicating records.
    await service.mergeAliases(DEMO_ALIASES);
    const again = await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
    expect(again.summary!.acceptedCount).toBe(0);
    const { signals, recordCount } = await service.listSignals();
    expect(recordCount).toBe(29);
    expect(signals[0]!.recordCount).toBe(9);
    expect((await service.getConfig()).aliases).toEqual(DEMO_ALIASES);
  });

  it('merging aliases keeps existing ones', async () => {
    const service = new FieldSignalService(new MemoryKeyValue(), undefined, NOW);
    await service.saveConfig({ aliases: { 'Brake booster': ['Servo'] } });
    await service.mergeAliases(DEMO_ALIASES);
    expect((await service.getConfig()).aliases).toEqual({ 'Brake booster': ['Servo'], ...DEMO_ALIASES });
  });
});

describe('configuration', () => {
  it('normalises and validates input', async () => {
    const service = new FieldSignalService(new MemoryKeyValue(), undefined, NOW);
    const ok = await service.saveConfig({ projectKey: ' auto ', investigationIssueTypes: ['Bug', ' Bug', ''], confluenceSpaceKeys: ['QUAL'] });
    expect(ok.problems).toEqual([]);
    expect(ok.config).toMatchObject({ projectKey: 'AUTO', investigationIssueTypes: ['Bug'], confluenceSpaceKeys: ['QUAL'], recurrenceCommentEnabled: false });
    const bad = await service.saveConfig({ projectKey: 'x) OR 1=1' });
    expect(bad.problems.length).toBe(1);
    expect((await service.getConfig()).projectKey).toBe('AUTO');
  });
});

describe('chunked storage', () => {
  it('splits a large list across chunks under the value size limit and reads it back', async () => {
    const kv = new MemoryKeyValue();
    const list = new ChunkedList<{ n: number; pad: string }>(kv, 'big', 10_000);
    const items = Array.from({ length: 300 }, (_, n) => ({ n, pad: 'x'.repeat(200) }));
    await list.writeAll(items);
    expect(kv.keys().filter((k) => /^big:\d+$/.test(k)).length).toBeGreaterThan(5);
    expect(await list.readAll()).toEqual(items);
    await list.writeAll(items.slice(0, 3));
    expect(kv.keys()).toEqual(['big:0', 'big:meta']);
  });
});

describe('decodeFileData', () => {
  const csv = 'source_record_id,source_system\nA,B — ü\n';
  const b64 = Buffer.from(csv, 'utf8').toString('base64');
  it('accepts plain text, bare base64 and data URLs', () => {
    expect(decodeFileData(csv)).toBe(csv);
    expect(decodeFileData(b64)).toBe(csv);
    expect(decodeFileData(`data:text/csv;base64,${b64}`)).toBe(csv);
    expect(decodeFileData(`data:text/csv,${encodeURIComponent(csv)}`)).toBe(csv);
  });
});
