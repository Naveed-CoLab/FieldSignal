import { isPermissionSafeComment, RECURRENCE_COMMENT } from '../domain/atlassianQueries';
import { STARTER_DICTIONARY } from '../domain/dictionary';
import { ENGINE_VERSION } from '../domain/grouping';
import type { KeyValue } from '../storage/keyValue';
import { buildIssueContext, type AtlassianPort } from './historySearch';
import { SIGNAL_MARKER_LABEL, SYNTHETIC_LABEL } from './investigations';
import type { FieldSignalService } from './service';

/**
 * Recurrence check that runs when a Jira issue is created (docs/06A section 2). No Forge imports.
 *
 * A trigger has no user, so this runs as the app and cannot know what each later reader may see.
 * It therefore stores only WHETHER something was found, never what, and the one optional comment
 * names no issue, page, excerpt or count. People see the actual matches in the issue panel,
 * which searches again with their own permissions.
 */

export type RecurrenceSkip = 'not_configured' | 'other_project' | 'other_issue_type' | 'created_by_fieldsignal' | 'issue_unreadable';

export interface RecurrenceCheck {
  issueKey: string;
  checkedAt: string;
  /** True when a related candidate signal, prior issue or knowledge page was found. */
  found: boolean;
  /** True once the single comment has been posted on this issue. */
  commented: boolean;
  skipped: RecurrenceSkip | null;
  engine: string;
  dictionary: string;
}

export const recurrenceKey = (issueKey: string) => `recurrence:${issueKey}`;

export interface RecurrenceDeps {
  service: FieldSignalService;
  kv: KeyValue;
  /** Reads Jira and Confluence as the app. */
  port: AtlassianPort;
  /** Posts a comment as the app. Returns true when Jira accepted it. */
  comment: (issueKey: string, text: string) => Promise<boolean>;
  now?: () => Date;
}

export async function getRecurrenceCheck(kv: KeyValue, issueKey: string): Promise<RecurrenceCheck | null> {
  return (await kv.get<RecurrenceCheck>(recurrenceKey(issueKey))) ?? null;
}

/** `issueIdOrKey` is whatever the event carried; the stored record always uses the issue key. */
export async function runRecurrenceCheck(deps: RecurrenceDeps, issueIdOrKey: string): Promise<RecurrenceCheck> {
  const now = deps.now ?? (() => new Date());
  let base: RecurrenceCheck = {
    issueKey: issueIdOrKey,
    checkedAt: now().toISOString(),
    found: false,
    commented: false,
    skipped: null,
    engine: ENGINE_VERSION,
    dictionary: STARTER_DICTIONARY.version,
  };
  // A skipped check is returned but not stored: there is nothing useful to show for it.
  const skip = (reason: RecurrenceSkip): RecurrenceCheck => ({ ...base, skipped: reason });

  const config = await deps.service.getConfig();
  if (config.projectKey === '') return skip('not_configured');

  const fetched = await deps.port.getIssue(issueIdOrKey);
  if (fetched.state !== 'ok' || !fetched.issue) return skip('issue_unreadable');
  const issue = fetched.issue;
  const issueKey = issue.key;
  const previous = await getRecurrenceCheck(deps.kv, issueKey);
  base = { ...base, issueKey, commented: previous?.commented ?? false };
  if (issue.projectKey !== config.projectKey) return skip('other_project');
  const types = config.investigationIssueTypes.map((t) => t.toLowerCase());
  if (types.length > 0 && !types.includes((issue.typeName ?? '').toLowerCase())) return skip('other_issue_type');
  // Issues made from a signal already carry their context; synthetic demo history is not a new report.
  if (issue.labels.includes(SIGNAL_MARKER_LABEL) || issue.labels.includes(SYNTHETIC_LABEL)) return skip('created_by_fieldsignal');

  const data = await deps.service.signalsAndRecords();
  const ctx = await buildIssueContext(deps.port, config, issueKey, data.groups, data.records);
  if (ctx.state !== 'ok') return skip('issue_unreadable');

  const found = ctx.relatedSignals.length > 0 || (ctx.history?.jira.results.length ?? 0) > 0 || (ctx.history?.confluence.results.length ?? 0) > 0;
  const result: RecurrenceCheck = { ...base, found };

  // One comment per issue, only when the admin enabled it, and only if something was found.
  if (found && config.recurrenceCommentEnabled && !result.commented && isPermissionSafeComment(RECURRENCE_COMMENT)) {
    result.commented = await deps.comment(issueKey, RECURRENCE_COMMENT);
  }
  await deps.kv.set(recurrenceKey(issueKey), result);
  return result;
}
