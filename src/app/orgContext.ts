/**
 * Organisational context from Atlassian Teamwork Graph. No Forge imports.
 *
 * FieldSignal finds prior investigations and knowledge pages by text. Teamwork Graph then answers
 * the next question an engineer has: who is connected to that prior work, which teams are they in,
 * and what other work is linked to it?
 *
 * Every query runs as the asking user, and Teamwork Graph filters each row by that user's
 * permissions, so nothing here can show a person, issue or page the user could not already open.
 * A connection is a fact from the graph (reported, assigned, commented, contributed). It is not
 * a statement of responsibility or expertise.
 */

export interface GraphPort {
  /** Run one GraphQL query against Teamwork Graph as the asking user. */
  query(query: string, variables: Record<string, unknown>): Promise<{ state: 'ok' | 'denied' | 'unavailable' | 'error'; data: Record<string, unknown> | null; errors: string[] }>;
}

export interface OrgContextRequest {
  cloudId: string;
  /** Related Jira issues: key for display, numeric id for the graph identifier. */
  issues: { key: string; id: string }[];
  /** Related Confluence pages. */
  pages: { id: string; title: string }[];
}

export interface PersonContext {
  /** Atlassian account id, for the user picker and profile link. */
  accountId: string;
  name: string;
  /** Facts from the graph, one line per kind of connection, for example "Reporter of AUTO-1, AUTO-2". */
  connections: string[];
  teams: { name: string; url: string | null }[];
}

export interface ConnectedWork {
  /** The related issue this work is linked to. */
  from: string;
  key: string;
  summary: string;
  status: string | null;
  url: string | null;
}

export interface OrgContext {
  state: 'ok' | 'nothing_to_check' | 'denied' | 'unavailable' | 'error';
  people: PersonContext[];
  connectedWork: ConnectedWork[];
  checked: { issues: string[]; pages: string[] };
  /** True when the graph answered but had no people or links for these items. */
  empty: boolean;
  caveat: string;
}

export const ORG_CONTEXT_CAVEAT =
  'From Atlassian Teamwork Graph, limited to what you can already see. A connection (reported, assigned, commented, contributed) is a recorded fact, not a statement of responsibility or expertise.';

export const MAX_ISSUES = 4;
export const MAX_PAGES = 3;
const MAX_PEOPLE = 8;
const MAX_TEAMS_PER_PERSON = 4;

const CLOUD_ID = /^[0-9a-f-]{8,64}$/i;
const NUMERIC = /^\d{1,20}$/;
const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

export const issueAri = (cloudId: string, issueId: string) => `ari:cloud:jira:${cloudId}:issue/${issueId}`;
export const pageAri = (cloudId: string, pageId: string) => `ari:cloud:confluence:${cloudId}:page/${pageId}`;
const accountIdOf = (userAri: string) => userAri.split('/').pop() ?? userAri;

/** Kinds of connection, in the order they are listed. */
const ROLES = ['Assignee of', 'Reporter of', 'Commented on', 'Owner of', 'Contributor to'] as const;
type Role = (typeof ROLES)[number];

/** A page title short enough to read in a sentence; the synthetic-demo prefix is dropped (the page itself is still marked). */
export function shortTitle(title: string): string {
  const plain = title.replace(/^SYNTHETIC DEMO[^:]*:\s*/i, '').trim() || title;
  return plain.length > 60 ? `${plain.slice(0, 57)}...` : plain;
}

/**
 * Query 1: for every related issue, its reporter and assignee (direct object lookup), who commented
 * in the last year, and linked work; for every related page, its owners and contributors.
 * Field aliases (i0, c0, h0, o0, p0 ...) let one request cover all items.
 * The operation name follows Atlassian's required "<company>_<operation>" form.
 */
export function buildItemsQuery(issueCount: number, pageCount: number): string {
  const vars = [
    ...(issueCount > 0 ? ['$issueIds: [ID!]!'] : []),
    ...Array.from({ length: issueCount }, (_, n) => `$i${n}: ID!`),
    ...Array.from({ length: pageCount }, (_, n) => `$p${n}: ID!`),
  ];
  const user = '{ id name }';
  const parts: string[] = [];
  if (issueCount > 0) {
    parts.push(`items: objects(ids: $issueIds) { id data { __typename ... on JiraWorkItem { key summary status { name } assignee ${user} reporter ${user} webUrl } } }`);
  }
  for (let n = 0; n < issueCount; n++) {
    parts.push(`c${n}: jiraWorkItemComments(id: $i${n}, since: "P365D", first: 25) { edges { node { ... on JiraWorkItemComment { author ${user} } } } }`);
    parts.push(`h${n}: jiraWorkItemHierarchy(id: $i${n}, first: 25) { edges { node { ... on JiraWorkItem { key summary status { name } webUrl } } } }`);
  }
  for (let n = 0; n < pageCount; n++) {
    parts.push(`o${n}: confluencePageOwners(id: $p${n}, first: 10) { edges { node { ... on AtlassianUser ${user} } } }`);
    parts.push(`k${n}: confluencePageContributors(id: $p${n}, first: 10) { edges { node { ... on AtlassianUser ${user} } } }`);
  }
  return `query fieldsignal_relatedWorkContext(${vars.join(', ')}) { ${parts.join(' ')} }`;
}

/** Query 2: the teams each connected person belongs to. */
export function buildTeamsQuery(personCount: number): string {
  const vars = Array.from({ length: personCount }, (_, n) => `$u${n}: ID!`);
  const parts = Array.from(
    { length: personCount },
    (_, n) => `t${n}: atlassianUserInTeams(userId: $u${n}, first: ${MAX_TEAMS_PER_PERSON}) { edges { node { ... on AtlassianTeam { id displayName profileUrl } } } }`,
  );
  return `query fieldsignal_peopleTeams(${vars.join(', ')}) { ${parts.join(' ')} }`;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v !== null && typeof v === 'object' ? (v as Json) : {});
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const nodes = (connection: unknown): Json[] =>
  (Array.isArray(obj(connection).edges) ? (obj(connection).edges as unknown[]) : []).map((e) => obj(obj(e).node)).filter((n) => Object.keys(n).length > 0);

function empty(state: OrgContext['state'], checked: OrgContext['checked']): OrgContext {
  return { state, people: [], connectedWork: [], checked, empty: true, caveat: ORG_CONTEXT_CAVEAT };
}

export async function findOrgContext(port: GraphPort, request: OrgContextRequest): Promise<OrgContext> {
  const issues = request.issues.filter((i) => ISSUE_KEY.test(i.key) && NUMERIC.test(i.id)).slice(0, MAX_ISSUES);
  const pages = request.pages.filter((p) => NUMERIC.test(p.id)).slice(0, MAX_PAGES);
  const checked = { issues: issues.map((i) => i.key), pages: pages.map((p) => shortTitle(p.title)) };
  if (!CLOUD_ID.test(request.cloudId)) return empty('unavailable', checked);
  if (issues.length === 0 && pages.length === 0) return empty('nothing_to_check', checked);

  const variables: Record<string, unknown> = {};
  if (issues.length > 0) variables.issueIds = issues.map((i) => issueAri(request.cloudId, i.id));
  issues.forEach((i, n) => (variables[`i${n}`] = issueAri(request.cloudId, i.id)));
  pages.forEach((p, n) => (variables[`p${n}`] = pageAri(request.cloudId, p.id)));

  const first = await port.query(buildItemsQuery(issues.length, pages.length), variables);
  if (first.state !== 'ok' || !first.data) return empty(first.state === 'ok' ? 'error' : first.state, checked);
  const data = first.data;

  // person ARI -> name and, per kind of connection, the items it applies to
  const people = new Map<string, { name: string; roles: Map<Role, Set<string>>; count: number }>();
  const connect = (user: unknown, role: Role, target: string) => {
    const id = str(obj(user).id);
    const name = str(obj(user).name);
    // Apps and deleted accounts come back without a name; they are not people to ask.
    if (!id || !name) return;
    const entry = people.get(id) ?? { name, roles: new Map<Role, Set<string>>(), count: 0 };
    const targets = entry.roles.get(role) ?? new Set<string>();
    if (!targets.has(target)) entry.count++;
    targets.add(target);
    entry.roles.set(role, targets);
    people.set(id, entry);
  };

  const keyByAri = new Map(issues.map((i) => [issueAri(request.cloudId, i.id), i.key]));
  for (const item of Array.isArray(data.items) ? (data.items as unknown[]) : []) {
    const key = keyByAri.get(str(obj(item).id) ?? '');
    const work = obj(obj(item).data);
    if (!key) continue;
    connect(work.assignee, 'Assignee of', key);
    connect(work.reporter, 'Reporter of', key);
  }

  const connectedWork: ConnectedWork[] = [];
  const relatedKeys = new Set(issues.map((i) => i.key));
  issues.forEach((issue, n) => {
    for (const comment of nodes(data[`c${n}`])) connect(comment.author, 'Commented on', issue.key);
    for (const linked of nodes(data[`h${n}`])) {
      const key = str(linked.key);
      if (!key || relatedKeys.has(key) || connectedWork.some((w) => w.key === key && w.from === issue.key)) continue;
      connectedWork.push({ from: issue.key, key, summary: str(linked.summary) ?? '', status: str(obj(linked.status).name), url: str(linked.webUrl) });
    }
  });
  pages.forEach((page, n) => {
    for (const owner of nodes(data[`o${n}`])) connect(owner, 'Owner of', `"${shortTitle(page.title)}"`);
    for (const contributor of nodes(data[`k${n}`])) connect(contributor, 'Contributor to', `"${shortTitle(page.title)}"`);
  });

  // Most-connected first; ties by name so the order is stable.
  const ranked = [...people.entries()].sort((a, b) => b[1].count - a[1].count || a[1].name.localeCompare(b[1].name)).slice(0, MAX_PEOPLE);

  const teams = new Map<string, { name: string; url: string | null }[]>();
  if (ranked.length > 0) {
    const teamVars: Record<string, unknown> = {};
    ranked.forEach(([ari], n) => (teamVars[`u${n}`] = ari));
    const second = await port.query(buildTeamsQuery(ranked.length), teamVars);
    // Teams are an enrichment: if this query fails, people are still shown, without teams.
    if (second.state === 'ok' && second.data) {
      ranked.forEach(([ari], n) => {
        teams.set(
          ari,
          nodes(second.data![`t${n}`])
            .map((t) => ({ name: str(t.displayName) ?? '', url: str(t.profileUrl) }))
            .filter((t) => t.name !== ''),
        );
      });
    }
  }

  const result: PersonContext[] = ranked.map(([ari, p]) => ({
    accountId: accountIdOf(ari),
    name: p.name,
    connections: ROLES.filter((role) => p.roles.has(role)).map((role) => `${role} ${[...p.roles.get(role)!].join(', ')}`),
    teams: teams.get(ari) ?? [],
  }));
  return { state: 'ok', people: result, connectedWork: connectedWork.slice(0, 10), checked, empty: result.length === 0 && connectedWork.length === 0, caveat: ORG_CONTEXT_CAVEAT };
}
