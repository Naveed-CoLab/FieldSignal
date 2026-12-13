import { describe, expect, it } from 'vitest';
import { whoHasContext } from '../src/app/agentActions';
import { demoPageHtml, demoPagesStatus, demoPageTitle, loadDemoPages, removeDemoPages, type DemoPagePort } from '../src/app/demoPages';
import type { AtlassianPort, PortSearchResult } from '../src/app/historySearch';
import { buildItemsQuery, buildTeamsQuery, findOrgContext, issueAri, ORG_CONTEXT_CAVEAT, pageAri, shortTitle, type GraphPort } from '../src/app/orgContext';
import { FieldSignalService } from '../src/app/service';
import { DEMO_ALIASES } from '../src/demo/demoAliases';
import { DEMO_COMPLAINTS_CSV } from '../src/demo/demoComplaints';
import { DEMO_HISTORY } from '../src/demo/demoHistory';
import { isSyntheticItem, type HistoryCandidate } from '../src/domain/history';
import { MemoryKeyValue } from '../src/storage/keyValue';

const CLOUD = '11111111-2222-3333-4444-555555555555';
const user = (n: number, name: string | null) => ({ id: `ari:cloud:identity::user/712020:${n}`, name });
const edges = (list: unknown[]) => ({ edges: list.map((node) => ({ node })) });

/** A fake Teamwork Graph that answers the two FieldSignal queries and records what was asked. */
function fakeGraph(overrides: Partial<{ state: 'ok' | 'denied' | 'unavailable' | 'error'; teamsFail: boolean }> = {}) {
  const calls: { query: string; variables: Record<string, unknown> }[] = [];
  const port: GraphPort = {
    async query(query, variables) {
      calls.push({ query, variables });
      if (overrides.state && overrides.state !== 'ok') return { state: overrides.state, data: null, errors: [] };
      if (query.includes('fieldsignal_peopleTeams')) {
        if (overrides.teamsFail) return { state: 'error', data: null, errors: ['boom'] };
        return { state: 'ok', data: { t0: edges([{ id: 't1', displayName: 'Chassis Quality', profileUrl: 'https://x/t1' }]), t1: edges([]) }, errors: [] };
      }
      return {
        state: 'ok',
        data: {
          items: [
            { id: issueAri(CLOUD, '10001'), data: { __typename: 'JiraWorkItem', key: 'AUTO-1', reporter: user(1, 'Asha Rao'), assignee: user(2, 'Ben Ortiz') } },
            { id: issueAri(CLOUD, '10002'), data: { __typename: 'JiraWorkItem', key: 'AUTO-2', reporter: user(1, 'Asha Rao'), assignee: null } },
          ],
          // The second commenter is an app (no name) and must not be listed as a person.
          c0: edges([{ author: user(1, 'Asha Rao') }, { author: null }, { author: user(9, null) }]),
          h0: edges([{ key: 'AUTO-40', summary: 'Connector plating change', status: { name: 'Done' }, webUrl: 'https://x/browse/AUTO-40' }, { key: 'AUTO-2', summary: 'already a related item' }]),
          c1: edges([]),
          h1: edges([]),
          o0: edges([user(2, 'Ben Ortiz')]),
          k0: edges([user(1, 'Asha Rao'), user(2, 'Ben Ortiz')]),
        },
        errors: [],
      };
    },
  };
  return { port, calls };
}

const REQUEST = {
  cloudId: CLOUD,
  issues: [
    { key: 'AUTO-1', id: '10001' },
    { key: 'AUTO-2', id: '10002' },
  ],
  pages: [{ id: '777', title: '8D Report' }],
};

describe('Teamwork Graph queries', () => {
  it('names the operation the way Atlassian requires and aliases one field per item', () => {
    const q = buildItemsQuery(2, 1);
    expect(q).toMatch(/^query fieldsignal_relatedWorkContext\(/);
    expect(q).toContain('items: objects(ids: $issueIds)');
    expect(q).toContain('c1: jiraWorkItemComments(id: $i1');
    expect(q).toContain('h0: jiraWorkItemHierarchy(id: $i0');
    expect(q).toContain('o0: confluencePageOwners(id: $p0');
    expect(q).toContain('k0: confluencePageContributors(id: $p0');
    // Curated queries cap page size at 25.
    expect([...q.matchAll(/first: (\d+)/g)].every((m) => Number(m[1]) <= 25)).toBe(true);
    expect(buildItemsQuery(0, 1)).not.toContain('$issueIds');
    expect(buildTeamsQuery(2)).toMatch(/^query fieldsignal_peopleTeams\(\$u0: ID!, \$u1: ID!\)/);
    // No email or other personal field is ever requested.
    expect(q + buildTeamsQuery(1)).not.toMatch(/email/i);
  });

  it('shortens page titles for a sentence and drops the synthetic prefix', () => {
    expect(shortTitle('SYNTHETIC DEMO — NOT REAL CUSTOMER HISTORY: 8D Report — EPS torque sensor signal dropout')).toBe('8D Report — EPS torque sensor signal dropout');
    expect(shortTitle('x'.repeat(80))).toHaveLength(60);
    expect(shortTitle('Plain title')).toBe('Plain title');
  });

  it('builds graph identifiers from the site and the numeric ids', () => {
    expect(issueAri(CLOUD, '10001')).toBe(`ari:cloud:jira:${CLOUD}:issue/10001`);
    expect(pageAri(CLOUD, '777')).toBe(`ari:cloud:confluence:${CLOUD}:page/777`);
  });
});

describe('findOrgContext', () => {
  it('lists people with their recorded connections and teams, most connected first', async () => {
    const { port, calls } = fakeGraph();
    const ctx = await findOrgContext(port, REQUEST);

    expect(ctx.state).toBe('ok');
    expect(ctx.empty).toBe(false);
    expect(ctx.people.map((p) => p.name)).toEqual(['Asha Rao', 'Ben Ortiz']);
    expect(ctx.people[0]).toMatchObject({
      accountId: '712020:1',
      connections: ['Reporter of AUTO-1, AUTO-2', 'Commented on AUTO-1', 'Contributor to "8D Report"'],
      teams: [{ name: 'Chassis Quality', url: 'https://x/t1' }],
    });
    expect(ctx.people[1]!.connections).toEqual(['Assignee of AUTO-1', 'Owner of "8D Report"', 'Contributor to "8D Report"']);
    // Linked work excludes items that are already in the related list.
    expect(ctx.connectedWork).toEqual([{ from: 'AUTO-1', key: 'AUTO-40', summary: 'Connector plating change', status: 'Done', url: 'https://x/browse/AUTO-40' }]);
    expect(ctx.checked).toEqual({ issues: ['AUTO-1', 'AUTO-2'], pages: ['8D Report'] });
    expect(ctx.caveat).toBe(ORG_CONTEXT_CAVEAT);

    expect(calls).toHaveLength(2);
    expect(calls[0]!.variables).toMatchObject({ i0: issueAri(CLOUD, '10001'), p0: pageAri(CLOUD, '777') });
    expect(calls[1]!.variables).toEqual({ u0: 'ari:cloud:identity::user/712020:1', u1: 'ari:cloud:identity::user/712020:2' });
  });

  it('still lists people when the teams query fails', async () => {
    const ctx = await findOrgContext(fakeGraph({ teamsFail: true }).port, REQUEST);
    expect(ctx.state).toBe('ok');
    expect(ctx.people).toHaveLength(2);
    expect(ctx.people.every((p) => p.teams.length === 0)).toBe(true);
  });

  it('reports denied, unavailable and error states instead of an empty answer', async () => {
    expect((await findOrgContext(fakeGraph({ state: 'denied' }).port, REQUEST)).state).toBe('denied');
    expect((await findOrgContext(fakeGraph({ state: 'unavailable' }).port, REQUEST)).state).toBe('unavailable');
    expect((await findOrgContext(fakeGraph({ state: 'error' }).port, REQUEST)).state).toBe('error');
  });

  it('asks nothing when there is nothing valid to ask about', async () => {
    const { port, calls } = fakeGraph();
    expect((await findOrgContext(port, { cloudId: CLOUD, issues: [], pages: [] })).state).toBe('nothing_to_check');
    // Ids are interpolated into graph identifiers, so anything that is not a plain id is dropped.
    expect((await findOrgContext(port, { cloudId: CLOUD, issues: [{ key: 'AUTO-1', id: '1"} evil' }], pages: [{ id: 'abc', title: 'x' }] })).state).toBe('nothing_to_check');
    expect((await findOrgContext(port, { ...REQUEST, cloudId: '' })).state).toBe('unavailable');
    expect(calls).toHaveLength(0);
  });

  it('caps how many items are sent to the graph', async () => {
    const { port, calls } = fakeGraph();
    const many = Array.from({ length: 9 }, (_, n) => ({ key: `AUTO-${n + 1}`, id: String(10001 + n) }));
    const ctx = await findOrgContext(port, { cloudId: CLOUD, issues: many, pages: [] });
    expect(ctx.checked.issues).toHaveLength(4);
    expect(calls[0]!.variables.issueIds).toHaveLength(4);
  });
});

// ---- agent action ---------------------------------------------------------------------------

const demoIssues: HistoryCandidate[] = DEMO_HISTORY.jiraIssues.map((i, n) => ({
  source: 'jira',
  id: `AUTO-${n + 1}`,
  title: `SYNTHETIC DEMO: ${i.summary}`,
  path: `/browse/AUTO-${n + 1}`,
  text: `${i.summary}. ${i.description}`,
  components: null,
  labels: [...i.labels, i.components[0]!.toLowerCase().replace(/[^a-z0-9]+/g, '-')],
  typeName: 'Task',
  status: 'Done',
  date: '2026-12-11T00:00:00Z',
  container: 'AUTO',
  graphId: String(10001 + n),
}));

const searchPort = (issues: HistoryCandidate[]): AtlassianPort => ({
  async searchIssues(): Promise<PortSearchResult> {
    return { state: 'ok', candidates: issues };
  },
  async searchPages(): Promise<PortSearchResult> {
    return { state: 'ok', candidates: [] };
  },
  async getIssue() {
    return { state: 'denied' as const, issue: null };
  },
});

async function seededService() {
  const service = new FieldSignalService(new MemoryKeyValue(), undefined, () => new Date('2026-12-12T10:00:00Z'));
  await service.mergeAliases(DEMO_ALIASES);
  await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
  await service.saveConfig({ projectKey: 'AUTO' });
  const steering = (await service.listSignals()).signals.find((s) => s.component === 'Electric steering assist' && s.recordCount >= 8)!;
  return { service, signalId: steering.id };
}

describe('who-has-context agent action', () => {
  const CTX = { cloudId: CLOUD, contextIssueKey: null, fallbackProjectKey: null };

  it('returns people, connections and teams for a signal, with the caveat', async () => {
    const { service, signalId } = await seededService();
    const { port: graph, calls } = fakeGraph();
    const result = await whoHasContext(service, searchPort(demoIssues), graph, { signalId }, CTX);
    expect(result.checked).toBe(true);
    if (!result.checked || !('peopleConnectedToRelatedWork' in result)) throw new Error('expected people');
    expect(result.relatedWorkChecked[0]).toBe('AUTO-1');
    expect(result.peopleConnectedToRelatedWork![0]).toMatchObject({ name: 'Asha Rao', teams: ['Chassis Quality'] });
    expect(result.caveat).toBe(ORG_CONTEXT_CAVEAT);
    // Only issues with real evidence are sent to the graph, never the whole search result.
    expect((calls[0]!.variables.issueIds as string[]).length).toBeLessThanOrEqual(4);
    // The answer carries names only: no account ids or emails for the agent to repeat.
    expect(JSON.stringify(result)).not.toMatch(/712020|@/);
  });

  it('says so when there is no related work, and never claims nobody has context', async () => {
    const { service, signalId } = await seededService();
    const { port: graph, calls } = fakeGraph();
    const result = await whoHasContext(service, searchPort([]), graph, { signalId }, CTX);
    expect(result).toMatchObject({ checked: true, relatedWorkChecked: [] });
    expect(JSON.stringify(result)).toContain('does not mean nobody has context');
    expect(calls).toHaveLength(0);
  });

  it('explains a missing permission and a missing input', async () => {
    const { service, signalId } = await seededService();
    const denied = await whoHasContext(service, searchPort(demoIssues), fakeGraph({ state: 'denied' }).port, { signalId }, CTX);
    expect(denied).toMatchObject({ checked: false, message: expect.stringMatching(/has not been allowed to read Teamwork Graph/) });
    expect(await whoHasContext(service, searchPort(demoIssues), fakeGraph().port, {}, CTX)).toMatchObject({ checked: false, message: expect.stringMatching(/Give a signal id/) });
    expect(await whoHasContext(service, searchPort(demoIssues), fakeGraph().port, { signalId: 'FS-NOPE' }, CTX)).toMatchObject({ checked: false });
  });
});

// ---- synthetic Confluence pages -------------------------------------------------------------

function fakeConfluence() {
  const pages = new Map<string, { title: string; html: string; spaceId: string }>();
  let n = 500;
  let removeStatus = 204;
  const port: DemoPagePort = {
    async spaceId(key) {
      return key === 'QUAL' ? '42' : null;
    },
    async create(input) {
      if ([...pages.values()].some((p) => p.title === input.title)) return { ok: false, status: 400, message: 'A page with this title already exists' };
      const id = String(++n);
      pages.set(id, input);
      return { ok: true, id };
    },
    async exists(id) {
      return pages.has(id);
    },
    async remove(id) {
      if (removeStatus !== 204) return { ok: false, status: removeStatus };
      pages.delete(id);
      return { ok: true, status: 204 };
    },
  };
  return { port, pages, refuseRemoval: (status: number) => (removeStatus = status) };
}

describe('synthetic Confluence pages', () => {
  it('creates every page with the synthetic title prefix and banner, in the approved space', async () => {
    const kv = new MemoryKeyValue();
    const { port, pages } = fakeConfluence();
    const result = await loadDemoPages(kv, port, 'QUAL');
    expect(result.failed).toEqual([]);
    expect(result.created).toHaveLength(DEMO_HISTORY.confluencePages.length);
    for (const page of pages.values()) {
      expect(page.spaceId).toBe('42');
      expect(page.title.startsWith(DEMO_HISTORY.titlePrefix)).toBe(true);
      expect(page.html.startsWith(`<p><strong>${DEMO_HISTORY.banner}`)).toBe(true);
      // Marked synthetic in search results by title alone, with no label scope needed.
      expect(isSyntheticItem({ title: page.title, labels: [] })).toBe(true);
    }
    expect((await demoPagesStatus(kv)).pages).toHaveLength(DEMO_HISTORY.confluencePages.length);
  });

  it('escapes page text so it cannot inject markup', () => {
    const html = demoPageHtml({ body: 'a < b & "c" <script>x</script>', documentType: '8D' });
    expect(html).not.toContain('<script>');
    expect(html).toContain('a &lt; b &amp; &quot;c&quot;');
    expect(demoPageTitle('X')).toBe(`${DEMO_HISTORY.titlePrefix}: X`);
  });

  it('is idempotent and removes only what it created', async () => {
    const kv = new MemoryKeyValue();
    const { port, pages } = fakeConfluence();
    await loadDemoPages(kv, port, 'QUAL');
    const again = await loadDemoPages(kv, port, 'QUAL');
    expect(again.created).toEqual([]);
    expect(again.alreadyPresent).toHaveLength(DEMO_HISTORY.confluencePages.length);

    pages.set('999', { title: 'A real 8D report', html: '', spaceId: '42' });
    const removed = await removeDemoPages(kv, port);
    expect(removed.removed).toHaveLength(DEMO_HISTORY.confluencePages.length);
    expect([...pages.keys()]).toEqual(['999']);
    expect((await demoPagesStatus(kv)).pages).toEqual([]);
  });

  it('explains an unknown space and a refused deletion', async () => {
    const kv = new MemoryKeyValue();
    const { port, refuseRemoval } = fakeConfluence();
    const missing = await loadDemoPages(kv, port, 'NOPE');
    expect(missing.created).toEqual([]);
    expect(missing.failed[0]!.message).toMatch(/Space NOPE was not found/);

    await loadDemoPages(kv, port, 'QUAL');
    refuseRemoval(403);
    const refused = await removeDemoPages(kv, port);
    expect(refused).toMatchObject({ removed: [], permissionDenied: true });
    expect((await demoPagesStatus(kv)).pages).toHaveLength(DEMO_HISTORY.confluencePages.length);
  });
});
