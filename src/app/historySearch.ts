import { buildCql, buildJql } from '../domain/atlassianQueries';
import { rankHistory, relatedSignals, type HistoryCandidate, type HistoryQuery, type HistoryResult, type RelatedSignal } from '../domain/history';
import { recordId } from '../domain/grouping';
import type { AliasMap } from '../domain/normalize';
import { buildQueryVariants } from '../domain/query';
import type { SourceRecord, SuggestedGroup } from '../domain/types';
import type { AppConfig } from './service';

/**
 * History search: "Have we investigated something like this before?"
 * No Forge imports here. All Atlassian calls go through AtlassianPort, which the resolver
 * implements with the VIEWING USER's permissions, so results never exceed what they can open.
 */

/** How a search ended. Anything other than "ok" is shown to the user; it never means "nothing exists". */
export type SearchState = 'ok' | 'partial' | 'denied' | 'rate_limited' | 'error' | 'not_configured' | 'unavailable';

export interface PortSearchResult {
  state: 'ok' | 'denied' | 'rate_limited' | 'error' | 'unavailable';
  candidates: HistoryCandidate[];
}

export interface IssueDetail {
  key: string;
  projectKey: string;
  summary: string;
  descriptionText: string;
  /** null when the project has no components field (team-managed projects). */
  components: string[] | null;
  labels: string[];
  typeName: string | null;
  created: string | null;
  updated: string | null;
}

export interface AtlassianPort {
  searchIssues(jql: string, maxResults: number): Promise<PortSearchResult>;
  searchPages(cql: string, limit: number): Promise<PortSearchResult>;
  getIssue(key: string): Promise<{ state: PortSearchResult['state']; issue: IssueDetail | null }>;
}

export interface SourceOutcome {
  state: SearchState;
  results: HistoryResult[];
  /**
   * Items the search returned that show no matching evidence (no shared symptom concept,
   * negligible wording overlap, no component match). They are hidden, and counted here,
   * so an unrelated page is never presented as related history.
   */
  hiddenLowEvidence: number;
  /** The exact queries that were run, kept for an auditable explanation. */
  queries: string[];
}

export interface HistoryResponse {
  jira: SourceOutcome;
  confluence: SourceOutcome;
  /** Where the Jira search looked, for display. */
  searchedProjects: string[];
  searchedSpaces: string[];
  /** True when the admin has not chosen a project and the issue's own project was used instead. */
  usedFallbackScope: boolean;
}

/** Keep each request small: bounded queries, bounded results. */
const MAX_QUERIES_PER_SOURCE = 3;
const RESULTS_PER_QUERY = 15;
const MAX_RESULTS_SHOWN = 12;

const worst = (states: PortSearchResult['state'][], gotAny: boolean): SearchState => {
  const failed = states.filter((s) => s !== 'ok');
  if (failed.length === 0) return 'ok';
  if (gotAny || failed.length < states.length) return 'partial';
  return failed[0]!;
};

async function runQueries(
  queries: string[],
  run: (q: string, max: number) => Promise<PortSearchResult>,
): Promise<{ candidates: HistoryCandidate[]; states: PortSearchResult['state'][] }> {
  // The bounded queries run at the same time: the issue panel must stay responsive.
  const results = await Promise.all(queries.slice(0, MAX_QUERIES_PER_SOURCE).map((q) => run(q, RESULTS_PER_QUERY)));
  const seen = new Map<string, HistoryCandidate>();
  for (const result of results) for (const c of result.candidates) if (!seen.has(c.id)) seen.set(c.id, c);
  return { candidates: [...seen.values()], states: results.map((r) => r.state) };
}

/** Minimum wording relevance for a result with no shared concept and no component match to be shown. */
const TEXT_EVIDENCE_FLOOR = 0.15;

/**
 * A retrieved item is shown only when something actually connects it to the query:
 * a shared symptom concept, real wording overlap, or a component match.
 * Date and document type alone are not evidence of relevance.
 */
export function hasMatchingEvidence(r: HistoryResult): boolean {
  if (r.sharedConcepts.length > 0) return true;
  if ((r.features.text ?? 0) >= TEXT_EVIDENCE_FLOOR) return true;
  return r.componentEvidence !== null && r.componentEvidence.relation !== 'mismatch';
}

function outcome(state: SearchState, ranked: HistoryResult[], queries: string[]): SourceOutcome {
  const shown = ranked.filter(hasMatchingEvidence);
  return { state, results: shown.slice(0, MAX_RESULTS_SHOWN), hiddenLowEvidence: ranked.length - shown.length, queries };
}

export interface HistoryRequest {
  query: HistoryQuery;
  /** Issue keys to leave out: the issue being viewed, and issues already linked to the signal. */
  excludeIssueKeys: string[];
  /** Used when the admin has not configured a project. */
  fallbackProjectKey: string | null;
}

/** Search configured Jira projects and Confluence spaces and rank what comes back. */
export async function findHistory(port: AtlassianPort, config: AppConfig, request: HistoryRequest): Promise<HistoryResponse> {
  const { query } = request;
  const variants = buildQueryVariants(query.texts, query.component, query.aliases);

  const configuredProject = config.projectKey !== '';
  const projectKeys = configuredProject ? [config.projectKey] : request.fallbackProjectKey ? [request.fallbackProjectKey] : [];
  const jql = buildJql(variants, {
    projectKeys,
    issueTypes: config.investigationIssueTypes,
    excludeIssueKeys: request.excludeIssueKeys,
  });
  const cql = buildCql(variants, { spaceKeys: config.confluenceSpaceKeys });

  const notConfigured: SourceOutcome = { state: 'not_configured', results: [], hiddenLowEvidence: 0, queries: [] };

  const searchJira = async (): Promise<SourceOutcome> => {
    if (projectKeys.length === 0 || jql.length === 0) return notConfigured;
    const { candidates, states } = await runQueries(jql, (q, max) => port.searchIssues(q, max));
    const excluded = new Set(request.excludeIssueKeys);
    const ranked = rankHistory(query, candidates.filter((c) => !excluded.has(c.id)));
    return outcome(worst(states, candidates.length > 0), ranked, jql.slice(0, MAX_QUERIES_PER_SOURCE));
  };

  const searchConfluence = async (): Promise<SourceOutcome> => {
    if (cql.length === 0) return notConfigured;
    const { candidates, states } = await runQueries(cql, (q, max) => port.searchPages(q, max));
    const ranked = rankHistory({ ...query, relevantIssueTypes: [] }, candidates);
    return outcome(worst(states, candidates.length > 0), ranked, cql.slice(0, MAX_QUERIES_PER_SOURCE));
  };

  // Jira and Confluence are searched at the same time.
  const [jira, confluence] = await Promise.all([searchJira(), searchConfluence()]);

  return {
    jira,
    confluence,
    searchedProjects: projectKeys,
    searchedSpaces: config.confluenceSpaceKeys,
    usedFallbackScope: !configuredProject && projectKeys.length > 0,
  };
}

/** Build the history query for a suggested signal from its member records. */
export function queryForSignal(group: SuggestedGroup, members: SourceRecord[], aliases: AliasMap, config: AppConfig): HistoryQuery {
  const productTerms = [...new Set(members.flatMap((r) => [r.modelCode, r.productFamily]).filter((v): v is string => !!v))];
  return {
    texts: members.map((r) => r.complaintTextOriginal),
    component: group.component,
    aliases,
    productTerms,
    windowStart: group.firstObservedAt,
    windowEnd: group.lastObservedAt,
    relevantIssueTypes: config.investigationIssueTypes,
  };
}

export interface IssueContext {
  state: 'ok' | 'denied' | 'error' | 'rate_limited' | 'unavailable';
  issueKey: string;
  /** Prompts for information FieldSignal will not guess. */
  missing: { component: boolean; componentFieldAvailable: boolean };
  relatedSignals: RelatedSignal[];
  history: HistoryResponse | null;
  /** True when no complaint records have been imported, so signals cannot be matched. */
  noRecords: boolean;
}

/**
 * Everything the issue panel shows for one Jira issue: related candidate signals and prior history.
 * The issue itself is always excluded from its own results.
 */
export async function buildIssueContext(
  port: AtlassianPort,
  config: AppConfig,
  issueKey: string,
  groups: SuggestedGroup[],
  records: SourceRecord[],
): Promise<IssueContext> {
  const fetched = await port.getIssue(issueKey);
  if (fetched.state !== 'ok' || !fetched.issue) {
    return {
      state: fetched.state === 'ok' ? 'error' : fetched.state,
      issueKey,
      missing: { component: false, componentFieldAvailable: false },
      relatedSignals: [],
      history: null,
      noRecords: records.length === 0,
    };
  }
  const issue = fetched.issue;
  const aliases = config.aliases as AliasMap;
  const texts = [issue.summary, issue.descriptionText].filter((t) => t.trim() !== '');

  // Component comes only from the structured field. It is never inferred from the narrative.
  const structured = issue.components ?? [];
  const component = structured.length > 0 ? canonicalOf(structured[0]!, aliases) : null;

  const byId = new Map(records.map((r) => [recordId(r), r]));
  const signals = relatedSignals(texts, structured, groups, byId, aliases);

  const anchor = issue.created ?? issue.updated ?? new Date(0).toISOString();
  const history = await findHistory(port, config, {
    query: {
      texts,
      component,
      aliases,
      productTerms: [],
      windowStart: anchor,
      windowEnd: issue.updated ?? anchor,
      relevantIssueTypes: config.investigationIssueTypes,
    },
    excludeIssueKeys: [issue.key],
    fallbackProjectKey: issue.projectKey,
  });

  return {
    state: 'ok',
    issueKey: issue.key,
    missing: { component: structured.length === 0, componentFieldAvailable: issue.components !== null },
    relatedSignals: signals,
    history,
    noRecords: records.length === 0,
  };
}

function canonicalOf(name: string, aliases: AliasMap): string {
  const lower = name.trim().toLowerCase();
  for (const [canonical, list] of Object.entries(aliases)) {
    if (canonical.toLowerCase() === lower || list.some((a) => a.toLowerCase() === lower)) return canonical;
  }
  return name.trim();
}
