import { runRecurrenceCheck } from '../app/recurrence';
import { FieldSignalService } from '../app/service';
import { addCommentAsApp, forgeAppPort } from '../atlassian/client';
import { forgeKeyValue } from '../storage/forgeKv';

/**
 * Forge trigger for `avi:jira:created:issue` (manifest `trigger` module, `filter.ignoreSelf`).
 * Runs the recurrence check for the new issue (docs/06A section 2).
 *
 * There is no user in a trigger, so this is the one place FieldSignal acts as the app.
 * It stores only whether something was found and, if the admin enabled it, posts one comment
 * that names nothing. Issue text is never logged.
 */
interface IssueCreatedEvent {
  issue?: { id?: string | number; key?: string };
}

const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;
const ISSUE_ID = /^\d{1,20}$/;

export async function issueCreatedTrigger(event: IssueCreatedEvent): Promise<void> {
  // Atlassian's examples read event.issue.id; the key is used when it is present.
  const key = event?.issue?.key;
  const id = event?.issue?.id === undefined ? '' : String(event.issue.id);
  const issueKey = typeof key === 'string' && ISSUE_KEY.test(key) ? key : ISSUE_ID.test(id) ? id : null;
  if (issueKey === null) return;
  try {
    const result = await runRecurrenceCheck(
      { service: new FieldSignalService(forgeKeyValue), kv: forgeKeyValue, port: forgeAppPort, comment: addCommentAsApp },
      issueKey,
    );
    console.log('FieldSignal recurrence check', { skipped: result.skipped, found: result.found, commented: result.commented });
  } catch {
    // A failed check posts nothing; the issue panel runs its own check when someone opens it.
    console.error('FieldSignal recurrence check failed');
  }
}
