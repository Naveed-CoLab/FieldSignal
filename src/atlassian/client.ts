import api, { route } from '@forge/api';
import type { AtlassianPort, IssueDetail, PortSearchResult } from '../app/historySearch';
import { adfToText, cleanExcerpt, type HistoryCandidate } from '../domain/history';

/**
 * Jira and Confluence calls, always as the VIEWING USER (`api.asUser()`), so every result is
 * something that person is already allowed to open. Nothing here runs as the app.
 *
 * Endpoints checked against the live site on 2026-12-11:
 *  - GET /rest/api/3/search/jql  -> { issues, isLast }   (the older /rest/api/3/search is removed)
 *  - GET /wiki/rest/api/search   -> { results: [{ content, excerpt, url, lastModified, ... }] }
 */

const JSON_HEADERS = { Accept: 'application/json' };
const ISSUE_FIELDS = 'summary,description,components,labels,issuetype,status,updated,created,project';

type FailureState = Exclude<PortSearchResult['state'], 'ok'>;

function failureState(status: number): FailureState {
  if (status === 401 || status === 403) return 'denied';
  if (status === 429) return 'rate_limited';
  if (status === 404) return 'unavailable';
  return 'error';
}

interface JiraIssueJson {
  key: string;
  fields?: {
    summary?: string;
    description?: unknown;
    components?: { name?: string }[];
    labels?: string[];
    issuetype?: { name?: string };
    status?: { name?: string };
    updated?: string;
    created?: string;
    project?: { key?: string };
  };
}

function toIssueDetail(json: JiraIssueJson): IssueDetail {
  const f = json.fields ?? {};
  return {
    key: json.key,
    projectKey: f.project?.key ?? json.key.split('-')[0] ?? '',
    summary: f.summary ?? '',
    descriptionText: adfToText(f.description).trim(),
    // Team-managed projects have no components field at all: report that as null, not as "empty".
    components: Array.isArray(f.components) ? f.components.map((c) => c.name ?? '').filter((n) => n !== '') : null,
    labels: f.labels ?? [],
    typeName: f.issuetype?.name ?? null,
    created: f.created ?? null,
    updated: f.updated ?? null,
  };
}

function issueToCandidate(json: JiraIssueJson): HistoryCandidate {
  const d = toIssueDetail(json);
  return {
    source: 'jira',
    id: d.key,
    title: d.summary,
    path: `/browse/${d.key}`,
    text: `${d.summary}. ${d.descriptionText}`.slice(0, 6000),
    components: d.components,
    labels: d.labels,
    typeName: d.typeName,
    status: json.fields?.status?.name ?? null,
    date: d.updated,
    container: d.projectKey,
  };
}

interface ConfluenceResultJson {
  content?: { id?: string; title?: string; type?: string; metadata?: { labels?: { results?: { name?: string }[] } } };
  title?: string;
  excerpt?: string;
  url?: string;
  lastModified?: string;
  resultGlobalContainer?: { title?: string };
}

export const forgeAtlassianPort: AtlassianPort = {
  async searchIssues(jql, maxResults) {
    try {
      const res = await api
        .asUser()
        .requestJira(route`/rest/api/3/search/jql?jql=${jql}&maxResults=${String(maxResults)}&fields=${ISSUE_FIELDS}`, { headers: JSON_HEADERS });
      if (!res.ok) return { state: failureState(res.status), candidates: [] };
      const json = (await res.json()) as { issues?: JiraIssueJson[] };
      return { state: 'ok', candidates: (json.issues ?? []).map(issueToCandidate) };
    } catch {
      return { state: 'error', candidates: [] };
    }
  },

  async searchPages(cql, limit) {
    try {
      const res = await api
        .asUser()
        .requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=${String(limit)}&expand=content.metadata.labels`, { headers: JSON_HEADERS });
      if (!res.ok) return { state: failureState(res.status), candidates: [] };
      const json = (await res.json()) as { results?: ConfluenceResultJson[] };
      const candidates: HistoryCandidate[] = (json.results ?? [])
        .filter((r) => r.content?.id)
        .map((r) => {
          const title = r.content?.title ?? r.title ?? '';
          return {
            source: 'confluence' as const,
            id: r.content!.id!,
            title,
            path: `/wiki${r.url ?? ''}`,
            text: `${title}. ${cleanExcerpt(r.excerpt ?? '')}`,
            components: null,
            labels: (r.content?.metadata?.labels?.results ?? []).map((l) => l.name ?? '').filter((n) => n !== ''),
            typeName: null,
            status: null,
            date: r.lastModified ?? null,
            container: r.resultGlobalContainer?.title ?? null,
          };
        });
      return { state: 'ok', candidates };
    } catch {
      // Confluence may not be installed on the site, or the app may not be authorised for it.
      return { state: 'unavailable', candidates: [] };
    }
  },

  async getIssue(key) {
    try {
      const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=${ISSUE_FIELDS}`, { headers: JSON_HEADERS });
      if (!res.ok) return { state: failureState(res.status), issue: null };
      return { state: 'ok', issue: toIssueDetail((await res.json()) as JiraIssueJson) };
    } catch {
      return { state: 'error', issue: null };
    }
  },
};

/** Minimal Atlassian Document Format body: one paragraph per line of text. */
const adfDoc = (paragraphs: string[]) => ({
  type: 'doc',
  version: 1,
  content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
});

export interface CreateIssueInput {
  projectKey: string;
  issueTypeName: string;
  summary: string;
  paragraphs: string[];
  labels: string[];
}

/** Create a Jira issue as the user. Used only by explicit, user-triggered actions. */
export async function createIssueAsUser(input: CreateIssueInput): Promise<{ ok: true; key: string } | { ok: false; status: number; message: string }> {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { ...JSON_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          project: { key: input.projectKey },
          issuetype: { name: input.issueTypeName },
          summary: input.summary.slice(0, 250),
          description: adfDoc(input.paragraphs),
          labels: input.labels,
        },
      }),
    });
    if (!res.ok) return { ok: false, status: res.status, message: (await res.text()).slice(0, 300) };
    const json = (await res.json()) as { key?: string };
    return json.key ? { ok: true, key: json.key } : { ok: false, status: 500, message: 'Jira did not return an issue key.' };
  } catch (e) {
    return { ok: false, status: 0, message: 'Request to Jira failed.' };
  }
}

/** True when the issue still exists and the user can see it. */
export async function issueExistsAsUser(key: string): Promise<boolean> {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=summary`, { headers: JSON_HEADERS });
    return res.ok;
  } catch {
    return false;
  }
}

/** Delete a Jira issue as the user. Only ever called with keys FieldSignal itself created. */
export async function deleteIssueAsUser(key: string): Promise<boolean> {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}`, { method: 'DELETE' });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
