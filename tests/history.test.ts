import { describe, expect, it } from 'vitest';
import { demoHistoryStatus, loadDemoHistory, removeDemoHistory, type DemoIssuePort } from '../src/app/demoHistory';
import { buildIssueContext, findHistory, queryForSignal, type AtlassianPort, type IssueDetail, type PortSearchResult } from '../src/app/historySearch';
import { DEFAULT_CONFIG, FieldSignalService, type AppConfig } from '../src/app/service';
import { DEMO_ALIASES } from '../src/demo/demoAliases';
import { DEMO_COMPLAINTS_CSV } from '../src/demo/demoComplaints';
import { DEMO_HISTORY } from '../src/demo/demoHistory';
import { adfToText, cleanExcerpt, findComponentEvidence, rankHistory, type HistoryCandidate, type HistoryQuery } from '../src/domain/history';
import { MemoryKeyValue } from '../src/storage/keyValue';

const ALIASES = DEMO_ALIASES;

const candidate = (over: Partial<HistoryCandidate>): HistoryCandidate => ({
  source: 'jira',
  id: 'KAN-1',
  title: 't',
  path: '/browse/KAN-1',
  text: '',
  components: null,
  labels: [],
  typeName: 'Task',
  status: 'Done',
  date: '2026-10-10T00:00:00Z',
  container: 'KAN',
  ...over,
});

const QUERY: HistoryQuery = {
  texts: ['Steering assistance cuts out during parking manoeuvre', 'Assist dropout when manoeuvring in a car park'],
  component: 'Electric steering assist',
  aliases: ALIASES,
  productTerms: ['MODEL-X', 'Platform-A'],
  windowStart: '2026-09-02T00:00:00Z',
  windowEnd: '2026-11-04T00:00:00Z',
  relevantIssueTypes: [],
};

/** The synthetic demo history, as the search port would return it. */
const demoJira: HistoryCandidate[] = DEMO_HISTORY.jiraIssues.map((i, n) =>
  candidate({
    id: `KAN-${n + 1}`,
    path: `/browse/KAN-${n + 1}`,
    title: i.summary,
    text: `${i.summary}. ${i.description}`,
    labels: [...i.labels, i.components[0]!.toLowerCase().replace(/[^a-z0-9]+/g, '-')],
  }),
);
const demoPages: HistoryCandidate[] = DEMO_HISTORY.confluencePages.map((p, n) =>
  candidate({ source: 'confluence', id: String(100 + n), path: `/wiki/x/${n}`, title: p.title, text: `${p.title}. ${p.body}`, labels: [...p.labels], typeName: null, container: 'Quality' }),
);

describe('component evidence precedence', () => {
  it('prefers the structured field, then labels, then a text mention', () => {
    expect(findComponentEvidence(candidate({ components: ['Electric steering assist'], labels: ['brakes'] }), QUERY.component, ALIASES)).toMatchObject({ tier: 'structured_field', relation: 'exact' });
    expect(findComponentEvidence(candidate({ components: ['EPS unit'] }), QUERY.component, ALIASES)).toMatchObject({ tier: 'structured_field', relation: 'alias' });
    expect(findComponentEvidence(candidate({ labels: ['electric-steering-assist'] }), QUERY.component, ALIASES)).toMatchObject({ tier: 'label', relation: 'exact' });
    expect(findComponentEvidence(candidate({ text: 'Fault found in the EPS unit after test' }), QUERY.component, ALIASES)).toMatchObject({ tier: 'description', relation: 'alias' });
  });

  it('treats a filled components field naming something else as a known mismatch', () => {
    expect(findComponentEvidence(candidate({ components: ['Brake booster'] }), QUERY.component, ALIASES)).toMatchObject({ relation: 'mismatch' });
  });

  it('returns unavailable, not mismatch, when there is nothing to go on', () => {
    expect(findComponentEvidence(candidate({ components: null, text: 'Unrelated text' }), QUERY.component, ALIASES)).toBeNull();
    expect(findComponentEvidence(candidate({ components: [] }), QUERY.component, ALIASES)).toBeNull();
    expect(findComponentEvidence(candidate({ components: ['x'] }), null, ALIASES)).toBeNull();
  });
});

describe('rankHistory on the synthetic demo history', () => {
  const ranked = rankHistory(QUERY, demoJira);

  it('puts the engineering-language EPS investigation first, above the same-component hard negative', () => {
    expect(ranked[0]!.item.title).toMatch(/intermittent assist loss/i);
    expect(ranked[0]!.sharedConcepts).toEqual(['STEERING_ASSIST_INTERRUPTION']);
    const heavy = ranked.find((r) => /high steering effort/i.test(r.item.title))!;
    expect(heavy.sharedConcepts).toEqual([]);
    expect(ranked[0]!.score!).toBeGreaterThan(heavy.score! + 0.15);
  });

  it('ranks unrelated-component history lowest', () => {
    const last = ranked[ranked.length - 1]!;
    expect(last.item.title).toMatch(/brake squeal|over-temperature/i);
  });

  it('explains each result and shows feature coverage; missing metadata is unavailable, not zero', () => {
    const top = ranked[0]!;
    expect(top.reasons.join(' ')).toMatch(/Same symptom concept: steering assist interruption/);
    expect(top.reasons.join(' ')).toMatch(/as a label/);
    expect(top.coverage).toMatch(/based on \d of 5 features/);
    // No investigation issue types are configured, so document type is unavailable.
    expect(top.features.documentType).toBeNull();
    expect(top.unavailable).toContain('documentType');
    expect(top.caveat).toMatch(/not confirmation of the same failure mode/);
  });

  it('matches consumer wording to an engineering-language 8D page and reads the document type from labels', () => {
    const pages = rankHistory(QUERY, demoPages);
    expect(pages[0]!.item.title).toMatch(/8D Report/);
    expect(pages[0]!.documentType).toBe('8D');
    expect(pages[0]!.features.documentType).toBe(1);
    expect(pages[pages.length - 1]!.item.title).toMatch(/Control plan/);
  });

  it('uses configured investigation types as document-type evidence for Jira', () => {
    const [r] = rankHistory({ ...QUERY, relevantIssueTypes: ['Bug'] }, [candidate({ typeName: 'Task', text: 'Assist dropout at low speed, steering' })]);
    expect(r!.features.documentType).toBe(0);
    const [ok] = rankHistory({ ...QUERY, relevantIssueTypes: ['task'] }, [candidate({ typeName: 'Task', text: 'Assist dropout at low speed, steering' })]);
    expect(ok!.features.documentType).toBe(1);
  });
});

describe('text helpers', () => {
  it('extracts text from Atlassian Document Format', () => {
    const adf = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Assist ' }, { type: 'text', text: 'dropout' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'Second' }] }] };
    expect(adfToText(adf).replace(/\s+/g, ' ').trim()).toBe('Assist dropout Second');
    expect(adfToText(null)).toBe('');
  });
  it('cleans Confluence highlight markers', () => {
    expect(cleanExcerpt('loss of @@@hl@@@assist@@@endhl@@@ at low&hellip;')).toBe('loss of assist at low');
  });
});

// ---- application layer with a fake Atlassian port ------------------------------------------

class FakePort implements AtlassianPort {
  jql: string[] = [];
  cql: string[] = [];
  constructor(
    private issues: HistoryCandidate[],
    private pages: HistoryCandidate[],
    private issue: IssueDetail | null = null,
    private jiraState: PortSearchResult['state'] = 'ok',
    private pageState: PortSearchResult['state'] = 'ok',
  ) {}
  async searchIssues(jql: string): Promise<PortSearchResult> {
    this.jql.push(jql);
    return { state: this.jiraState, candidates: this.jiraState === 'ok' ? this.issues : [] };
  }
  async searchPages(cql: string): Promise<PortSearchResult> {
    this.cql.push(cql);
    return { state: this.pageState, candidates: this.pageState === 'ok' ? this.pages : [] };
  }
  async getIssue() {
    return { state: (this.issue ? 'ok' : 'denied') as PortSearchResult['state'], issue: this.issue };
  }
}

const CONFIG: AppConfig = { ...DEFAULT_CONFIG, projectKey: 'KAN', confluenceSpaceKeys: ['QUAL'], aliases: ALIASES };

async function seededService() {
  const service = new FieldSignalService(new MemoryKeyValue(), undefined, () => new Date('2026-12-11T10:00:00Z'));
  await service.mergeAliases(DEMO_ALIASES);
  await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
  return service;
}

describe('findHistory', () => {
  it('searches only the configured project and spaces, and ranks the results', async () => {
    const service = await seededService();
    const detail = (await service.getSignal((await service.listSignals()).signals[0]!.id))!;
    const port = new FakePort(demoJira, demoPages);
    const res = await findHistory(port, CONFIG, { query: queryForSignal(detail.group, detail.records, ALIASES, CONFIG), excludeIssueKeys: [], fallbackProjectKey: null });

    expect(port.jql.every((q) => q.includes('project in ("KAN")'))).toBe(true);
    expect(port.cql.every((q) => q.includes('space in ("QUAL")'))).toBe(true);
    expect(res.jira.state).toBe('ok');
    expect(res.jira.results[0]!.item.title).toMatch(/intermittent assist loss/i);
    expect(res.confluence.results[0]!.item.title).toMatch(/8D Report/);
    expect(res.usedFallbackScope).toBe(false);
    expect(res.jira.queries.length).toBeGreaterThan(0);
  });

  it('reports not_configured instead of searching everything', async () => {
    const port = new FakePort(demoJira, demoPages);
    const res = await findHistory(port, { ...DEFAULT_CONFIG }, { query: QUERY, excludeIssueKeys: [], fallbackProjectKey: null });
    expect(res.jira.state).toBe('not_configured');
    expect(res.confluence.state).toBe('not_configured');
    expect(port.jql).toEqual([]);
    expect(port.cql).toEqual([]);
  });

  it('falls back to the issue project when no project is configured, and says so', async () => {
    const port = new FakePort(demoJira, []);
    const res = await findHistory(port, { ...DEFAULT_CONFIG }, { query: QUERY, excludeIssueKeys: [], fallbackProjectKey: 'KAN' });
    expect(res.usedFallbackScope).toBe(true);
    expect(res.searchedProjects).toEqual(['KAN']);
    expect(res.jira.state).toBe('ok');
  });

  it('surfaces denied, rate-limited and unavailable searches instead of implying nothing exists', async () => {
    const denied = await findHistory(new FakePort([], [], null, 'denied', 'unavailable'), CONFIG, { query: QUERY, excludeIssueKeys: [], fallbackProjectKey: null });
    expect(denied.jira.state).toBe('denied');
    expect(denied.confluence.state).toBe('unavailable');
    const limited = await findHistory(new FakePort([], [], null, 'rate_limited'), CONFIG, { query: QUERY, excludeIssueKeys: [], fallbackProjectKey: null });
    expect(limited.jira.state).toBe('rate_limited');
  });

  it('hides retrieved items that show no matching evidence, and counts them', async () => {
    const unrelated = [
      candidate({ source: 'confluence', id: 'p-1', title: 'Dashloop Synchronization Architecture', path: '/wiki/p-1', text: 'Overview of the synchronization service, queues and deployment topology.', typeName: 'page', container: 'QUAL' }),
      candidate({ source: 'confluence', id: 'p-2', title: 'Logistics Suite', path: '/wiki/p-2', text: 'Team home page with links to roadmaps and release calendars.', typeName: 'page', container: 'QUAL' }),
    ];
    const res = await findHistory(new FakePort(demoJira, [...demoPages, ...unrelated]), CONFIG, { query: QUERY, excludeIssueKeys: [], fallbackProjectKey: null });
    const titles = res.confluence.results.map((r) => r.item.title);
    expect(titles).not.toContain('Dashloop Synchronization Architecture');
    expect(titles).not.toContain('Logistics Suite');
    expect(res.confluence.hiddenLowEvidence).toBeGreaterThanOrEqual(2);
    expect(res.confluence.results[0]!.item.title).toMatch(/8D Report/);
    // Every item that is shown has something that connects it to the query.
    for (const r of [...res.jira.results, ...res.confluence.results]) {
      expect(r.sharedConcepts.length > 0 || (r.features.text ?? 0) >= 0.15 || (r.componentEvidence !== null && r.componentEvidence.relation !== 'mismatch')).toBe(true);
    }
  });

  it('reports an empty result honestly when everything retrieved was unrelated', async () => {
    const unrelated = [candidate({ source: 'confluence', id: 'p-1', title: 'Engineering Support', path: '/wiki/p-1', text: 'How to raise a support request with the platform team.', typeName: 'page', container: 'QUAL' })];
    const res = await findHistory(new FakePort([], unrelated), CONFIG, { query: QUERY, excludeIssueKeys: [], fallbackProjectKey: null });
    expect(res.confluence.results).toEqual([]);
    expect(res.confluence.hiddenLowEvidence).toBe(1);
    expect(res.confluence.state).toBe('ok');
  });

  it('never returns an excluded issue', async () => {
    const res = await findHistory(new FakePort(demoJira, []), CONFIG, { query: QUERY, excludeIssueKeys: ['KAN-1'], fallbackProjectKey: null });
    expect(res.jira.results.map((r) => r.item.id)).not.toContain('KAN-1');
  });
});

describe('buildIssueContext', () => {
  const issue: IssueDetail = {
    key: 'KAN-9',
    projectKey: 'KAN',
    summary: 'Customer reports power steering assist cuts out while parking',
    descriptionText: 'Dealer could not reproduce. Assist returned after restart.',
    components: null,
    labels: [],
    typeName: 'Task',
    created: '2026-12-10T09:00:00Z',
    updated: '2026-12-10T09:30:00Z',
  };

  it('links a new issue to the matching candidate signal and to prior history, excluding itself', async () => {
    const service = await seededService();
    const { groups, records } = await service.signalsAndRecords();
    const port = new FakePort([...demoJira, candidate({ id: 'KAN-9', title: issue.summary, text: issue.summary })], demoPages, issue);
    const ctx = await buildIssueContext(port, CONFIG, 'KAN-9', groups, records);

    expect(ctx.state).toBe('ok');
    expect(ctx.relatedSignals[0]).toMatchObject({ component: 'Electric steering assist', recordCount: 9, sharedConcepts: ['STEERING_ASSIST_INTERRUPTION'] });
    expect(ctx.relatedSignals.map((s) => s.concepts.join())).not.toContain('BRAKE_NOISE');
    expect(ctx.history!.jira.results.map((r) => r.item.id)).not.toContain('KAN-9');
    expect(ctx.history!.jira.results[0]!.item.title).toMatch(/intermittent assist loss/i);
    expect(port.jql.every((q) => q.includes('key not in (KAN-9)'))).toBe(true);
  });

  it('asks for a component instead of guessing, and says when the project has no components field', async () => {
    const service = await seededService();
    const { groups, records } = await service.signalsAndRecords();
    const ctx = await buildIssueContext(new FakePort(demoJira, [], issue), CONFIG, 'KAN-9', groups, records);
    expect(ctx.missing).toEqual({ component: true, componentFieldAvailable: false });
    const withField = await buildIssueContext(new FakePort(demoJira, [], { ...issue, components: [] }), CONFIG, 'KAN-9', groups, records);
    expect(withField.missing).toEqual({ component: true, componentFieldAvailable: true });
  });

  it('drops a signal when the issue names a different component', async () => {
    const service = await seededService();
    const { groups, records } = await service.signalsAndRecords();
    const ctx = await buildIssueContext(new FakePort([], [], { ...issue, components: ['Brake booster'] }), CONFIG, 'KAN-9', groups, records);
    expect(ctx.relatedSignals.filter((s) => s.component === 'Electric steering assist')).toEqual([]);
    expect(ctx.missing.component).toBe(false);
  });

  it('reports a permission problem when the issue cannot be read', async () => {
    const ctx = await buildIssueContext(new FakePort([], [], null), CONFIG, 'KAN-9', [], []);
    expect(ctx.state).toBe('denied');
    expect(ctx.history).toBeNull();
    expect(ctx.noRecords).toBe(true);
  });

  it('gives a quick first answer with the related signals only, without searching Jira or Confluence', async () => {
    const service = await seededService();
    const { groups, records } = await service.signalsAndRecords();
    const port = new FakePort(demoJira, demoPages, issue);
    const quick = await buildIssueContext(port, CONFIG, 'KAN-9', groups, records, 'signals_only');
    expect(quick).toMatchObject({ state: 'ok', history: null, historyPending: true });
    expect(quick.relatedSignals[0]).toMatchObject({ component: 'Electric steering assist', recordCount: 9 });
    expect(port.jql).toEqual([]);
    expect(port.cql).toEqual([]);
    // The full answer has the same signals and is not marked as pending.
    const full = await buildIssueContext(port, CONFIG, 'KAN-9', groups, records);
    expect(full.relatedSignals).toEqual(quick.relatedSignals);
    expect(full.historyPending).toBeUndefined();
  });
});

describe('demo history loader', () => {
  function fakeDemoPort() {
    const store = new Map<string, { summary: string; labels: string[]; paragraphs: string[] }>();
    let n = 0;
    const port: DemoIssuePort = {
      async create(input) {
        const key = `KAN-${++n}`;
        store.set(key, { summary: input.summary, labels: input.labels, paragraphs: input.paragraphs });
        return { ok: true, key };
      },
      async exists(key) {
        return store.has(key);
      },
      async remove(key) {
        store.delete(key);
        return { ok: true, status: 204 };
      },
    };
    return { port, store };
  }

  it('creates every synthetic issue with the synthetic title prefix, banner and label', async () => {
    const kv = new MemoryKeyValue();
    const { port, store } = fakeDemoPort();
    const result = await loadDemoHistory(kv, port, 'KAN', 'Task');
    expect(result.created).toHaveLength(DEMO_HISTORY.jiraIssues.length);
    for (const issue of store.values()) {
      expect(issue.summary.startsWith('SYNTHETIC DEMO')).toBe(true);
      expect(issue.labels).toContain('fieldsignal-demo');
      expect(issue.paragraphs[0]).toMatch(/Synthetic demonstration content/);
    }
    expect([...store.values()].some((i) => i.labels.includes('electric-steering-assist'))).toBe(true);
  });

  it('is idempotent and removes only what it created', async () => {
    const kv = new MemoryKeyValue();
    const { port, store } = fakeDemoPort();
    await loadDemoHistory(kv, port, 'KAN', 'Task');
    const again = await loadDemoHistory(kv, port, 'KAN', 'Task');
    expect(again.created).toEqual([]);
    expect(again.alreadyPresent).toHaveLength(DEMO_HISTORY.jiraIssues.length);
    expect(store.size).toBe(DEMO_HISTORY.jiraIssues.length);

    store.set('KAN-99', { summary: 'A real issue', labels: [], paragraphs: [] });
    const removed = await removeDemoHistory(kv, port);
    expect(removed.removed).toHaveLength(DEMO_HISTORY.jiraIssues.length);
    expect([...store.keys()]).toEqual(['KAN-99']);
    expect((await demoHistoryStatus(kv)).issueKeys).toEqual([]);
  });

  it('reports failures and keeps track of what did get created', async () => {
    const kv = new MemoryKeyValue();
    let calls = 0;
    const port: DemoIssuePort = {
      create: async () => (++calls === 2 ? { ok: false, status: 400, message: 'bad issue type' } : { ok: true, key: `KAN-${calls}` }),
      exists: async () => true,
      remove: async () => ({ ok: true, status: 204 }),
    };
    const result = await loadDemoHistory(kv, port, 'KAN', 'Nope');
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]!.message).toMatch(/400/);
    expect((await demoHistoryStatus(kv)).issueKeys).toHaveLength(DEMO_HISTORY.jiraIssues.length - 1);
  });

  it('says so when Jira refuses the delete for lack of permission, and keeps tracking the issues', async () => {
    const kv = new MemoryKeyValue();
    const { port } = fakeDemoPort();
    await loadDemoHistory(kv, port, 'KAN', 'Task');
    const forbidden: DemoIssuePort = { ...port, remove: async () => ({ ok: false, status: 403 }) };
    const result = await removeDemoHistory(kv, forbidden);
    expect(result.removed).toEqual([]);
    expect(result.failed).toHaveLength(DEMO_HISTORY.jiraIssues.length);
    expect(result.permissionDenied).toBe(true);
    // Still tracked, so a later attempt by someone with permission can remove them.
    expect((await demoHistoryStatus(kv)).issueKeys).toHaveLength(DEMO_HISTORY.jiraIssues.length);
  });

  it('does not blame permissions for another kind of failure', async () => {
    const kv = new MemoryKeyValue();
    const { port } = fakeDemoPort();
    await loadDemoHistory(kv, port, 'KAN', 'Task');
    const broken: DemoIssuePort = { ...port, remove: async () => ({ ok: false, status: 500 }) };
    expect((await removeDemoHistory(kv, broken)).permissionDenied).toBe(false);
  });
});
