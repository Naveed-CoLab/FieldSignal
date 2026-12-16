import { describe, expect, it } from 'vitest';
import type { DemoPagePort } from '../src/app/demoPages';
import { buildEightDDraft, createEightD, eightDHtml, existingEightD, prepareEightD, safeSiteUrl, type EightDPorts } from '../src/app/eightD';
import type { AtlassianPort, HistoryResponse, PortSearchResult } from '../src/app/historySearch';
import type { OrgContext } from '../src/app/orgContext';
import { FieldSignalService } from '../src/app/service';
import { closedLabel } from '../src/app/demoHistory';
import { DEMO_ALIASES } from '../src/demo/demoAliases';
import { DEMO_COMPLAINTS_CSV } from '../src/demo/demoComplaints';
import { DEMO_HISTORY } from '../src/demo/demoHistory';
import { closureOf } from '../src/domain/closure';
import type { HistoryCandidate } from '../src/domain/history';
import { MemoryKeyValue } from '../src/storage/keyValue';

const NOW = () => new Date('2026-12-16T10:00:00Z');
const SITE = 'https://example-site.atlassian.net';

async function seeded(spaces: string[] = ['ENGS']) {
  const kv = new MemoryKeyValue();
  const service = new FieldSignalService(kv, undefined, NOW);
  await service.mergeAliases(DEMO_ALIASES);
  await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
  await service.saveConfig({ projectKey: 'AUTO', investigationIssueTypes: ['Task'], confluenceSpaceKeys: spaces });
  const steering = (await service.listSignals()).signals.find((s) => s.component === 'Electric steering assist' && s.recordCount >= 8)!;
  return { kv, service, signalId: steering.id };
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The synthetic demo history as Jira search would return it, with closure dates from the labels. */
const demoJira: HistoryCandidate[] = DEMO_HISTORY.jiraIssues.map((i, n) => {
  const closedOn = 'closedOn' in i ? i.closedOn : null;
  const labels = [...i.labels, ...i.components.map(slug), ...(closedOn ? [closedLabel(closedOn)] : [])];
  const done = i.status === 'Done';
  return {
    source: 'jira' as const,
    id: `AUTO-${n + 1}`,
    title: i.summary,
    path: `/browse/AUTO-${n + 1}`,
    text: `${i.summary}. ${i.description}`,
    components: null,
    labels,
    typeName: 'Task',
    status: i.status,
    date: '2026-12-12T10:00:00Z',
    container: 'AUTO',
    graphId: String(10000 + n),
    closure: closureOf({ labels, resolvedAt: done ? '2026-12-12T10:00:00.000+0000' : null, statusCategory: done ? 'done' : 'indeterminate', statusChangedAt: null }),
  };
});

const demoPages = (extra: HistoryCandidate[] = []): HistoryCandidate[] => [
  ...DEMO_HISTORY.confluencePages.map((p, n) => ({
    source: 'confluence' as const,
    id: String(500 + n),
    title: p.title,
    path: `/wiki/spaces/ENGS/pages/${500 + n}`,
    text: `${p.title}. ${p.body}`,
    components: null,
    labels: [],
    typeName: null,
    status: null,
    date: '2026-12-12T10:00:00Z',
    container: 'ENGS',
    graphId: String(500 + n),
  })),
  ...extra,
];

function fakeAtlassian(pages: HistoryCandidate[] = demoPages(), jiraState: PortSearchResult['state'] = 'ok'): AtlassianPort {
  return {
    async searchIssues() {
      return { state: jiraState, candidates: jiraState === 'ok' ? demoJira : [] };
    },
    async searchPages() {
      return { state: 'ok', candidates: pages };
    },
    async getIssue() {
      return { state: 'unavailable', issue: null };
    },
  };
}

const ORG: OrgContext = {
  state: 'ok',
  people: [
    { accountId: 'a1', name: 'Priya Example', connections: ['Assignee of AUTO-1'], teams: [{ name: 'Chassis Quality', url: null }] },
    { accountId: 'a2', name: 'Sam Example', connections: ['Commented on AUTO-1'], teams: [] },
  ],
  connectedWork: [],
  checked: { issues: ['AUTO-1'], pages: [] },
  empty: false,
  caveat: '',
};

function fakeConfluence() {
  const created: { spaceId: string; title: string; html: string; id: string }[] = [];
  const existing = new Set<string>();
  let failWith: { status: number; message: string } | null = null;
  let n = 9000;
  const port: DemoPagePort = {
    async spaceId(key) {
      return key === 'ENGS' ? '77' : null;
    },
    async create(input) {
      if (failWith) return { ok: false, ...failWith };
      const id = String(++n);
      created.push({ ...input, id });
      existing.add(id);
      return { ok: true, id };
    },
    async exists(id) {
      return existing.has(id);
    },
    async remove(id) {
      existing.delete(id);
      return { ok: true, status: 204 };
    },
  };
  return { port, created, existing, fail: (status: number, message = 'x') => (failWith = { status, message }) };
}

const ports = (pages: DemoPagePort, atlassian: AtlassianPort = fakeAtlassian(), org: OrgContext = ORG): EightDPorts & { asked: number } => {
  const p = {
    asked: 0,
    atlassian,
    pages,
    orgContext: async () => {
      p.asked += 1;
      return org;
    },
  };
  return p;
};

const request = (signalId: string) => ({ signalId, fallbackProjectKey: null, cloudId: 'cloud-1', siteUrl: SITE, today: '2026-12-16' });

describe('8D draft content', () => {
  it('fills D0, D2, D4 and D7 from the data and leaves the judgements to the team', async () => {
    const { service, signalId } = await seeded();
    const prepared = await prepareEightD(service, ports(fakeConfluence().port), request(signalId));
    expect(prepared.ready).toBe(true);
    if (!prepared.ready) return;
    const { draft } = prepared;

    expect(draft.spaceKey).toBe('ENGS');
    expect(draft.title).toMatch(/^SYNTHETIC DEMO DATA: 8D draft: steering assist interruption on Electric steering assist \(FS-/);
    expect(draft.sections.map((s) => s.heading.split(' ')[0])).toEqual(['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'Unknowns', 'Source']);

    const byKey = Object.fromEntries(draft.sections.map((s) => [s.heading.split(' ')[0], s]));
    for (const key of ['D1', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8']) expect(byKey[key]!.status).toBe('to_do');
    expect(byKey.D4!.lines[0]).toBe('Root cause is not known. FieldSignal does not suggest one.');

    // D2: every record of the signal is counted and the evidence keeps the original wording.
    expect(byKey.D2!.lines[0]).toMatch(/^What: \d+ complaint records describe steering assist interruption\.$/);
    expect(byKey.D2!.lines.join(' ')).toContain('not a failure rate');
    expect(byKey.D2!.table!.rows.length).toBe(Math.min(12, draft.summary.records));
    // Records per week, never a rate; and no review priority repeated twice.
    expect(byKey.D0!.table!.rows.find((r: unknown[]) => r[0] === 'Records per week')![1]).toMatch(/^\d+ records in \d+ of \d+ weeks, at most \d+ in one week \(week of \d{4}-\d{2}-\d{2}\)\. Record volume, not a failure rate\.$/);
    expect(String(byKey.D0!.table!.rows.find((r: unknown[]) => r[0] === 'Review priority')![1])).toMatch(/^P\d Review: .* This is a review priority, not a safety severity\.$/);
    // D7 never says the earlier action failed.
    expect(byKey.D7!.lines.join(' ')).not.toMatch(/did not hold|failed to|ineffective/);

    // D4: the earlier closed investigation is listed with its closure day and a link to the site.
    expect(draft.summary.earlierWork[0]).toBe('AUTO-1');
    const first = byKey.D4!.table!.rows[0]!;
    expect(first[0]).toEqual({ text: expect.stringMatching(/^AUTO-1: /), href: `${SITE}/browse/AUTO-1` });
    expect(first[2]).toBe('2026-08-20');

    // D7: reported again after closure, with the dates and the caveat.
    expect(draft.summary.reportedAgain[0]).toMatch(/^AUTO-1 closed 2026-08-20: \d+ of \d+ records after$/);
    expect(byKey.D7!.lines.join(' ')).toContain('It does not show why the reports continued');

    // D1: Teamwork Graph people as candidates, in plain text, with the caveat.
    expect(draft.summary.people).toEqual(['Priya Example', 'Sam Example']);
    expect(byKey.D1!.lines.join(' ')).toContain('Nobody was mentioned or notified.');
    expect(byKey.D1!.table!.rows[0]).toEqual(['Priya Example', 'Assignee of AUTO-1', 'Chassis Quality']);
  });

  it('says plainly when the search did not complete, instead of implying nothing exists', async () => {
    const { service, signalId } = await seeded();
    const prepared = await prepareEightD(service, ports(fakeConfluence().port, fakeAtlassian(demoPages(), 'denied')), request(signalId));
    if (!prepared.ready) throw new Error('not ready');
    const d4 = prepared.draft.sections.find((s) => s.heading.startsWith('D4'))!;
    expect(d4.lines.join(' ')).toContain('The Jira search did not complete (denied). This does not mean nothing exists.');
    expect(prepared.draft.summary.reportedAgain).toEqual([]);
  });

  it('needs an approved Confluence space', async () => {
    const { service, signalId } = await seeded([]);
    const prepared = await prepareEightD(service, ports(fakeConfluence().port), request(signalId));
    expect(prepared).toEqual({ ready: false, problem: expect.stringContaining('approved Confluence space') });
  });

  it('builds no links from an address that is not an Atlassian site', () => {
    expect(safeSiteUrl('https://evil.example.com')).toBe('');
    expect(safeSiteUrl('javascript:alert(1)')).toBe('');
    expect(safeSiteUrl(SITE)).toBe(SITE);
  });
});

describe('8D page body', () => {
  it('escapes every value and marks drafted and to-do sections', async () => {
    const { service, signalId } = await seeded();
    const detail = (await service.getSignal(signalId))!;
    const history = { jira: { state: 'ok', results: [], hiddenLowEvidence: 0, queries: [] }, confluence: { state: 'ok', results: [], hiddenLowEvidence: 0, queries: [] }, searchedProjects: ['AUTO'], searchedSpaces: ['ENGS'], usedFallbackScope: false, reportedAgain: [], reportedAgainSubject: 'records' } as HistoryResponse;
    const tampered = { ...detail, records: detail.records.map((r, i) => (i === 0 ? { ...r, complaintTextOriginal: '<script>alert("x")</script> & more' } : r)) };
    const html = eightDHtml(buildEightDDraft(tampered, 'ENGS', { history, org: null, siteUrl: SITE, today: '2026-12-16' }));
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; more');
    expect(html).toContain('<ac:parameter ac:name="title">Drafted by FieldSignal</ac:parameter>');
    expect(html).toContain('<ac:parameter ac:name="title">To do</ac:parameter>');
    expect(html.startsWith('<ac:structured-macro ac:name="info">')).toBe(true);
    // No user mentions: people are never notified by the page.
    expect(html).not.toContain('ri:user');
  });
});

describe('creating the 8D page', () => {
  it('creates one page as the user, records it, and returns the same page the second time', async () => {
    const { service, signalId } = await seeded();
    const confluence = fakeConfluence();
    const first = await createEightD(service, ports(confluence.port), { ...request(signalId), actorAccountId: 'acc-9', now: NOW() });
    expect(first).toMatchObject({ ok: true, alreadyExisted: false, spaceKey: 'ENGS' });
    expect(confluence.created).toHaveLength(1);
    expect(confluence.created[0]!.spaceId).toBe('77');
    expect(await service.eightDPage(signalId)).toMatchObject({ pageId: confluence.created[0]!.id, createdBy: 'acc-9' });

    const second = await createEightD(service, ports(confluence.port), { ...request(signalId), actorAccountId: 'acc-9', now: NOW() });
    expect(second).toMatchObject({ ok: true, alreadyExisted: true, pageId: confluence.created[0]!.id });
    expect(confluence.created).toHaveLength(1);
  });

  it('leaves its own 8D page out of the earlier knowledge it lists', async () => {
    const { service, signalId } = await seeded();
    const confluence = fakeConfluence();
    const made = await createEightD(service, ports(confluence.port), { ...request(signalId), actorAccountId: 'acc-9', now: NOW() });
    if (!made.ok) throw new Error(made.problem);
    const own: HistoryCandidate = {
      source: 'confluence',
      id: made.pageId,
      title: made.title,
      path: `/wiki/spaces/ENGS/pages/${made.pageId}`,
      text: `${made.title}. steering assist cuts out while parking on Electric steering assist`,
      components: null,
      labels: [],
      typeName: null,
      status: null,
      date: '2026-12-16T10:00:00Z',
      container: 'ENGS',
      graphId: made.pageId,
    };
    const prepared = await prepareEightD(service, ports(confluence.port, fakeAtlassian(demoPages([own]))), request(signalId));
    if (!prepared.ready) throw new Error('not ready');
    const d4 = prepared.draft.sections.find((s) => s.heading.startsWith('D4'))!;
    expect((d4.after ?? []).join(' ')).not.toContain(made.title);

    // Control: without the record, the same search would list the page as knowledge.
    await service.setEightDPage(signalId, null);
    const control = await prepareEightD(service, ports(confluence.port, fakeAtlassian(demoPages([own]))), request(signalId));
    if (!control.ready) throw new Error('not ready');
    expect((control.draft.sections.find((s) => s.heading.startsWith('D4'))!.after ?? []).join(' ')).toContain(made.title);
  });

  it('makes a new page when the recorded one was deleted, after the index has caught up', async () => {
    const { service, signalId } = await seeded();
    const confluence = fakeConfluence();
    const made = await createEightD(service, ports(confluence.port), { ...request(signalId), actorAccountId: 'acc-9', now: NOW() });
    if (!made.ok) throw new Error(made.problem);
    confluence.existing.delete(made.pageId);
    // Within ten minutes the search index may simply be behind: the record is kept.
    expect(await existingEightD(service, confluence.port, signalId, new Date('2026-12-16T10:05:00Z'))).not.toBeNull();
    // Later, a page that is still missing was deleted: the record is forgotten.
    expect(await existingEightD(service, confluence.port, signalId, new Date('2026-12-16T11:00:00Z'))).toBeNull();
    expect(await service.eightDPage(signalId)).toBeNull();
  });

  it('explains a refusal and records nothing', async () => {
    const { service, signalId } = await seeded();
    const confluence = fakeConfluence();
    confluence.fail(403);
    const result = await createEightD(service, ports(confluence.port), { ...request(signalId), actorAccountId: 'acc-9' });
    expect(result).toEqual({ ok: false, problem: expect.stringContaining('you do not have permission to create pages in space ENGS') });
    expect(await service.eightDPage(signalId)).toBeNull();

    confluence.fail(400, 'A page with this title already exists');
    const clash = await createEightD(service, ports(confluence.port), { ...request(signalId), actorAccountId: 'acc-9' });
    expect(clash).toEqual({ ok: false, problem: expect.stringContaining('already exists in space ENGS') });
  });
});
