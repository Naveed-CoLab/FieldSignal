import { describe, expect, it } from 'vitest';
import {
  checkIssueRecurrence,
  explainQualitySignal,
  findRelatedInvestigations,
  listIncompleteRecords,
  listQualitySignals,
  prepareInvestigation,
} from '../src/app/agentActions';
import type { AtlassianPort, IssueDetail, PortSearchResult } from '../src/app/historySearch';
import { FieldSignalService } from '../src/app/service';
import { DEMO_ALIASES } from '../src/demo/demoAliases';
import { DEMO_COMPLAINTS_CSV } from '../src/demo/demoComplaints';
import { DEMO_HISTORY } from '../src/demo/demoHistory';
import type { HistoryCandidate } from '../src/domain/history';
import { MemoryKeyValue } from '../src/storage/keyValue';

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
}));

class Port implements AtlassianPort {
  writes = 0;
  constructor(private issue: IssueDetail | null = null, private state: PortSearchResult['state'] = 'ok') {}
  async searchIssues(): Promise<PortSearchResult> {
    return { state: this.state, candidates: this.state === 'ok' ? demoIssues : [] };
  }
  async searchPages(): Promise<PortSearchResult> {
    return { state: 'ok', candidates: [] };
  }
  async getIssue() {
    return { state: (this.issue ? 'ok' : 'denied') as PortSearchResult['state'], issue: this.issue };
  }
}

async function seeded() {
  const service = new FieldSignalService(new MemoryKeyValue(), undefined, () => new Date('2026-12-12T10:00:00Z'));
  await service.mergeAliases(DEMO_ALIASES);
  await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
  await service.saveConfig({ projectKey: 'AUTO' });
  const mainId = (await service.listSignals()).signals[0]!.id;
  return { service, mainId };
}

/** Everything an action returns goes to a language model, so it must stay small. */
const size = (value: unknown) => JSON.stringify(value).length;

describe('list quality signals', () => {
  it('lists signals with plain-language symptoms, the synthetic note and the caveats', async () => {
    const { service } = await seeded();
    const out = await listQualitySignals(service, {});
    expect(out.matchingSignals).toBe(5);
    expect(out.signals[0]).toMatchObject({ component: 'Electric steering assist', sharedSymptom: 'steering assist interruption', recordCount: 9, triagePriority: 'P2', reviewState: 'candidate' });
    expect(out.notes.join(' ')).toMatch(/synthetic demonstration data/);
    expect(out.notes.join(' ')).toMatch(/not a failure rate/);
    expect(size(out)).toBeLessThan(6000);
  });

  it('filters by component and review state and bounds the limit', async () => {
    const { service } = await seeded();
    expect((await listQualitySignals(service, { component: 'brake' })).signals.map((s) => s.component)).toEqual(['Front brake caliper', 'Brake booster']);
    expect((await listQualitySignals(service, { status: 'dismissed' })).matchingSignals).toBe(0);
    expect((await listQualitySignals(service, { limit: 2 })).signals).toHaveLength(2);
    expect((await listQualitySignals(service, { limit: 9999 })).signals.length).toBeLessThanOrEqual(20);
  });

  it('says so when nothing is imported', async () => {
    const empty = new FieldSignalService(new MemoryKeyValue());
    expect((await listQualitySignals(empty, {})).notes[0]).toMatch(/No complaint records/);
  });
});

describe('explain quality signal', () => {
  it('returns the original records, the grouping reason, the triage rule and explicit unknowns', async () => {
    const { service, mainId } = await seeded();
    const out = await explainQualitySignal(service, { signalId: mainId });
    if (!out.found) throw new Error('expected a signal');
    expect(out.recordCount).toBe(9);
    expect(out.records[0]).toMatchObject({ recordId: 'DEMO-001', originalText: 'Intermittent loss of steering assist during a low speed turn', phraseMappedByDictionary: 'intermittent loss of' });
    expect(out.whyGrouped).toMatch(/not proof/);
    expect(out.triageRule).toMatch(/P2 Review/);
    expect(out.threshold).toMatch(/uncalibrated/);
    expect(out.unknowns.join(' ')).toMatch(/Root cause is not known/);
    expect(out.unknowns.join(' ')).toMatch(/no failure rate/);
    expect(size(out)).toBeLessThan(8000);
  });

  it('does not invent a signal for an unknown id', async () => {
    const { service } = await seeded();
    expect(await explainQualitySignal(service, { signalId: 'FS-NOPE' })).toMatchObject({ found: false });
    expect(await explainQualitySignal(service, {})).toMatchObject({ found: false });
  });
});

describe('find related investigations', () => {
  it('returns ranked prior work with reasons and marks synthetic content', async () => {
    const { service, mainId } = await seeded();
    const out = await findRelatedInvestigations(service, new Port(), { signalId: mainId }, null);
    if (!out.found) throw new Error('expected a signal');
    const top = out.priorJiraInvestigations.results[0]!;
    expect(top.reference).toBe('AUTO-1');
    expect(top.whyItMayBeRelevant.join(' ')).toMatch(/Same symptom concept/);
    expect(top.syntheticDemoContent).toBe(true);
    expect(out.confluenceKnowledge.searchState).toMatch(/DID NOT RUN/);
    expect(out.confluenceKnowledge.searchRan).toBe(false);
    expect(out.priorJiraInvestigations.searchRan).toBe(true);
    expect(out.caveat).toMatch(/not confirmation of the same failure mode/);
    expect(size(out)).toBeLessThan(8000);
  });

  it('reports a denied search without implying that nothing exists', async () => {
    const { service, mainId } = await seeded();
    const out = await findRelatedInvestigations(service, new Port(null, 'denied'), { signalId: mainId }, null);
    if (!out.found) throw new Error('expected a signal');
    expect(out.priorJiraInvestigations.searchState).toMatch(/does not have permission/);
    expect(out.priorJiraInvestigations.noResultMeaning).toBeNull();
  });
});

describe('check issue recurrence', () => {
  const issue: IssueDetail = {
    key: 'AUTO-9',
    projectKey: 'AUTO',
    summary: 'Customer reports power steering assist cuts out while parking',
    descriptionText: 'Assist returned after restart.',
    components: [],
    labels: [],
    typeName: 'Task',
    created: '2026-12-10T09:00:00Z',
    updated: '2026-12-10T09:30:00Z',
  };

  it('uses the issue the user is viewing when no key is given', async () => {
    const { service } = await seeded();
    const out = await checkIssueRecurrence(service, new Port(issue), {}, 'AUTO-9');
    if (!out.checked) throw new Error('expected a check');
    expect(out.issueKey).toBe('AUTO-9');
    expect(out.relatedCandidateSignals![0]).toMatchObject({ component: 'Electric steering assist', recordCount: 9 });
    expect(out.missingInformation![0]).toMatch(/do not guess/);
    expect(out.priorJiraInvestigations!.results[0]!.reference).toBe('AUTO-1');
  });

  it('asks for a key instead of guessing one', async () => {
    const { service } = await seeded();
    expect(await checkIssueRecurrence(service, new Port(issue), {}, null)).toMatchObject({ checked: false });
    expect(await checkIssueRecurrence(service, new Port(issue), { issueKey: 'drop table' }, null)).toMatchObject({ checked: false });
  });

  it('explains a permission problem', async () => {
    const { service } = await seeded();
    const out = await checkIssueRecurrence(service, new Port(null), { issueKey: 'AUTO-9' }, null);
    expect(out).toMatchObject({ checked: false, issueKey: 'AUTO-9' });
    expect(out.message).toMatch(/cannot read this issue/);
  });
});

describe('list incomplete records', () => {
  it('lists records missing a component and tells the agent not to infer it', async () => {
    const { service } = await seeded();
    const out = await listIncompleteRecords(service, {});
    expect(out.recordsMissingComponent).toBe(3);
    expect(out.records.map((r) => r.recordId)).toEqual(['DEMO-027', 'DEMO-028', 'DEMO-029']);
    expect(out.guidance).toMatch(/never infer/);
  });
});

describe('prepare investigation', () => {
  it('returns a draft only, with evidence, related work, unknowns and a checklist', async () => {
    const { service, mainId } = await seeded();
    const port = new Port();
    const out = await prepareInvestigation(service, port, { signalId: mainId }, null);
    if (!out.prepared) throw new Error('expected a draft');
    expect(out.nothingWasCreated).toMatch(/No Jira issue was created/);
    expect(out.draft.proposedProject).toBe('AUTO');
    expect(out.draft.summary).toMatch(/steering assist interruption on Electric steering assist \(9 complaint records/);
    expect(out.draft.descriptionSections.evidenceRecords).toHaveLength(9);
    expect(out.draft.descriptionSections.relatedPriorWork[0]).toMatch(/^AUTO-1/);
    expect(out.draft.descriptionSections.unknowns.join(' ')).toMatch(/Root cause is not known/);
    expect(out.draft.suggestedInvestigationChecklist.length).toBeGreaterThan(3);
    expect(out.caveats.join(' ')).toMatch(/QMS/);
    expect(size(out)).toBeLessThan(9000);
  });

  it('never states a root cause, a rate or a prediction', async () => {
    const { service, mainId } = await seeded();
    const text = JSON.stringify(await prepareInvestigation(service, new Port(), { signalId: mainId }, null)).toLowerCase();
    expect(text).not.toMatch(/root cause is (?!not known)/);
    expect(text).not.toMatch(/caused by|will fail|predict/);
  });

  it('asks which project to use when none is configured', async () => {
    const service = new FieldSignalService(new MemoryKeyValue());
    await service.mergeAliases(DEMO_ALIASES);
    await service.importComplaints(DEMO_COMPLAINTS_CSV, 'demo.csv', 'acc-1');
    const id = (await service.listSignals()).signals[0]!.id;
    const out = await prepareInvestigation(service, new Port(), { signalId: id }, null);
    if (!out.prepared) throw new Error('expected a draft');
    expect(out.draft.proposedProject).toMatch(/not configured/);
  });
});
