import { closureSourceText, REPORTED_AGAIN_CAVEAT } from '../domain/closure';
import { conceptName } from '../domain/concepts';
import { isSyntheticItem, type HistoryResult } from '../domain/history';
import type { AliasMap } from '../domain/normalize';
import { buildIssueContext, findHistory, queryForSignal, type AtlassianPort, type HistoryResponse, type SourceOutcome } from './historySearch';
import { INVESTIGATION_CHECKLIST, INVESTIGATION_UNKNOWNS, investigationSummary, symptomText } from './investigations';
import { findOrgContext, MAX_ISSUES, MAX_PAGES, type GraphPort } from './orgContext';
import type { FieldSignalService, ReviewState } from './service';

/**
 * Logic behind the Rovo agent's actions (docs/07_ROVO_AGENT.md). No Forge imports.
 * Every action returns a small, bounded JSON object: the agent reads it and must not add facts.
 * Read actions never write. `prepareInvestigation` returns a draft only.
 */

const CAVEAT_SIGNAL = 'A candidate signal is a suggestion for human review. It is not a confirmed defect, root cause, supplier fault or safety finding.';
const CAVEAT_HISTORY = 'These are retrieval matches, not confirmation of the same failure mode. The ranking score orders results and is not a probability. Only items the asking user may open are included.';
const SYNTHETIC_NOTE = 'All records currently loaded are synthetic demonstration data, not real complaints.';

const MAX_LIST = 20;
const MAX_RECORDS = 12;
const MAX_HISTORY = 6;
const day = (iso: string) => iso.slice(0, 10);
const shortId = (id: string) => id.split('\u0000').pop() ?? id;
const clamp = (value: unknown, fallback: number, max: number) => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), max) : fallback;
};

export interface ListSignalsInput {
  status?: string;
  component?: string;
  limit?: number;
}

export async function listQualitySignals(service: FieldSignalService, input: ListSignalsInput) {
  const { signals, recordCount, syntheticOnly } = await service.listSignals();
  const status = (input.status ?? '').trim().toLowerCase();
  const component = (input.component ?? '').trim().toLowerCase();
  const filtered = signals.filter(
    (s) => (status === '' || s.state === (status as ReviewState)) && (component === '' || s.component.toLowerCase().includes(component)),
  );
  const limit = clamp(input.limit, 10, MAX_LIST);
  return {
    totalRecordsImported: recordCount,
    matchingSignals: filtered.length,
    signals: filtered.slice(0, limit).map((s) => ({
      signalId: s.id,
      component: s.component,
      sharedSymptom: s.concepts.length > 0 ? s.concepts.map(conceptName).join(', ') : 'similar wording only (no dictionary concept)',
      recordCount: s.recordCount,
      firstObserved: day(s.firstObservedAt),
      lastObserved: day(s.lastObservedAt),
      triagePriority: s.triagePriority,
      triageRule: s.triageRule,
      reviewState: s.state,
      linkedJiraInvestigations: s.investigationKeys,
    })),
    notes: [
      ...(recordCount === 0 ? ['No complaint records have been imported yet.'] : []),
      ...(syntheticOnly ? [SYNTHETIC_NOTE] : []),
      'Triage priority is review priority only, not safety severity. Counts are record volume, not a failure rate.',
      CAVEAT_SIGNAL,
    ],
  };
}

export async function explainQualitySignal(service: FieldSignalService, input: { signalId?: string }) {
  const id = (input.signalId ?? '').trim();
  const detail = id === '' ? null : await service.getSignal(id);
  if (!detail) return { found: false as const, message: `No signal with id "${id}" exists. Use the list action to see current signal ids.` };
  const g = detail.group;
  return {
    found: true as const,
    signalId: g.id,
    component: g.component,
    sharedSymptom: g.concepts.length > 0 ? g.concepts.map(conceptName).join(', ') : 'none from the dictionary; grouped on similar wording only',
    whyGrouped: g.explanation,
    triagePriority: g.triage.priority,
    triageRule: g.triage.rule,
    observedFrom: day(g.firstObservedAt),
    observedTo: day(g.lastObservedAt),
    recordCount: detail.records.length,
    pairScoreRange: `${g.weakestPair} to ${g.strongestPair}`,
    threshold: `${g.versions.threshold} (${g.versions.thresholdSource === 'calibrated' ? 'calibrated' : 'uncalibrated starting value'})`,
    lowCohesionWarning: g.lowCohesion,
    reviewState: detail.state,
    lastDecision: detail.decision ? { state: detail.decision.state, reason: detail.decision.reason, on: day(detail.decision.decidedAt) } : null,
    linkedJiraInvestigations: detail.investigations.map((l) => ({ issueKey: l.issueKey, how: l.how === 'created' ? 'created from this signal by a person' : 'linked by a person', on: day(l.at) })),
    records: detail.records.slice(0, MAX_RECORDS).map((r) => ({
      recordId: shortId(r.id),
      observed: day(r.observedAt),
      originalText: r.complaintTextOriginal,
      phraseMappedByDictionary: r.concepts.map((c) => c.matchedPhrase).join(', ') || null,
      product: [r.productFamily, r.modelCode].filter(Boolean).join(' / ') || null,
    })),
    recordsOmitted: Math.max(0, detail.records.length - MAX_RECORDS),
    weeklyRecordVolume: detail.trend,
    unknowns: [
      'Root cause is not known.',
      'No population or denominator data is loaded, so no failure rate can be stated.',
      ...(detail.records.some((r) => r.productFamily === null && r.modelCode === null) ? ['Some records have no product information.'] : []),
    ],
    versions: { engine: g.versions.engine, dictionary: g.versions.dictionary },
    caveat: CAVEAT_SIGNAL,
  };
}

function summariseResult(r: HistoryResult) {
  return {
    reference: r.item.source === 'jira' ? r.item.id : r.item.title,
    title: r.item.title,
    path: r.item.path,
    type: r.item.source === 'jira' ? r.item.typeName : (r.documentType ?? 'page'),
    status: r.item.status,
    closedOn: r.item.closure?.closedOn ?? null,
    updated: r.item.date ? day(r.item.date) : null,
    rankingScore: r.score,
    coverage: r.coverage,
    whyItMayBeRelevant: r.reasons,
    syntheticDemoContent: isSyntheticItem(r.item),
  };
}

const STATE_TEXT: Record<SourceOutcome['state'], string> = {
  ok: 'Search completed.',
  partial: 'Only part of the search completed; results may be incomplete.',
  denied: 'The asking user does not have permission to search here. History may exist that they cannot see.',
  rate_limited: 'The search was rate limited. Try again shortly.',
  error: 'The search failed. This does not mean nothing exists.',
  not_configured: 'The search DID NOT RUN because no search scope is configured in FieldSignal Settings. Do not say that nothing was found; say the search has not been set up and ask the user to choose the Jira project (and optional Confluence spaces) in FieldSignal Settings.',
  unavailable: 'Search is not available to FieldSignal on this site.',
};

function summariseOutcome(outcome: SourceOutcome, scope: string) {
  return {
    searchRan: outcome.state !== 'not_configured',
    searchState: STATE_TEXT[outcome.state],
    scope,
    results: outcome.results.slice(0, MAX_HISTORY).map(summariseResult),
    hiddenItemsWithNoMatchingEvidence: outcome.hiddenLowEvidence,
    noResultMeaning: outcome.results.length === 0 && outcome.state === 'ok' ? `No accessible match found in ${scope}. This does not mean no prior work exists.` : null,
  };
}

function summariseHistory(history: HistoryResponse) {
  return {
    priorJiraInvestigations: summariseOutcome(history.jira, history.searchedProjects.length > 0 ? `Jira project ${history.searchedProjects.join(', ')}` : 'Jira (no project configured)'),
    confluenceKnowledge: summariseOutcome(history.confluence, history.searchedSpaces.length > 0 ? `Confluence space ${history.searchedSpaces.join(', ')}` : 'Confluence (no approved spaces configured)'),
    caveat: CAVEAT_HISTORY,
    // An observed fact from recorded dates. The agent may state it, with the caveat, and nothing more.
    reportedAgainAfterClosure: history.reportedAgain.map((r) => ({
      earlierWorkItem: r.id,
      title: r.title,
      closedOn: r.closedOn,
      closureDateSource: closureSourceText(r.closedSource, r.closedOn),
      sharedSymptom: r.sharedConcepts.map(conceptName).join(', '),
      ...(history.reportedAgainSubject === 'records'
        ? { complaintRecordsDatedAfterClosure: r.after, complaintRecordsInSignal: r.total, firstAfterClosure: r.firstAfter, latestAfterClosure: r.lastAfter }
        : { thisIssueWasCreatedAfterClosure: true, issueCreatedOn: r.firstAfter }),
    })),
    reportedAgainCaveat: history.reportedAgain.length > 0 ? REPORTED_AGAIN_CAVEAT : null,
  };
}

export async function findRelatedInvestigations(service: FieldSignalService, port: AtlassianPort, input: { signalId?: string }, fallbackProjectKey: string | null) {
  const id = (input.signalId ?? '').trim();
  const [detail, config] = await Promise.all([id === '' ? null : service.getSignal(id), service.getConfig()]);
  if (!detail) return { found: false as const, message: `No signal with id "${id}" exists. Use the list action to see current signal ids.` };
  const history = await findHistory(port, config, {
    query: queryForSignal(detail.group, detail.records, config.aliases as AliasMap, config),
    excludeIssueKeys: detail.investigations.map((l) => l.issueKey),
    fallbackProjectKey,
    datedItems: { dates: detail.records.map((r) => r.observedAt), subject: 'records' },
  });
  return {
    found: true as const,
    signalId: id,
    component: detail.group.component,
    alreadyLinkedInvestigations: detail.investigations.map((l) => l.issueKey),
    ...summariseHistory(history),
  };
}

const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

export async function checkIssueRecurrence(service: FieldSignalService, port: AtlassianPort, input: { issueKey?: string }, contextIssueKey: string | null) {
  const key = ((input.issueKey ?? '').trim() || contextIssueKey || '').toUpperCase();
  if (!ISSUE_KEY.test(key)) {
    return { checked: false as const, message: 'No Jira issue key was given. Ask the user which issue to check, for example AUTO-12.' };
  }
  const [config, data] = await Promise.all([service.getConfig(), service.signalsAndRecords()]);
  const ctx = await buildIssueContext(port, config, key, data.groups, data.records);
  if (ctx.state !== 'ok' || !ctx.history) {
    return { checked: false as const, issueKey: key, message: ctx.state === 'denied' ? 'The asking user cannot read this issue, or has not allowed FieldSignal to act for them.' : 'The issue could not be read just now. This does not mean there is no related history.' };
  }
  return {
    checked: true as const,
    issueKey: key,
    relatedCandidateSignals: ctx.relatedSignals.slice(0, 5).map((s) => ({
      signalId: s.id,
      component: s.component,
      sharedSymptom: s.concepts.map(conceptName).join(', '),
      recordCount: s.recordCount,
      observedFrom: day(s.firstObservedAt),
      observedTo: day(s.lastObservedAt),
      triagePriority: s.triagePriority,
      reason: s.reason,
    })),
    noSignalMeaning: ctx.relatedSignals.length === 0 ? (ctx.noRecords ? 'No complaint records are imported, so there is nothing to compare with.' : "No candidate signal matches this issue's text.") : null,
    missingInformation: ctx.missing.component
      ? [ctx.missing.componentFieldAvailable ? 'No component is set on this issue. Ask the user to set one; do not guess it from the text.' : 'This project has no components field, so matching used the issue text only.']
      : [],
    ...summariseHistory(ctx.history),
    signalCaveat: CAVEAT_SIGNAL,
  };
}

export async function listIncompleteRecords(service: FieldSignalService, input: { limit?: number }) {
  const all = await service.listIncompleteRecords(200);
  const limit = clamp(input.limit, 10, 25);
  return {
    recordsMissingComponent: all.length,
    records: all.slice(0, limit).map((r) => ({ recordId: r.sourceRecordId, observed: day(r.observedAt), originalText: r.text })),
    guidance: 'These records are left out of grouping because the component is missing. A person must assign the component in FieldSignal; never infer it from the complaint text.',
  };
}

/**
 * Draft of a Jira investigation for one signal. This NEVER creates or changes anything in Jira.
 * It is text for a person to review.
 */
export async function prepareInvestigation(service: FieldSignalService, port: AtlassianPort, input: { signalId?: string }, fallbackProjectKey: string | null) {
  const id = (input.signalId ?? '').trim();
  const [detail, config] = await Promise.all([id === '' ? null : service.getSignal(id), service.getConfig()]);
  if (!detail) return { prepared: false as const, message: `No signal with id "${id}" exists. Use the list action to see current signal ids.` };
  const g = detail.group;
  const symptom = symptomText(detail);
  const history = await findHistory(port, config, {
    query: queryForSignal(g, detail.records, config.aliases as AliasMap, config),
    excludeIssueKeys: detail.investigations.map((l) => l.issueKey),
    fallbackProjectKey,
  });
  const related = summariseHistory(history);
  const project = config.projectKey || fallbackProjectKey;

  return {
    prepared: true as const,
    nothingWasCreated: 'This is a draft only. No Jira issue was created or changed. A person creates it with the "Create Jira investigation" button on the signal in FieldSignal, after reviewing it.',
    alreadyLinkedInvestigations: detail.investigations.map((l) => l.issueKey),
    draft: {
      proposedProject: project ?? 'not configured - ask the user which project to use',
      proposedIssueType: config.investigationIssueTypes[0] ?? 'Task',
      summary: investigationSummary(detail),
      descriptionSections: {
        observedPattern: `${detail.records.length} complaint records on component "${g.component}" between ${day(g.firstObservedAt)} and ${day(g.lastObservedAt)} describe ${symptom}.`,
        whyGrouped: g.explanation,
        triage: g.triage.rule,
        evidenceRecords: detail.records.slice(0, MAX_RECORDS).map((r) => `${shortId(r.id)} (${day(r.observedAt)}): ${r.complaintTextOriginal}`),
        relatedPriorWork: [
          ...related.priorJiraInvestigations.results.slice(0, 3).map((r) => `${r.reference}: ${r.title} - ${r.whyItMayBeRelevant.join(' ')}`),
          ...related.confluenceKnowledge.results.slice(0, 3).map((r) => `${r.title} - ${r.whyItMayBeRelevant.join(' ')}`),
        ],
        unknowns: INVESTIGATION_UNKNOWNS,
      },
      suggestedInvestigationChecklist: INVESTIGATION_CHECKLIST,
    },
    historySearch: { jira: related.priorJiraInvestigations.searchState, confluence: related.confluenceKnowledge.searchState },
    caveats: [CAVEAT_SIGNAL, CAVEAT_HISTORY, 'Formal CAPA records and regulated closure stay in the customer QMS.'],
  };
}

/**
 * Organisational context from Teamwork Graph for a signal or a Jira issue: the people connected to
 * the related prior work, their teams, and other work linked to it. Read-only, as the asking user.
 */
export async function whoHasContext(
  service: FieldSignalService,
  port: AtlassianPort,
  graph: GraphPort,
  input: { signalId?: string; issueKey?: string },
  ctx: { cloudId: string; contextIssueKey: string | null; fallbackProjectKey: string | null },
) {
  const signalId = (input.signalId ?? '').trim();
  const issueKey = ((input.issueKey ?? '').trim() || (signalId === '' ? (ctx.contextIssueKey ?? '') : '')).toUpperCase();
  const config = await service.getConfig();

  let history: HistoryResponse | null = null;
  let about = '';
  if (signalId !== '') {
    const detail = await service.getSignal(signalId);
    if (!detail) return { checked: false as const, message: `No signal with id "${signalId}" exists. Use the list action to see current signal ids.` };
    about = `signal ${signalId}`;
    history = await findHistory(port, config, {
      query: queryForSignal(detail.group, detail.records, config.aliases as AliasMap, config),
      excludeIssueKeys: [],
      fallbackProjectKey: ctx.fallbackProjectKey,
    });
  } else if (ISSUE_KEY.test(issueKey)) {
    const data = await service.signalsAndRecords();
    const issueContext = await buildIssueContext(port, config, issueKey, data.groups, data.records);
    if (issueContext.state !== 'ok' || !issueContext.history) return { checked: false as const, message: 'The issue could not be read with the asking user\'s permissions.' };
    about = `issue ${issueKey}`;
    history = issueContext.history;
  } else {
    return { checked: false as const, message: 'Give a signal id (from the list action) or a Jira issue key, for example AUTO-12.' };
  }

  const issues = history.jira.results.filter((r) => r.item.graphId).slice(0, MAX_ISSUES).map((r) => ({ key: r.item.id, id: r.item.graphId as string }));
  const pages = history.confluence.results.filter((r) => r.item.graphId).slice(0, MAX_PAGES).map((r) => ({ id: r.item.graphId as string, title: r.item.title }));
  if (issues.length === 0 && pages.length === 0) {
    return { checked: true as const, about, source: 'Atlassian Teamwork Graph', relatedWorkChecked: [], message: 'No accessible related prior work was found, so there is nobody to list. This does not mean nobody has context.' };
  }
  const org = await findOrgContext(graph, { cloudId: ctx.cloudId, issues, pages });
  if (org.state !== 'ok') {
    return {
      checked: false as const,
      about,
      message:
        org.state === 'denied'
          ? 'FieldSignal has not been allowed to read Teamwork Graph for this user. An admin can grant the Teamwork Graph permissions under Connected apps.'
          : 'Teamwork Graph did not answer. This does not mean nobody has context; try again.',
    };
  }
  return {
    checked: true as const,
    about,
    source: 'Atlassian Teamwork Graph, with the asking user\'s permissions',
    relatedWorkChecked: [...org.checked.issues, ...org.checked.pages],
    peopleConnectedToRelatedWork: org.people.map((p) => ({ name: p.name, connections: p.connections, teams: p.teams.map((t) => t.name) })),
    otherLinkedWork: org.connectedWork.map((w) => ({ issueKey: w.key, summary: w.summary, status: w.status, linkedTo: w.from })),
    emptyMeaning: org.empty ? 'Teamwork Graph returned no people or linked work the user can see for these items. An admin may not have granted the Teamwork Graph permissions; an empty answer is not proof that nobody has context.' : null,
    caveat: org.caveat,
  };
}
