import { conceptName } from '../domain/concepts';
import { normalizeText } from '../domain/normalize';
import type { IssueDetail, PortSearchResult } from './historySearch';
import type { AppConfig, FieldSignalService, SignalDetail } from './service';

/**
 * Turning a candidate signal into a Jira investigation (docs/06A section 1, action 6).
 * No Forge imports. Both operations here are explicit: they run only when a person clicks
 * the button and confirms. Nothing in this file is called by a trigger or by the Rovo agent.
 *
 *  - createInvestigation: creates ONE Jira issue as that person, pre-filled with the evidence.
 *  - linkInvestigation:   records that an existing issue covers the signal. Writes nothing to Jira.
 */

/** Label on every issue FieldSignal creates from a signal. The recurrence check skips these. */
export const SIGNAL_MARKER_LABEL = 'fieldsignal-signal';
/** Label that marks synthetic demonstration content everywhere in the app. */
export const SYNTHETIC_LABEL = 'fieldsignal-demo';

const MAX_EVIDENCE_RECORDS = 12;
const day = (iso: string) => iso.slice(0, 10);
const shortId = (id: string) => id.split('\u0000').pop() ?? id;
const slug = (text: string) => normalizeText(text).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const INVESTIGATION_UNKNOWNS = [
  'Root cause is not known.',
  'No denominator (units in service) is available, so no failure rate is stated.',
  'Supplier and production batch are not known from the complaint records.',
];

export const INVESTIGATION_CHECKLIST = [
  'Confirm with a quality engineer that these records describe one pattern; split the signal if not.',
  'Read the related prior investigations and documents and note what was learned.',
  'Collect units-in-service data for the affected product to establish a rate.',
  'Identify component revision, supplier and production batch for the affected units.',
  'Attempt to reproduce the symptom and record the conditions.',
  'Decide containment and next steps in the customer QMS where formal CAPA is required.',
];

export const symptomText = (detail: SignalDetail): string =>
  detail.group.concepts.length > 0 ? detail.group.concepts.map(conceptName).join(', ') : 'similar complaint wording';

export const investigationSummary = (detail: SignalDetail): string =>
  `Investigate ${symptomText(detail)} on ${detail.group.component} (${detail.records.length} complaint records, signal ${detail.group.id})`;

export interface InvestigationDraft {
  projectKey: string;
  issueTypeName: string;
  summary: string;
  /** One paragraph per entry; a heading is an entry that ends with a colon. */
  paragraphs: string[];
  labels: string[];
}

/** The exact content of the issue that would be created. Shown to the person before they confirm. */
export function buildInvestigationDraft(detail: SignalDetail, config: AppConfig, projectKey: string): InvestigationDraft {
  const g = detail.group;
  const summary = `${detail.synthetic ? 'SYNTHETIC DEMO DATA: ' : ''}${investigationSummary(detail)}`;
  const shown = detail.records.slice(0, MAX_EVIDENCE_RECORDS);
  const omitted = detail.records.length - shown.length;

  const paragraphs = [
    `Created from FieldSignal candidate signal ${g.id}. A candidate signal is a suggestion for review. It is not a confirmed defect, root cause, supplier fault or safety finding.`,
    ...(detail.synthetic
      ? ['The complaint records behind this signal are synthetic demonstration data, not real complaints.']
      : detail.syntheticCount > 0
        ? [`${detail.syntheticCount} of the ${detail.records.length} complaint records behind this signal are synthetic demonstration data, not real complaints.`]
        : []),
    'Observed pattern:',
    `${detail.records.length} complaint records on component "${g.component}" between ${day(g.firstObservedAt)} and ${day(g.lastObservedAt)} describe ${symptomText(detail)}.`,
    'Why the records were grouped:',
    g.explanation,
    `Triage rule that fired: ${g.triage.rule} (review priority, not safety severity).`,
    'Evidence records (original wording):',
    ...shown.map((r) => `${shortId(r.id)} (${day(r.observedAt)}): ${r.complaintTextOriginal}`),
    ...(omitted > 0 ? [`${omitted} more record(s) are listed in FieldSignal under signal ${g.id}.`] : []),
    'Unknowns:',
    ...INVESTIGATION_UNKNOWNS,
    'Suggested checklist:',
    ...INVESTIGATION_CHECKLIST,
    'Prior investigations and knowledge pages are shown in the FieldSignal panel on this issue, using the permissions of whoever opens it. Formal CAPA records stay in the QMS.',
  ];

  return {
    projectKey,
    issueTypeName: config.investigationIssueTypes[0] ?? 'Task',
    summary: summary.slice(0, 250),
    paragraphs,
    labels: [SIGNAL_MARKER_LABEL, `fieldsignal-${g.id.toLowerCase()}`, slug(g.component), ...(detail.synthetic ? [SYNTHETIC_LABEL] : [])].filter((l) => l !== ''),
  };
}

/** What the investigation feature needs from Jira. Implemented as the acting user in src/atlassian. */
export interface InvestigationPort {
  create(input: InvestigationDraft & { componentName: string | null }): Promise<{ ok: true; key: string } | { ok: false; status: number; message: string }>;
  getIssue(key: string): Promise<{ state: PortSearchResult['state']; issue: IssueDetail | null }>;
  /** Component names defined in the project, or null when they could not be read or the project has none. */
  projectComponents(projectKey: string): Promise<string[] | null>;
}

/**
 * The project component to set on the new issue: only an exact (normalised) match of the
 * signal's component or one of its approved aliases. Never a guess.
 */
export function matchingProjectComponent(component: string, aliases: Record<string, string[]>, projectComponents: string[] | null): string | null {
  if (!projectComponents) return null;
  const wanted = new Set([component, ...(aliases[component] ?? [])].map(normalizeText));
  return projectComponents.find((name) => wanted.has(normalizeText(name))) ?? null;
}

const PROJECT_KEY = /^[A-Z][A-Z0-9_]{1,9}$/;
const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

export type CreateInvestigationResult =
  | { ok: true; issueKey: string; alreadyExisted: boolean; componentSet: string | null }
  | { ok: false; problem: string };

function createProblem(status: number, message: string, draft: InvestigationDraft): string {
  if (status === 401 || status === 403) return `Jira did not allow this: you do not have permission to create issues in project ${draft.projectKey}.`;
  if (status === 400 || status === 404) {
    return `Jira rejected the issue. Check that project ${draft.projectKey} exists and has the issue type "${draft.issueTypeName}" (FieldSignal Settings, investigation issue types). Jira said: ${message.slice(0, 200)}`;
  }
  if (status === 429) return 'Jira is limiting requests right now. Nothing was created; try again in a minute.';
  return 'The request to Jira failed. Nothing was created; try again.';
}

/**
 * Create one Jira investigation for a signal, as the acting user. Idempotent: if this signal already
 * has an issue that FieldSignal created and that issue still exists, that issue is returned instead.
 */
export async function createInvestigation(
  service: FieldSignalService,
  port: InvestigationPort,
  input: { signalId: string; actorAccountId: string; fallbackProjectKey: string | null },
): Promise<CreateInvestigationResult> {
  const [detail, config] = await Promise.all([service.getSignal(input.signalId), service.getConfig()]);
  if (!detail) return { ok: false, problem: 'Signal not found. It may have changed after a new import.' };
  const projectKey = config.projectKey || input.fallbackProjectKey || '';
  if (!PROJECT_KEY.test(projectKey)) return { ok: false, problem: 'Choose a Jira project in FieldSignal Settings first.' };

  for (const link of detail.investigations.filter((l) => l.how === 'created')) {
    const existing = await port.getIssue(link.issueKey);
    if (existing.state === 'ok' && existing.issue) return { ok: true, issueKey: link.issueKey, alreadyExisted: true, componentSet: null };
    // The issue was deleted (or moved out of reach): forget the stale link so a new one can be made.
    if (existing.state === 'unavailable') await service.removeInvestigationLink(detail.group.id, link.issueKey);
    else return { ok: false, problem: `This signal already has investigation ${link.issueKey}, but it could not be read just now. Nothing was created.` };
  }

  const draft = buildInvestigationDraft(detail, config, projectKey);
  const componentName = matchingProjectComponent(detail.group.component, config.aliases, await port.projectComponents(projectKey));
  const created = await port.create({ ...draft, componentName });
  if (!created.ok) return { ok: false, problem: createProblem(created.status, created.message, draft) };

  await service.addInvestigationLink(detail.group.id, created.key, 'created', input.actorAccountId);
  await service.reviewSignal(detail.group.id, 'investigating', `Investigation ${created.key} was created from this signal.`, input.actorAccountId);
  return { ok: true, issueKey: created.key, alreadyExisted: false, componentSet: componentName };
}

export type LinkInvestigationResult = { ok: true; issueKey: string; issueSummary: string } | { ok: false; problem: string };

/** Record that an existing Jira issue covers a signal. The issue must be readable by the acting user. Nothing is written to Jira. */
export async function linkInvestigation(
  service: FieldSignalService,
  port: InvestigationPort,
  input: { signalId: string; issueKey: string; actorAccountId: string },
): Promise<LinkInvestigationResult> {
  const issueKey = input.issueKey.trim().toUpperCase();
  if (!ISSUE_KEY.test(issueKey)) return { ok: false, problem: 'Enter a Jira issue key, for example AUTO-12.' };
  const detail = await service.getSignal(input.signalId);
  if (!detail) return { ok: false, problem: 'Signal not found. It may have changed after a new import.' };
  if (detail.investigations.some((l) => l.issueKey === issueKey)) return { ok: false, problem: `${issueKey} is already linked to this signal.` };

  const fetched = await port.getIssue(issueKey);
  if (fetched.state !== 'ok' || !fetched.issue) {
    return {
      ok: false,
      problem:
        fetched.state === 'denied' || fetched.state === 'unavailable'
          ? `${issueKey} does not exist or you do not have permission to see it. Nothing was linked.`
          : `${issueKey} could not be read just now. Nothing was linked; try again.`,
    };
  }
  await service.addInvestigationLink(detail.group.id, issueKey, 'linked', input.actorAccountId);
  if (detail.state === 'candidate' || detail.state === 'reviewed') {
    await service.reviewSignal(detail.group.id, 'investigating', `Linked to existing investigation ${issueKey}.`, input.actorAccountId);
  }
  return { ok: true, issueKey, issueSummary: fetched.issue.summary };
}
