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
  remove(key: string): Promise<boolean>;
}

const KEY = 'demo:jiraIssues';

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
  const result: LoadDemoResult = { created: [], alreadyPresent: [], failed: [] };

  for (const item of DEMO_HISTORY.jiraIssues) {
    const existingKey = created[item.ref];
    if (existingKey && (await port.exists(existingKey))) {
      result.alreadyPresent.push(existingKey);
      continue;
    }
    const outcome = await port.create({
      projectKey,
      issueTypeName,
      summary: `${DEMO_HISTORY.titlePrefix}: ${item.summary}`,
      paragraphs: [DEMO_HISTORY.banner, item.description, `Component: ${item.components.join(', ')}.`],
      // The component is also added as a label, because team-managed projects have no components field.
      labels: [...new Set([DEMO_HISTORY.label, ...item.labels, ...item.components.map(slug)])],
    });
    if (outcome.ok) {
      created[item.ref] = outcome.key;
      result.created.push(outcome.key);
      // Save after each issue so a later failure never loses track of what was created.
      await kv.set(KEY, created);
    } else {
      result.failed.push({ ref: item.ref, message: `Jira returned ${outcome.status}: ${outcome.message}` });
    }
  }
  return result;
}

/** Deletes only the issues recorded by loadDemoHistory. */
export async function removeDemoHistory(kv: KeyValue, port: DemoIssuePort): Promise<{ removed: string[]; failed: string[] }> {
  const created: Created = { ...((await kv.get<Created>(KEY)) ?? {}) };
  const removed: string[] = [];
  const failed: string[] = [];
  for (const [ref, key] of Object.entries(created)) {
    if (await port.remove(key)) {
      removed.push(key);
      delete created[ref];
    } else {
      failed.push(key);
    }
  }
  if (Object.keys(created).length === 0) await kv.delete(KEY);
  else await kv.set(KEY, created);
  return { removed, failed };
}
