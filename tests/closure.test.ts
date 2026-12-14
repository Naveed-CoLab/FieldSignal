import { describe, expect, it } from 'vitest';
import { checkIssueRecurrence, findRelatedInvestigations } from '../src/app/agentActions';
import { closedLabel, loadDemoHistory, removeDemoHistory, type DemoIssuePort } from '../src/app/demoHistory';
import {
  buildIssueContext,
  findHistory,
  ownInvestigationRecurrence,
  queryForSignal,
  type AtlassianPort,
  type IssueDetail,
  type PortSearchResult,
} from '../src/app/historySearch';
import { DEFAULT_CONFIG, FieldSignalService, type AppConfig } from '../src/app/service';
import { DEMO_ALIASES } from '../src/demo/demoAliases';
import { DEMO_COMPLAINTS_CSV } from '../src/demo/demoComplaints';
import { DEMO_HISTORY } from '../src/demo/demoHistory';
import { closureOf, countAfter, recurrenceAfterClosure, REPORTED_AGAIN_CAVEAT, type ClosureInput } from '../src/domain/closure';
import { rankHistory, type HistoryCandidate, type HistoryQuery } from '../src/domain/history';
import { MemoryKeyValue } from '../src/storage/keyValue';

/**
 * "Reported again after closure": complaints, or a new issue, dated after earlier work on the
 * same symptom was closed. Dates only; never a statement about why.
 */

const open: ClosureInput = { labels: [], resolvedAt: null, statusCategory: 'indeterminate', statusChangedAt: null };

describe('closureOf', () => {
  it('reads Jira resolution date only when the status is in the Done category', () => {
    expect(closureOf({ ...open, statusCategory: 'done', resolvedAt: '2026-08-20T14:03:11.000+0500' })).toEqual({ closedOn: '2026-08-20', source: 'jira_resolution' });
    // A resolution date left behind on a reopened issue is not a closure.
    expect(closureOf({ ...open, statusCategory: 'indeterminate', resolvedAt: '2026-08-20T14:03:11.000+0500' })).toBeNull();
  });

  it('falls back to the day the status entered Done when there is no resolution date', () => {
    expect(closureOf({ ...open, statusCategory: 'done', statusChangedAt: '2026-07-01T08:00:00.000+0000' })).toEqual({ closedOn: '2026-07-01', source: 'jira_status' });
  });

  it('lets an explicit closed-YYYY-MM-DD label state the real closure day of migrated history', () => {
    const migrated = { labels: ['eps', 'closed-2026-08-20'], resolvedAt: '2026-12-12T10:00:00.000+0000', statusCategory: 'done', statusChangedAt: '2026-12-12T10:00:00.000+0000' };
    expect(closureOf(migrated)).toEqual({ closedOn: '2026-08-20', source: 'label' });
    // The latest stated day wins when a work item was closed more than once.
    expect(closureOf({ ...open, labels: ['closed-2026-03-01', 'Closed-2026-08-20'] })?.closedOn).toBe('2026-08-20');
  });

  it('ignores labels that are not a real calendar day, and never reads a date from other text', () => {
    expect(closureOf({ ...open, labels: ['closed-2026-02-30', 'closed-soon', 'closed-20260820', 'was-closed-2026-08-20'] })).toBeNull();
  });

  it('returns null for an open item', () => {
    expect(closureOf(open)).toBeNull();
    expect(closureOf({ ...open, statusCategory: 'done' })).toBeNull();
  });
});

describe('countAfter', () => {
  it('counts only later calendar days; the closure day itself is not "after"', () => {
    const c = countAfter('2026-08-20', ['2026-08-19T23:59:00Z', '2026-08-20T23:00:00Z', '2026-08-21T00:00:00Z', '2026-11-04T00:00:00Z']);
    expect(c).toEqual({ after: 2, total: 4, firstAfter: '2026-08-21', lastAfter: '2026-11-04' });
  });

  it('reports nothing after when every date is earlier', () => {
    expect(countAfter('2026-12-01', ['2026-09-02T00:00:00Z'])).toEqual({ after: 0, total: 1, firstAfter: null, lastAfter: null });
  });
});

// ---- the synthetic demo history, as the Jira client would return it --------------------------------

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const demoJira: HistoryCandidate[] = DEMO_HISTORY.jiraIssues.map((i, n) => {
  const closedOn = 'closedOn' in i ? i.closedOn : null;
  const labels = [...i.labels, ...i.components.map(slug), ...(closedOn ? [closedLabel(closedOn)] : [])];
  const done = i.status === 'Done';
  return {
    source: 'jira' as const,
    id: `KAN-${n + 1}`,
    title: i.summary,
    path: `/browse/KAN-${n + 1}`,
    text: `${i.summary}. ${i.description}`,
    components: null,
    labels,
    typeName: 'Task',
    status: i.status,
    date: '2026-12-12T10:00:00Z',
    container: 'KAN',
    // Jira stamps the setup day as the resolution date; the label states the real closure day.
    closure: closureOf({ labels, resolvedAt: done ? '2026-12-12T10:00:00.000+0000' : null, statusCategory: done ? 'done' : 'indeterminate', statusChangedAt: null }),
  };
});

const STEERING_QUERY: HistoryQuery = {
  texts: ['Steering assistance cuts out during parking manoeuvre', 'Assist dropout when manoeuvring in a car park'],
  component: 'Electric steering assist',
  aliases: DEMO_ALIASES,
  productTerms: [],
  windowStart: '2026-09-02T00:00:00Z',
  windowEnd: '2026-11-04T00:00:00Z',
  relevantIssueTypes: [],
};
const STEERING_DATES = ['2026-09-02T00:00:00Z', '2026-10-14T00:00:00Z', '2026-11-04T00:00:00Z'];

describe('recurrenceAfterClosure', () => {
  const ranked = rankHistory(STEERING_QUERY, demoJira);

  it('names the earlier closed investigation on the same symptom, with the dates', () => {
    const found = recurrenceAfterClosure(ranked, STEERING_DATES);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      id: 'KAN-1',
      closedOn: '2026-08-20',
      closedSource: 'label',
      relation: 'earlier_work',
      sharedConcepts: ['STEERING_ASSIST_INTERRUPTION'],
      after: 3,
      total: 3,
      firstAfter: '2026-09-02',
      lastAfter: '2026-11-04',
    });
  });

  it('leaves out closed work that sets the symptom aside, even on the same component', () => {
    // KAN-2 is closed and on the same component, but describes constant heavy steering,
    // "unrelated to assist interruption events".
    expect(demoJira[1]!.closure?.closedOn).toBe('2026-06-12');
    expect(recurrenceAfterClosure(ranked, STEERING_DATES).map((r) => r.id)).not.toContain('KAN-2');
  });

  it('leaves out work that is still open, and work on a different component', () => {
    const ids = recurrenceAfterClosure(ranked, STEERING_DATES).map((r) => r.id);
    expect(ids).not.toContain('KAN-3');
    expect(ids).not.toContain('KAN-4');
    const mismatch = rankHistory(STEERING_QUERY, [{ ...demoJira[0]!, components: ['Brake booster'] }]);
    expect(recurrenceAfterClosure(mismatch, STEERING_DATES)).toEqual([]);
  });

  it('finds nothing when every record is dated on or before the closure day', () => {
    expect(recurrenceAfterClosure(ranked, ['2026-08-01T00:00:00Z', '2026-08-20T00:00:00Z'])).toEqual([]);
    expect(recurrenceAfterClosure(ranked, [])).toEqual([]);
  });

  it('words its caveat so that it cannot be read as a verdict on the earlier fix', () => {
    expect(REPORTED_AGAIN_CAVEAT).toMatch(/does not show that the earlier corrective action failed/);
    expect(REPORTED_AGAIN_CAVEAT).toMatch(/does not show why/);
  });
});

// ---- application layer -----------------------------------------------------------------------------

class FakePort implements AtlassianPort {
  constructor(
    private issues: HistoryCandidate[],
    private byKey: Record<string, IssueDetail> = {},
    private jiraState: PortSearchResult['state'] = 'ok',
  ) {}
  async searchIssues(): Promise<PortSearchResult> {
    return { state: this.jiraState, candidates: this.jiraState === 'ok' ? this.issues : [] };
  }
  async searchPages(): Promise<PortSearchResult> {
    return { state: 'ok', candidates: [] };
  }
  async getIssue(key: string) {
    const issue = this.byKey[key] ?? null;
    return { state: (issue ? 'ok' : 'denied') as PortSearchResult['state'], issue };
  }
}

const CONFIG: AppConfig = { ...DEFAULT_CONFIG, projectKey: 'KAN', aliases: DEMO_ALIASES };

async function seededService() {
  const service = new FieldSignalService(new MemoryKeyValue(), undefined, () => new Date('2026-12-11T10:00:00Z'));
  await service.saveConfig({ projectKey: 'KAN' });
  await service.mergeAliases(DEMO_ALIASES);
  await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
  return service;
}

const steeringSignal = async (service: FieldSignalService) => {
  const { signals } = await service.listSignals();
  return (await service.getSignal(signals.find((s) => s.component === 'Electric steering assist')!.id))!;
};

const issue = (over: Partial<IssueDetail>): IssueDetail => ({
  key: 'KAN-9',
  projectKey: 'KAN',
  summary: 'Customer reports power steering assist cuts out while parking',
  descriptionText: 'Dealer could not reproduce. Assist returned after restart.',
  components: null,
  labels: [],
  typeName: 'Task',
  created: '2026-12-10T09:00:00Z',
  updated: '2026-12-10T09:30:00Z',
  ...over,
});

describe('history search reports complaints dated after closure', () => {
  it('counts the signal records dated after the earlier investigation was closed', async () => {
    const service = await seededService();
    const detail = await steeringSignal(service);
    const res = await findHistory(new FakePort(demoJira), CONFIG, {
      query: queryForSignal(detail.group, detail.records, DEMO_ALIASES, CONFIG),
      excludeIssueKeys: [],
      fallbackProjectKey: null,
      datedItems: { dates: detail.records.map((r) => r.observedAt), subject: 'records' },
    });
    expect(res.reportedAgainSubject).toBe('records');
    expect(res.reportedAgain).toHaveLength(1);
    expect(res.reportedAgain[0]).toMatchObject({ id: 'KAN-1', closedOn: '2026-08-20', after: 9, total: 9, firstAfter: '2026-09-02', lastAfter: '2026-11-04' });
  });

  it('says nothing when no dates are supplied, and never names an excluded issue', async () => {
    const service = await seededService();
    const detail = await steeringSignal(service);
    const query = queryForSignal(detail.group, detail.records, DEMO_ALIASES, CONFIG);
    const plain = await findHistory(new FakePort(demoJira), CONFIG, { query, excludeIssueKeys: [], fallbackProjectKey: null });
    expect(plain.reportedAgain).toEqual([]);
    const excluded = await findHistory(new FakePort(demoJira), CONFIG, {
      query,
      excludeIssueKeys: ['KAN-1'],
      fallbackProjectKey: null,
      datedItems: { dates: detail.records.map((r) => r.observedAt), subject: 'records' },
    });
    expect(excluded.reportedAgain).toEqual([]);
  });

  it('tells a new issue that it was created after the earlier investigation was closed', async () => {
    const service = await seededService();
    const { groups, records } = await service.signalsAndRecords();
    const ctx = await buildIssueContext(new FakePort(demoJira, { 'KAN-9': issue({}) }), CONFIG, 'KAN-9', groups, records);
    expect(ctx.history!.reportedAgainSubject).toBe('issue');
    expect(ctx.history!.reportedAgain[0]).toMatchObject({ id: 'KAN-1', closedOn: '2026-08-20', after: 1, total: 1, firstAfter: '2026-12-10' });
  });

  it('stays silent for an issue raised before the earlier investigation was closed', async () => {
    const service = await seededService();
    const { groups, records } = await service.signalsAndRecords();
    const early = issue({ created: '2026-08-01T09:00:00Z', updated: '2026-08-01T09:00:00Z' });
    const ctx = await buildIssueContext(new FakePort(demoJira, { 'KAN-9': early }), CONFIG, 'KAN-9', groups, records);
    expect(ctx.history!.reportedAgain).toEqual([]);
  });
});

describe("a signal's own investigation", () => {
  const dates = ['2026-09-02T00:00:00Z', '2026-10-14T00:00:00Z', '2026-11-04T00:00:00Z'];

  it('reports records dated after the investigation created from the signal was closed', async () => {
    const closed = issue({ key: 'KAN-10', summary: 'Investigate steering assist interruption', closure: { closedOn: '2026-10-01', source: 'jira_resolution' } });
    const found = await ownInvestigationRecurrence(new FakePort([], { 'KAN-10': closed }), ['KAN-10'], dates, ['STEERING_ASSIST_INTERRUPTION']);
    expect(found).toEqual([
      {
        id: 'KAN-10',
        title: 'Investigate steering assist interruption',
        path: '/browse/KAN-10',
        closedOn: '2026-10-01',
        closedSource: 'jira_resolution',
        relation: 'own_investigation',
        sharedConcepts: ['STEERING_ASSIST_INTERRUPTION'],
        after: 2,
        total: 3,
        firstAfter: '2026-10-14',
        lastAfter: '2026-11-04',
      },
    ]);
  });

  it('is silent while the investigation is open, and skips one the viewer cannot read', async () => {
    const stillOpen = issue({ key: 'KAN-10', closure: null });
    expect(await ownInvestigationRecurrence(new FakePort([], { 'KAN-10': stillOpen }), ['KAN-10', 'KAN-77'], dates, [])).toEqual([]);
  });
});

describe('the signal list remembers only a count', () => {
  it('flags a signal after a check, clears it when a later check finds nothing, and forgets it with the data', async () => {
    const service = await seededService();
    const id = (await steeringSignal(service)).group.id;
    expect((await service.listSignals()).signals.every((s) => s.reportedAgainAfterClosure === 0)).toBe(true);

    await service.noteReportedAgain(id, 'earlier', 9);
    await service.noteReportedAgain(id, 'own', 2);
    const flagged = (await service.listSignals()).signals;
    expect(flagged.find((s) => s.id === id)!.reportedAgainAfterClosure).toBe(9);
    expect(flagged.filter((s) => s.reportedAgainAfterClosure > 0)).toHaveLength(1);

    await service.noteReportedAgain(id, 'earlier', 0);
    expect((await service.listSignals()).signals.find((s) => s.id === id)!.reportedAgainAfterClosure).toBe(2);
    await service.noteReportedAgain(id, 'own', 0);
    expect((await service.listSignals()).signals.find((s) => s.id === id)!.reportedAgainAfterClosure).toBe(0);

    await service.noteReportedAgain(id, 'earlier', 9);
    await service.clearData();
    await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
    expect((await service.listSignals()).signals.every((s) => s.reportedAgainAfterClosure === 0)).toBe(true);
  });

  it('stores no issue key, title or date, and ignores a signal that does not exist', async () => {
    const kv = new MemoryKeyValue();
    const service = new FieldSignalService(kv, undefined, () => new Date('2026-12-11T10:00:00Z'));
    await service.mergeAliases(DEMO_ALIASES);
    await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
    const id = (await steeringSignal(service)).group.id;
    await service.noteReportedAgain('FS-NOPE', 'earlier', 4);
    expect(await kv.get('reportedAgain')).toBeUndefined();
    await service.noteReportedAgain(id, 'earlier', 9);
    expect(await kv.get('reportedAgain')).toEqual({ [id]: { earlier: 9, own: 0, checkedAt: '2026-12-11T10:00:00.000Z' } });
  });
});

describe('the agent actions carry the finding as an observed fact', () => {
  it('find-related-investigations returns the closed work item, the dates and the caveat', async () => {
    const service = await seededService();
    const id = (await steeringSignal(service)).group.id;
    const out = await findRelatedInvestigations(service, new FakePort(demoJira), { signalId: id }, null);
    if (!out.found) throw new Error('expected the signal to be found');
    expect(out.reportedAgainAfterClosure).toEqual([
      {
        earlierWorkItem: 'KAN-1',
        title: DEMO_HISTORY.jiraIssues[0].summary,
        closedOn: '2026-08-20',
        closureDateSource: 'stated by its label closed-2026-08-20',
        sharedSymptom: 'steering assist interruption',
        complaintRecordsDatedAfterClosure: 9,
        complaintRecordsInSignal: 9,
        firstAfterClosure: '2026-09-02',
        latestAfterClosure: '2026-11-04',
      },
    ]);
    expect(out.reportedAgainCaveat).toBe(REPORTED_AGAIN_CAVEAT);
    expect(out.priorJiraInvestigations.results[0]).toMatchObject({ reference: 'KAN-1', closedOn: '2026-08-20' });
  });

  it('check-issue-recurrence says the issue was created after the closure, and gives no caveat when there is nothing to report', async () => {
    const service = await seededService();
    const after = await checkIssueRecurrence(service, new FakePort(demoJira, { 'KAN-9': issue({}) }), { issueKey: 'KAN-9' }, null);
    if (!after.checked) throw new Error('expected the issue to be checked');
    expect(after.reportedAgainAfterClosure[0]).toMatchObject({ earlierWorkItem: 'KAN-1', closedOn: '2026-08-20', thisIssueWasCreatedAfterClosure: true, issueCreatedOn: '2026-12-10' });

    const before = await checkIssueRecurrence(service, new FakePort(demoJira, { 'KAN-9': issue({ created: '2026-08-01T09:00:00Z' }) }), { issueKey: 'KAN-9' }, null);
    if (!before.checked) throw new Error('expected the issue to be checked');
    expect(before.reportedAgainAfterClosure).toEqual([]);
    expect(before.reportedAgainCaveat).toBeNull();
  });
});

describe('demo setup closes the synthetic past investigations', () => {
  function fakeDemoPort(closeWorks = true) {
    const store = new Map<string, { labels: string[]; closed: boolean }>();
    const closeCalls: { key: string; labels: string[] }[] = [];
    let n = 0;
    const port: DemoIssuePort = {
      async create(input) {
        const key = `KAN-${++n}`;
        store.set(key, { labels: input.labels, closed: false });
        return { ok: true, key };
      },
      async exists(key) {
        return store.has(key);
      },
      async remove(key) {
        store.delete(key);
        return { ok: true, status: 204 };
      },
      async close(key, labels) {
        closeCalls.push({ key, labels });
        if (!closeWorks) return false;
        const item = store.get(key)!;
        item.labels = [...new Set([...item.labels, ...labels])];
        item.closed = true;
        return true;
      },
    };
    return { port, store, closeCalls };
  }

  const closedItems = DEMO_HISTORY.jiraIssues.filter((i) => 'closedOn' in i);

  it('states the closure day in a label and closes the issue, but leaves the open investigation open', async () => {
    const { port, store, closeCalls } = fakeDemoPort();
    await loadDemoHistory(new MemoryKeyValue(), port, 'KAN', 'Task');
    expect(closedItems).toHaveLength(3);
    expect(store.get('KAN-1')!.labels).toContain('closed-2026-08-20');
    expect([...store.values()].filter((i) => i.closed)).toHaveLength(3);
    // The battery investigation is "In Progress" in the synthetic history.
    expect(store.get('KAN-4')).toMatchObject({ closed: false });
    expect(store.get('KAN-4')!.labels.some((l) => l.startsWith('closed-'))).toBe(false);
    expect(closeCalls).toHaveLength(3);
  });

  it('every synthetic closure day is before the synthetic complaint it is compared with', () => {
    for (const item of closedItems) expect('closedOn' in item && item.closedOn < '2026-09-01').toBe(true);
  });

  it('does not repeat the calls on a second setup', async () => {
    const kv = new MemoryKeyValue();
    const { port, closeCalls } = fakeDemoPort();
    await loadDemoHistory(kv, port, 'KAN', 'Task');
    await loadDemoHistory(kv, port, 'KAN', 'Task');
    expect(closeCalls).toHaveLength(3);
  });

  it('brings issues from an earlier version of the demo up to date, and retries after a failure', async () => {
    const kv = new MemoryKeyValue();
    // An earlier version created the issues without closing them.
    const old = fakeDemoPort(false);
    await loadDemoHistory(kv, old.port, 'KAN', 'Task');
    expect(old.closeCalls).toHaveLength(3);
    expect([...old.store.values()].some((i) => i.closed)).toBe(false);

    const port: DemoIssuePort = { ...old.port, close: async (key, labels) => { old.store.get(key)!.labels.push(...labels); old.store.get(key)!.closed = true; return true; } };
    const again = await loadDemoHistory(kv, port, 'KAN', 'Task');
    expect(again.created).toEqual([]);
    expect([...old.store.values()].filter((i) => i.closed)).toHaveLength(3);

    const removed = await removeDemoHistory(kv, port);
    expect(removed.removed).toHaveLength(DEMO_HISTORY.jiraIssues.length);
    expect(await kv.get('demo:jiraIssuesClosed')).toBeUndefined();
  });
});
