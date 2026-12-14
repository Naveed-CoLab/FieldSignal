import { DEMO_HISTORY } from '../demo/demoHistory';
import type { KeyValue } from '../storage/keyValue';

/**
 * Demo workspace history (docs/06A section 5, docs/10_DEMO_DATA_POLICY.md).
 * Creates synthetic prior investigations as Jira issues, only when a user explicitly asks.
 * Every issue is labelled synthetic in its title, body and labels. Removal deletes exactly
 * the issues this loader created, tracked by key, and nothing else.
 */

export interface DemoIssuePort {
  create(input: { projectKey: string; issueTypeName: string; summary: string; paragraphs: string[]; labels: string[] }): Promise<
    { ok: true; key: string } | { ok: false; status: number; message: string }
  >;
  exists(key: string): Promise<boolean>;
  /** status is the HTTP status from Jira; 403 means the user lacks Jira's "Delete issues" permission. */
  remove(key: string): Promise<{ ok: boolean; status: number }>;
  /**
   * Adds the given labels if they are missing and moves the issue to a Done status.
   * Best effort: returns true only when Jira accepted both.
   */
  close?(key: string, labels: string[]): Promise<boolean>;
}

const KEY = 'demo:jiraIssues';
/** ref -> true, for the issues already marked closed, so setup does not repeat the calls. */
const CLOSED_KEY = 'demo:jiraIssuesClosed';

/**
 * Jira stamps a resolution date of "now" on anything closed today, so a synthetic past
 * investigation states its closure day in a closed-YYYY-MM-DD label, the same way a team would
 * for history migrated from another system (src/domain/closure.ts).
 */
export const closedLabel = (closedOn: string) => `closed-${closedOn}`;
/** Items that are still open in the synthetic history carry no closedOn at all. */
const closedOnOf = (item: object): string | null => ('closedOn' in item && typeof item.closedOn === 'string' ? item.closedOn : null);

/** ref -> Jira issue key, for the issues this loader created. */
type Created = Record<string, string>;

export interface DemoHistoryStatus {
  issueKeys: string[];
  total: number;
}

export interface LoadDemoResult {
  created: string[];
  alreadyPresent: string[];
  failed: { ref: string; message: string }[];
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function demoHistoryStatus(kv: KeyValue): Promise<DemoHistoryStatus> {
  const created = (await kv.get<Created>(KEY)) ?? {};
  return { issueKeys: Object.values(created), total: DEMO_HISTORY.jiraIssues.length };
}

/** Idempotent: an item whose issue still exists is left alone; running twice creates nothing new. */
export async function loadDemoHistory(kv: KeyValue, port: DemoIssuePort, projectKey: string, issueTypeName: string): Promise<LoadDemoResult> {
  const created: Created = { ...((await kv.get<Created>(KEY)) ?? {}) };
  const closed: Record<string, boolean> = { ...((await kv.get<Record<string, boolean>>(CLOSED_KEY)) ?? {}) };
  const result: LoadDemoResult = { created: [], alreadyPresent: [], failed: [] };

  /** Mark a past investigation closed, once. A failure is not fatal: setup tries again next time. */
  const closeOnce = async (ref: string, key: string, closedOn: string | null) => {
    if (closedOn === null || closed[ref] || !port.close) return;
    if (await port.close(key, [closedLabel(closedOn)])) {
      closed[ref] = true;
      await kv.set(CLOSED_KEY, closed);
    }
  };

  for (const item of DEMO_HISTORY.jiraIssues) {
    const closedOn = closedOnOf(item);
    const existingKey = created[item.ref];
    if (existingKey && (await port.exists(existingKey))) {
      result.alreadyPresent.push(existingKey);
      // Issues made by an earlier version of the demo are brought up to date here.
      await closeOnce(item.ref, existingKey, closedOn);
      continue;
    }
    delete closed[item.ref];
    const outcome = await port.create({
      projectKey,
      issueTypeName,
      summary: `${DEMO_HISTORY.titlePrefix}: ${item.summary}`,
      paragraphs: [DEMO_HISTORY.banner, item.description, `Component: ${item.components.join(', ')}.`],
      // The component is also added as a label, because team-managed projects have no components field.
      labels: [...new Set([DEMO_HISTORY.label, ...item.labels, ...item.components.map(slug), ...(closedOn ? [closedLabel(closedOn)] : [])])],
    });
    if (outcome.ok) {
      created[item.ref] = outcome.key;
      result.created.push(outcome.key);
      // Save after each issue so a later failure never loses track of what was created.
      await kv.set(KEY, created);
      await closeOnce(item.ref, outcome.key, closedOn);
    } else {
      result.failed.push({ ref: item.ref, message: `Jira returned ${outcome.status}: ${outcome.message}` });
    }
  }
  return result;
}

/** Deletes only the issues recorded by loadDemoHistory. */
export interface RemoveDemoResult {
  removed: string[];
  failed: string[];
  /** True when Jira refused because the user lacks the "Delete issues" permission in the project. */
  permissionDenied: boolean;
}

export async function removeDemoHistory(kv: KeyValue, port: DemoIssuePort): Promise<RemoveDemoResult> {
  const created: Created = { ...((await kv.get<Created>(KEY)) ?? {}) };
  const removed: string[] = [];
  const failed: string[] = [];
  let permissionDenied = false;
  for (const [ref, key] of Object.entries(created)) {
    const result = await port.remove(key);
    if (result.ok) {
      removed.push(key);
      delete created[ref];
    } else {
      failed.push(key);
      if (result.status === 401 || result.status === 403) permissionDenied = true;
    }
  }
  if (Object.keys(created).length === 0) {
    await kv.delete(KEY);
    await kv.delete(CLOSED_KEY);
  } else await kv.set(KEY, created);
  return { removed, failed, permissionDenied };
}
