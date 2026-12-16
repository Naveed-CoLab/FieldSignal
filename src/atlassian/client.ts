import api, { route } from '@forge/api';
import type { DemoPagePort } from '../app/demoPages';
import type { AtlassianPort, IssueDetail, PortSearchResult } from '../app/historySearch';
import type { GraphPort } from '../app/orgContext';
import { closureOf } from '../domain/closure';
import { adfToText, cleanExcerpt, type HistoryCandidate } from '../domain/history';

/**
 * Jira and Confluence calls. Everything a person sees or triggers runs as the VIEWING USER
 * (`api.asUser()`), so every result is something that person is already allowed to open.
 *
 * The only code that runs as the app is the recurrence check started by the issue-created
 * trigger (there is no user in a trigger): `forgeAppPort` and `addCommentAsApp`. Its findings
 * are never shown to anyone; see src/app/recurrence.ts.
 *
 * Endpoints checked against the live site on 2026-12-11:
 *  - GET /rest/api/3/search/jql  -> { issues, isLast }   (the older /rest/api/3/search is removed)
 *  - GET /wiki/rest/api/search   -> { results: [{ content, excerpt, url, lastModified, ... }] }
 */

const JSON_HEADERS = { Accept: 'application/json' };
const ISSUE_FIELDS = 'summary,description,components,labels,issuetype,status,updated,created,project,resolutiondate,statuscategorychangedate';

type FailureState = Exclude<PortSearchResult['state'], 'ok'>;

function failureState(status: number): FailureState {
  if (status === 401 || status === 403) return 'denied';
  if (status === 429) return 'rate_limited';
  if (status === 404) return 'unavailable';
  return 'error';
}

interface JiraIssueJson {
  id?: string;
  key: string;
  fields?: {
    summary?: string;
    description?: unknown;
    components?: { name?: string }[];
    labels?: string[];
    issuetype?: { name?: string };
    status?: { name?: string; statusCategory?: { key?: string } };
    resolutiondate?: string | null;
    statuscategorychangedate?: string | null;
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
    closure: closureOf({
      labels: f.labels ?? [],
      resolvedAt: f.resolutiondate ?? null,
      statusCategory: f.status?.statusCategory?.key ?? null,
      statusChangedAt: f.statuscategorychangedate ?? null,
    }),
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
    graphId: json.id,
    closure: d.closure ?? null,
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

type Requester = ReturnType<typeof api.asUser>;

const makePort = (who: () => Requester): AtlassianPort => ({
  async searchIssues(jql, maxResults) {
    try {
      const res = await who()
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
      const res = await who()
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
            graphId: r.content!.id!,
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
      const res = await who().requestJira(route`/rest/api/3/issue/${key}?fields=${ISSUE_FIELDS}`, { headers: JSON_HEADERS });
      if (!res.ok) return { state: failureState(res.status), issue: null };
      return { state: 'ok', issue: toIssueDetail((await res.json()) as JiraIssueJson) };
    } catch {
      return { state: 'error', issue: null };
    }
  },
});

/** As the viewing user. Used by every screen and by the Rovo agent's actions. */
export const forgeAtlassianPort: AtlassianPort = makePort(() => api.asUser());

/** As the app. Used ONLY by the issue-created recurrence check, whose findings are never displayed. */
export const forgeAppPort: AtlassianPort = makePort(() => api.asApp() as Requester);

/** Post the permission-safe recurrence comment as the app. Returns true when Jira accepted it. */
export async function addCommentAsApp(issueKey: string, text: string): Promise<boolean> {
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: { ...JSON_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: adfDoc([text]) }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface NamedKey {
  key: string;
  name: string;
}

/**
 * Choices for the Settings pickers, each read as the viewing user, so a person is only ever offered
 * projects and spaces they can already open. Null means the list could not be read; the screen then
 * falls back to typing the key.
 */
export async function listProjectsAsUser(): Promise<NamedKey[] | null> {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=100&orderBy=name`, { headers: JSON_HEADERS });
    if (!res.ok) return null;
    const json = (await res.json()) as { values?: { key?: string; name?: string }[] };
    return (json.values ?? []).filter((p) => p.key).map((p) => ({ key: p.key!, name: p.name ?? p.key! }));
  } catch {
    return null;
  }
}

/** Issue type names available in one project (sub-task types are left out). */
export async function projectIssueTypesAsUser(projectKey: string): Promise<string[] | null> {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/project/${projectKey}`, { headers: JSON_HEADERS });
    if (!res.ok) return null;
    const json = (await res.json()) as { issueTypes?: { name?: string; subtask?: boolean }[] };
    return [...new Set((json.issueTypes ?? []).filter((t) => !t.subtask && t.name).map((t) => t.name!))];
  } catch {
    return null;
  }
}

export async function listSpacesAsUser(): Promise<NamedKey[] | null> {
  try {
    const res = await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=100&type=global&status=current`, { headers: JSON_HEADERS });
    if (!res.ok) return null;
    const json = (await res.json()) as { results?: { key?: string; name?: string }[] };
    return (json.results ?? []).filter((s) => s.key).map((s) => ({ key: s.key!, name: s.name ?? s.key! }));
  } catch {
    // Confluence may not be installed on the site.
    return null;
  }
}

/** Names of the components defined in a project, as the user. Null when unreadable or the project has none. */
export async function projectComponentsAsUser(projectKey: string): Promise<string[] | null> {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/project/${projectKey}/components`, { headers: JSON_HEADERS });
    if (!res.ok) return null;
    const json = (await res.json()) as { name?: string }[];
    const names = Array.isArray(json) ? json.map((c) => c.name ?? '').filter((n) => n !== '') : [];
    return names.length > 0 ? names : null;
  } catch {
    return null;
  }
}

/**
 * Adds labels to an issue and moves it to a Done status, as the user. Used only by the explicit
 * demo setup, for the synthetic past investigations it created. Returns true when Jira accepted both.
 */
export async function closeIssueAsUser(issueKey: string, labels: string[]): Promise<boolean> {
  try {
    const headers = { ...JSON_HEADERS, 'Content-Type': 'application/json' };
    if (labels.length > 0) {
      const labelled = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ update: { labels: labels.map((add) => ({ add })) } }),
      });
      if (!labelled.ok) return false;
    }
    // Workflows differ between projects, so the Done transition is looked up, never assumed.
    const list = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, { headers: JSON_HEADERS });
    if (!list.ok) return false;
    const json = (await list.json()) as { transitions?: { id?: string; to?: { statusCategory?: { key?: string } } }[] };
    const done = (json.transitions ?? []).find((t) => t.to?.statusCategory?.key === 'done');
    if (!done?.id) return false;
    const moved = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ transition: { id: done.id } }),
    });
    return moved.ok;
  } catch {
    return false;
  }
}

/** Minimal Atlassian Document Format body: one paragraph per line of text. */
function adfDoc(paragraphs: string[]) {
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.filter((text) => text.trim() !== '').map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
  };
}

export interface CreateIssueInput {
  projectKey: string;
  issueTypeName: string;
  summary: string;
  paragraphs: string[];
  labels: string[];
  /** Exact name of an existing project component to set, when there is one. */
  componentName?: string | null;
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
          ...(input.componentName ? { components: [{ name: input.componentName }] } : {}),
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
export async function deleteIssueAsUser(key: string): Promise<{ ok: boolean; status: number }> {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}`, { method: 'DELETE' });
    // 404 means it is already gone, which is the outcome we wanted.
    return { ok: res.ok || res.status === 404, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

// ---- Teamwork Graph (always as the asking user; the graph filters rows by their permissions) ----

export const forgeGraphPort: GraphPort = {
  async query(query, variables) {
    try {
      const res = await api.asUser().requestTeamworkGraph(query, variables);
      if (!res.ok) return { state: res.status === 401 || res.status === 403 ? 'denied' : 'error', data: null, errors: [] };
      const json = (await res.json()) as { data?: Record<string, unknown> | null; errors?: { message?: string }[] };
      const errors = (json.errors ?? []).map((e) => String(e.message ?? '').slice(0, 200)).slice(0, 5);
      // A partial answer (data plus errors for some fields) is still used; missing fields read as empty.
      if (!json.data) return { state: 'error', data: null, errors };
      return { state: 'ok', data: json.data, errors };
    } catch {
      return { state: 'unavailable', data: null, errors: [] };
    }
  },
};

// ---- Confluence demo pages (explicit, user-triggered, as the user) ----------------------------

export const confluencePagePort: DemoPagePort = {
  async spaceId(spaceKey) {
    try {
      const res = await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?keys=${spaceKey}&limit=1`, { headers: JSON_HEADERS });
      if (!res.ok) return null;
      const json = (await res.json()) as { results?: { id?: string | number }[] };
      const id = json.results?.[0]?.id;
      return id === undefined ? null : String(id);
    } catch {
      return null;
    }
  },

  async create(input) {
    try {
      const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
        method: 'POST',
        headers: { ...JSON_HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({ spaceId: input.spaceId, status: 'current', title: input.title, body: { representation: 'storage', value: input.html } }),
      });
      if (!res.ok) return { ok: false, status: res.status, message: (await res.text()).slice(0, 300) };
      const json = (await res.json()) as { id?: string | number };
      return json.id === undefined ? { ok: false, status: 500, message: 'Confluence did not return a page id.' } : { ok: true, id: String(json.id) };
    } catch {
      return { ok: false, status: 0, message: 'Request to Confluence failed.' };
    }
  },

  async exists(pageId) {
    // Uses the search scope the app already has, instead of asking for a page-read scope.
    try {
      const cql = `id = ${pageId}`;
      const res = await api.asUser().requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=1`, { headers: JSON_HEADERS });
      if (!res.ok) return false;
      const json = (await res.json()) as { results?: { content?: { status?: string } }[] };
      // A page in the trash can still come back from search; only a current page counts as existing.
      return (json.results ?? []).some((r) => (r.content?.status ?? 'current') === 'current');
    } catch {
      return false;
    }
  },

  async remove(pageId) {
    try {
      const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}`, { method: 'DELETE' });
      return { ok: res.ok || res.status === 404, status: res.status };
    } catch {
      return { ok: false, status: 0 };
    }
  },
};
