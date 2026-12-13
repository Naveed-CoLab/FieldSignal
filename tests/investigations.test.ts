import { describe, expect, it } from 'vitest';
import type { AtlassianPort, IssueDetail, PortSearchResult } from '../src/app/historySearch';
import {
  buildInvestigationDraft,
  createInvestigation,
  linkInvestigation,
  matchingProjectComponent,
  SIGNAL_MARKER_LABEL,
  SYNTHETIC_LABEL,
  type InvestigationPort,
} from '../src/app/investigations';
import { getRecurrenceCheck, runRecurrenceCheck, type RecurrenceDeps } from '../src/app/recurrence';
import { FieldSignalService } from '../src/app/service';
import { DEMO_ALIASES } from '../src/demo/demoAliases';
import { DEMO_COMPLAINTS_CSV } from '../src/demo/demoComplaints';
import { isPermissionSafeComment, RECURRENCE_COMMENT } from '../src/domain/atlassianQueries';
import type { HistoryCandidate } from '../src/domain/history';
import { MemoryKeyValue } from '../src/storage/keyValue';

const NOW = () => new Date('2026-12-12T10:00:00Z');

async function seeded() {
  const kv = new MemoryKeyValue();
  const service = new FieldSignalService(kv, undefined, NOW);
  await service.mergeAliases(DEMO_ALIASES);
  await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
  await service.saveConfig({ projectKey: 'AUTO', investigationIssueTypes: ['Task', 'Bug'] });
  const steering = (await service.listSignals()).signals.find((s) => s.component === 'Electric steering assist' && s.recordCount >= 8)!;
  return { kv, service, signalId: steering.id };
}

const issue = (over: Partial<IssueDetail>): IssueDetail => ({
  key: 'AUTO-50',
  projectKey: 'AUTO',
  summary: 'Customer reports power steering assist cuts out while parking',
  descriptionText: '',
  components: [],
  labels: [],
  typeName: 'Task',
  created: '2026-12-12T09:00:00Z',
  updated: '2026-12-12T09:00:00Z',
  ...over,
});

/** A fake Jira: issues by key, with a record of everything that was created. */
function fakeJira(components: string[] | null = null) {
  const issues = new Map<string, IssueDetail>();
  const created: (Parameters<InvestigationPort['create']>[0] & { key: string })[] = [];
  let n = 100;
  let failWith: { status: number; message: string } | null = null;
  const port: InvestigationPort = {
    async create(input) {
      if (failWith) return { ok: false, ...failWith };
      const key = `AUTO-${++n}`;
      created.push({ ...input, key });
      issues.set(key, issue({ key, summary: input.summary, labels: input.labels }));
      return { ok: true, key };
    },
    async getIssue(key) {
      const found = issues.get(key);
      return found ? { state: 'ok' as const, issue: found } : { state: 'unavailable' as const, issue: null };
    },
    async projectComponents() {
      return components;
    },
  };
  return { port, issues, created, fail: (status: number, message = 'x') => (failWith = { status, message }) };
}

describe('investigation draft', () => {
  it('carries the evidence, the caveat and the unknowns, and never a cause', async () => {
    const { service, signalId } = await seeded();
    const detail = (await service.getSignal(signalId))!;
    const draft = buildInvestigationDraft(detail, await service.getConfig(), 'AUTO');
    const body = draft.paragraphs.join('\n');

    expect(draft.projectKey).toBe('AUTO');
    expect(draft.issueTypeName).toBe('Task');
    expect(draft.summary).toContain(signalId);
    expect(draft.summary.startsWith('SYNTHETIC DEMO DATA: ')).toBe(true);
    expect(body).toContain('not a confirmed defect, root cause, supplier fault or safety finding');
    expect(body).toContain('synthetic demonstration data');
    expect(body).toContain('Root cause is not known.');
    expect(body).toContain('Intermittent loss of steering assist during a low speed turn');
    expect(draft.labels).toEqual(expect.arrayContaining([SIGNAL_MARKER_LABEL, SYNTHETIC_LABEL, 'electric-steering-assist', `fieldsignal-${signalId.toLowerCase()}`]));
    // Labels must be valid Jira labels: no spaces.
    expect(draft.labels.every((l) => /^\S+$/.test(l))).toBe(true);
    // The draft states what was observed; it does not conclude anything.
    expect(body).not.toMatch(/caused by|root cause is (?!not)|defective|recall/i);
  });

  it('sets a project component only on an exact or approved-alias match', () => {
    const aliases = { 'Electric steering assist': ['EPS unit'] };
    expect(matchingProjectComponent('Electric steering assist', aliases, ['Brakes', 'electric steering assist'])).toBe('electric steering assist');
    expect(matchingProjectComponent('Electric steering assist', aliases, ['EPS Unit'])).toBe('EPS Unit');
    expect(matchingProjectComponent('Electric steering assist', aliases, ['Steering'])).toBeNull();
    expect(matchingProjectComponent('Electric steering assist', aliases, null)).toBeNull();
  });
});

describe('createInvestigation', () => {
  it('creates one issue, links it and marks the signal as investigating', async () => {
    const { service, signalId } = await seeded();
    const jira = fakeJira(['Electric steering assist']);
    const result = await createInvestigation(service, jira.port, { signalId, actorAccountId: 'acc-9', fallbackProjectKey: null });

    expect(result).toMatchObject({ ok: true, issueKey: 'AUTO-101', alreadyExisted: false, componentSet: 'Electric steering assist' });
    expect(jira.created).toHaveLength(1);
    expect(jira.created[0]!.componentName).toBe('Electric steering assist');
    const detail = (await service.getSignal(signalId))!;
    expect(detail.state).toBe('investigating');
    expect(detail.decision).toMatchObject({ actorAccountId: 'acc-9' });
    expect(detail.investigations).toMatchObject([{ issueKey: 'AUTO-101', how: 'created', actorAccountId: 'acc-9' }]);
    expect((await service.listSignals()).signals.find((s) => s.id === signalId)!.investigationKeys).toEqual(['AUTO-101']);
    expect(await service.signalsForIssue('AUTO-101')).toEqual([{ signalId, how: 'created' }]);
  });

  it('is idempotent: a second click returns the same issue', async () => {
    const { service, signalId } = await seeded();
    const jira = fakeJira();
    await createInvestigation(service, jira.port, { signalId, actorAccountId: 'a', fallbackProjectKey: null });
    const again = await createInvestigation(service, jira.port, { signalId, actorAccountId: 'a', fallbackProjectKey: null });
    expect(again).toMatchObject({ ok: true, issueKey: 'AUTO-101', alreadyExisted: true });
    expect(jira.created).toHaveLength(1);
  });

  it('allows a new issue when the earlier one was deleted', async () => {
    const { service, signalId } = await seeded();
    const jira = fakeJira();
    await createInvestigation(service, jira.port, { signalId, actorAccountId: 'a', fallbackProjectKey: null });
    jira.issues.delete('AUTO-101');
    const again = await createInvestigation(service, jira.port, { signalId, actorAccountId: 'a', fallbackProjectKey: null });
    expect(again).toMatchObject({ ok: true, issueKey: 'AUTO-102', alreadyExisted: false });
    expect((await service.getSignal(signalId))!.investigations.map((l) => l.issueKey)).toEqual(['AUTO-102']);
  });

  it('explains a permission refusal and a rejected issue type, and records nothing', async () => {
    const { service, signalId } = await seeded();
    const jira = fakeJira();
    jira.fail(403);
    const denied = await createInvestigation(service, jira.port, { signalId, actorAccountId: 'a', fallbackProjectKey: null });
    expect(denied).toMatchObject({ ok: false });
    expect(denied.ok === false && denied.problem).toMatch(/permission to create issues in project AUTO/);
    jira.fail(400, 'issuetype: Specify a valid issue type');
    const rejected = await createInvestigation(service, jira.port, { signalId, actorAccountId: 'a', fallbackProjectKey: null });
    expect(rejected.ok === false && rejected.problem).toMatch(/issue type "Task"/);
    const detail = (await service.getSignal(signalId))!;
    expect(detail.investigations).toEqual([]);
    expect(detail.state).toBe('candidate');
  });

  it('needs a project and an existing signal', async () => {
    const { service, signalId } = await seeded();
    await service.saveConfig({ projectKey: '' });
    const jira = fakeJira();
    expect(await createInvestigation(service, jira.port, { signalId, actorAccountId: 'a', fallbackProjectKey: null })).toMatchObject({ ok: false, problem: expect.stringMatching(/Choose a Jira project/) });
    expect(await createInvestigation(service, jira.port, { signalId, actorAccountId: 'a', fallbackProjectKey: 'KAN' })).toMatchObject({ ok: true });
    expect(await createInvestigation(service, jira.port, { signalId: 'FS-NOPE', actorAccountId: 'a', fallbackProjectKey: 'KAN' })).toMatchObject({ ok: false });
  });
});

describe('linkInvestigation', () => {
  it('links a readable issue without writing to Jira', async () => {
    const { service, signalId } = await seeded();
    const jira = fakeJira();
    jira.issues.set('AUTO-7', issue({ key: 'AUTO-7', summary: 'Existing EPS investigation' }));
    const result = await linkInvestigation(service, jira.port, { signalId, issueKey: ' auto-7 ', actorAccountId: 'acc-2' });
    expect(result).toEqual({ ok: true, issueKey: 'AUTO-7', issueSummary: 'Existing EPS investigation' });
    expect(jira.created).toEqual([]);
    expect((await service.getSignal(signalId))!.investigations).toMatchObject([{ issueKey: 'AUTO-7', how: 'linked' }]);
    expect((await service.getSignal(signalId))!.state).toBe('investigating');
    expect(await linkInvestigation(service, jira.port, { signalId, issueKey: 'AUTO-7', actorAccountId: 'acc-2' })).toMatchObject({ ok: false, problem: expect.stringMatching(/already linked/) });
  });

  it('refuses an issue the user cannot read, and a malformed key', async () => {
    const { service, signalId } = await seeded();
    const jira = fakeJira();
    expect(await linkInvestigation(service, jira.port, { signalId, issueKey: 'AUTO-999', actorAccountId: 'a' })).toMatchObject({ ok: false, problem: expect.stringMatching(/does not exist or you do not have permission/) });
    expect(await linkInvestigation(service, jira.port, { signalId, issueKey: 'not a key', actorAccountId: 'a' })).toMatchObject({ ok: false, problem: expect.stringMatching(/Enter a Jira issue key/) });
    expect((await service.getSignal(signalId))!.investigations).toEqual([]);
  });

  it('keeps the link when an import adds records and the signal id changes', async () => {
    const { service, signalId } = await seeded();
    const jira = fakeJira();
    jira.issues.set('AUTO-7', issue({ key: 'AUTO-7' }));
    await linkInvestigation(service, jira.port, { signalId, issueKey: 'AUTO-7', actorAccountId: 'a' });
    const more = 'source_record_id,source_system,observed_date,complaint_text,component_name\nNEW-1,SYNTHETIC_DEMO,2026-11-20,Steering assist cuts out when parking,Electric steering assist\n';
    const imported = await service.importComplaints(more, 'more.csv', 'a');
    expect(imported.summary?.acceptedCount).toBe(1);
    const now = (await service.listSignals()).signals.find((s) => s.component === 'Electric steering assist' && s.recordCount >= 9)!;
    expect(now.id).not.toBe(signalId);
    expect(now.investigationKeys).toEqual(['AUTO-7']);
    expect(await service.signalsForIssue('AUTO-7')).toEqual([{ signalId: now.id, how: 'linked' }]);
  });

  it('removes a link without touching Jira, and clearing data clears links', async () => {
    const { service, signalId } = await seeded();
    const jira = fakeJira();
    jira.issues.set('AUTO-7', issue({ key: 'AUTO-7' }));
    await linkInvestigation(service, jira.port, { signalId, issueKey: 'AUTO-7', actorAccountId: 'a' });
    expect(await service.removeInvestigationLink(signalId, 'AUTO-7')).toBe(true);
    expect(await service.removeInvestigationLink(signalId, 'AUTO-7')).toBe(false);
    expect(jira.issues.has('AUTO-7')).toBe(true);
    await linkInvestigation(service, jira.port, { signalId, issueKey: 'AUTO-7', actorAccountId: 'a' });
    await service.clearData();
    expect(await service.investigationLinks()).toEqual([]);
  });
});

// ---- recurrence check on issue creation -----------------------------------------------------

function recurrenceDeps(service: FieldSignalService, kv: MemoryKeyValue, newIssue: IssueDetail | null, priorIssues: HistoryCandidate[] = []) {
  const comments: { key: string; text: string }[] = [];
  const port: AtlassianPort = {
    async searchIssues(): Promise<PortSearchResult> {
      return { state: 'ok', candidates: priorIssues };
    },
    async searchPages(): Promise<PortSearchResult> {
      return { state: 'ok', candidates: [] };
    },
    async getIssue() {
      return newIssue ? { state: 'ok' as const, issue: newIssue } : { state: 'denied' as const, issue: null };
    },
  };
  const deps: RecurrenceDeps = {
    service,
    kv,
    port,
    comment: async (key, text) => {
      comments.push({ key, text });
      return true;
    },
    now: NOW,
  };
  return { deps, comments };
}

describe('recurrence check on a new issue', () => {
  it('records that something was found, and stays silent unless the admin enabled the comment', async () => {
    const { service, kv } = await seeded();
    const { deps, comments } = recurrenceDeps(service, kv, issue({}));
    const result = await runRecurrenceCheck(deps, 'AUTO-50');
    expect(result).toMatchObject({ found: true, commented: false, skipped: null });
    expect(comments).toEqual([]);
    expect(await getRecurrenceCheck(kv, 'AUTO-50')).toMatchObject({ found: true, commented: false });
  });

  it('posts exactly one permission-safe comment when enabled', async () => {
    const { service, kv } = await seeded();
    await service.saveConfig({ recurrenceCommentEnabled: true });
    const { deps, comments } = recurrenceDeps(service, kv, issue({}));
    await runRecurrenceCheck(deps, 'AUTO-50');
    await runRecurrenceCheck(deps, 'AUTO-50');
    expect(comments).toHaveLength(1);
    expect(comments[0]).toEqual({ key: 'AUTO-50', text: RECURRENCE_COMMENT });
    expect(isPermissionSafeComment(comments[0]!.text)).toBe(true);
    expect((await getRecurrenceCheck(kv, 'AUTO-50'))!.commented).toBe(true);
  });

  it('stores only whether something was found, never what', async () => {
    const { service, kv, signalId } = await seeded();
    const { deps } = recurrenceDeps(service, kv, issue({}));
    await runRecurrenceCheck(deps, 'AUTO-50');
    const stored = JSON.stringify(await getRecurrenceCheck(kv, 'AUTO-50'));
    expect(stored).not.toContain(signalId);
    expect(stored).not.toMatch(/steering|assist|DEMO-/i);
  });

  it('posts nothing when nothing is found', async () => {
    const { service, kv } = await seeded();
    await service.saveConfig({ recurrenceCommentEnabled: true });
    const { deps, comments } = recurrenceDeps(service, kv, issue({ summary: 'Update the supplier portal login page copy' }));
    const result = await runRecurrenceCheck(deps, 'AUTO-51');
    expect(result).toMatchObject({ found: false, commented: false, skipped: null });
    expect(comments).toEqual([]);
  });

  it('skips issues outside the configured scope and issues FieldSignal created', async () => {
    const { service, kv } = await seeded();
    await service.saveConfig({ recurrenceCommentEnabled: true });
    const run = async (over: Partial<IssueDetail>) => {
      const { deps, comments } = recurrenceDeps(service, kv, issue(over));
      const result = await runRecurrenceCheck(deps, over.key ?? 'AUTO-50');
      expect(comments).toEqual([]);
      return result.skipped;
    };
    expect(await run({ key: 'OTHER-1', projectKey: 'OTHER' })).toBe('other_project');
    expect(await run({ typeName: 'Epic' })).toBe('other_issue_type');
    expect(await run({ labels: [SIGNAL_MARKER_LABEL] })).toBe('created_by_fieldsignal');
    expect(await run({ labels: [SYNTHETIC_LABEL] })).toBe('created_by_fieldsignal');
    expect(await getRecurrenceCheck(kv, 'AUTO-50')).toBeNull();

    const unreadable = recurrenceDeps(service, kv, null);
    expect((await runRecurrenceCheck(unreadable.deps, 'AUTO-50')).skipped).toBe('issue_unreadable');
    await service.saveConfig({ projectKey: '' });
    expect((await runRecurrenceCheck(recurrenceDeps(service, kv, issue({})).deps, 'AUTO-50')).skipped).toBe('not_configured');
  });
});
