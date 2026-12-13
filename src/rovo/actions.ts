import {
  checkIssueRecurrence,
  explainQualitySignal,
  findRelatedInvestigations,
  listIncompleteRecords,
  listQualitySignals,
  prepareInvestigation,
  whoHasContext,
} from '../app/agentActions';
import { FieldSignalService } from '../app/service';
import { forgeAtlassianPort, forgeGraphPort } from '../atlassian/client';
import { forgeKeyValue } from '../storage/forgeKv';

/**
 * Forge function handlers for the Rovo agent's actions (manifest `action` modules).
 * Each receives (payload, context): `payload` holds the action inputs by name and, when the
 * agent is used on a Jira issue, `payload.context.jira` with issueKey and projectKey.
 * Handlers are thin; the logic and its tests live in src/app/agentActions.ts.
 * Jira and Confluence are always queried as the asking user. Nothing here writes to Jira.
 */

interface ActionPayload {
  [input: string]: unknown;
  context?: { cloudId?: string; jira?: { issueKey?: string; projectKey?: string } };
}

/** Second argument of a Forge function: where the app is installed. */
interface ActionContext {
  cloudId?: string;
  /** For example "ari:cloud:jira::site/<cloudId>". */
  installContext?: string;
}

/** The site's cloud id, needed to name objects in Teamwork Graph. Empty when the platform did not supply it. */
const cloudIdFrom = (p: ActionPayload, c?: ActionContext): string => c?.cloudId ?? p.context?.cloudId ?? (c?.installContext ?? '').split('/').pop() ?? '';

const service = () => new FieldSignalService(forgeKeyValue);
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : undefined);
const projectFrom = (p: ActionPayload): string | null => p.context?.jira?.projectKey ?? null;
const issueFrom = (p: ActionPayload): string | null => p.context?.jira?.issueKey ?? null;

/** Wraps a handler so a failure returns a plain message instead of an unexplained error. */
const safe =
  <T,>(run: (payload: ActionPayload, context?: ActionContext) => Promise<T>) =>
  async (payload: ActionPayload, context?: ActionContext) => {
    try {
      return await run(payload ?? {}, context);
    } catch (e) {
      return { failed: true, message: 'FieldSignal could not complete this action. This does not mean the data does not exist; try again.' };
    }
  };

export const listQualitySignalsAction = safe((p) => listQualitySignals(service(), { status: str(p.status), component: str(p.component), limit: num(p.limit) }));

export const explainQualitySignalAction = safe((p) => explainQualitySignal(service(), { signalId: str(p.signalId) }));

export const findRelatedInvestigationsAction = safe((p) => findRelatedInvestigations(service(), forgeAtlassianPort, { signalId: str(p.signalId) }, projectFrom(p)));

export const checkIssueRecurrenceAction = safe((p) => checkIssueRecurrence(service(), forgeAtlassianPort, { issueKey: str(p.issueKey) }, issueFrom(p)));

export const listIncompleteRecordsAction = safe((p) => listIncompleteRecords(service(), { limit: num(p.limit) }));

export const prepareInvestigationAction = safe((p) => prepareInvestigation(service(), forgeAtlassianPort, { signalId: str(p.signalId) }, projectFrom(p)));

export const whoHasContextAction = safe((p, c) =>
  whoHasContext(service(), forgeAtlassianPort, forgeGraphPort, { signalId: str(p.signalId), issueKey: str(p.issueKey) }, { cloudId: cloudIdFrom(p, c), contextIssueKey: issueFrom(p), fallbackProjectKey: projectFrom(p) }),
);
