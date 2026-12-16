import { buildCql, buildJql } from '../domain/atlassianQueries';
import { countAfter, recurrenceAfterClosure, type Closure, type ClosureRecurrence } from '../domain/closure';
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
  /** When the issue was closed, if that is recorded. */
  closure?: Closure | null;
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
  /**
   * Earlier closed work on the same symptom concept that the dated items come after.
   * Empty when no dates were supplied or nothing qualifies. See src/domain/closure.ts.
   */
  reportedAgain: ClosureRecurrence[];
  /** What the dates were: a signal's complaint records, or the one issue being viewed. */
  reportedAgainSubject: 'records' | 'issue';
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
  /** Confluence page ids to leave out: the signal's own 8D draft is not earlier knowledge. */
  excludePageIds?: string[];
  /**
   * Dates to compare with the closure of earlier work: a signal's record dates, or the creation
   * date of the issue being viewed. Omit to skip the comparison.
   */
  datedItems?: { dates: string[]; subject: 'records' | 'issue' };
}

/** Search configured Jira projects and Confluence spaces and rank what comes back. */
export async function findHistory(port: AtlassianPort, config: AppConfig, request: HistoryRequest): Promise<HistoryResponse> {
  const { query } = request;
  const variants = { ...buildQueryVariants(query.texts, query.component, query.aliases), partNumbers: query.partNumbers ?? [] };

  const configuredProject = config.projectKey !== '';
  const projectKeys = configuredProject ? [config.projectKey] : request.fallbackProjectKey ? [request.fallbackProjectKey] : [];
  const jql = buildJql(variants, {
    projectKeys,
    issueTypes: config.investigationIssueTypes,
    excludeIssueKeys: request.excludeIssueKeys,
  });
  const cql = buildCql(variants, { spaceKeys: config.confluenceSpaceKeys });

  const notConfigured: SourceOutcome = { state: 'not_configured', results: [], hiddenLowEvidence: 0, queries: [] };

  let reportedAgain: ClosureRecurrence[] = [];
  const searchJira = async (): Promise<SourceOutcome> => {
    if (projectKeys.length === 0 || jql.length === 0) return notConfigured;
    const { candidates, states } = await runQueries(jql, (q, max) => port.searchIssues(q, max));
    const excluded = new Set(request.excludeIssueKeys);
    const ranked = rankHistory(query, candidates.filter((c) => !excluded.has(c.id)));
    // Only items that are shown can be named here, so the finding never points at a hidden result.
    const shown = ranked.filter(hasMatchingEvidence).slice(0, MAX_RESULTS_SHOWN);
    reportedAgain = recurrenceAfterClosure(shown, request.datedItems?.dates ?? []);
    return outcome(worst(states, candidates.length > 0), ranked, jql.slice(0, MAX_QUERIES_PER_SOURCE));
  };

  const searchConfluence = async (): Promise<SourceOutcome> => {
    if (cql.length === 0) return notConfigured;
    const { candidates, states } = await runQueries(cql, (q, max) => port.searchPages(q, max));
    const excludedPages = new Set(request.excludePageIds ?? []);
    const ranked = rankHistory({ ...query, relevantIssueTypes: [] }, candidates.filter((c) => !excludedPages.has(c.id) && !excludedPages.has(c.graphId ?? '')));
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
    reportedAgain,
    reportedAgainSubject: request.datedItems?.subject ?? 'records',
  };
}

/** At most this many of a signal's own investigations are read when checking for closure. */
const MAX_OWN_INVESTIGATIONS = 5;

/**
 * Complaint records dated after one of the signal's OWN investigations was closed: the investigation
 * a person created from, or linked to, this signal. Each issue is read as the viewing user; one
 * they cannot open is skipped silently, exactly as if it were not linked.
 */
export async function ownInvestigationRecurrence(
  port: Pick<AtlassianPort, 'getIssue'>,
  issueKeys: string[],
  recordDates: string[],
  concepts: string[],
): Promise<ClosureRecurrence[]> {
  const fetched = await Promise.all([...new Set(issueKeys)].slice(0, MAX_OWN_INVESTIGATIONS).map((key) => port.getIssue(key)));
  const out: ClosureRecurrence[] = [];
  for (const f of fetched) {
    const closure = f.state === 'ok' ? f.issue?.closure : null;
    if (!f.issue || !closure) continue;
    const counted = countAfter(closure.closedOn, recordDates);
    if (counted.after === 0 || counted.firstAfter === null || counted.lastAfter === null) continue;
    out.push({
      id: f.issue.key,
      title: f.issue.summary,
      path: `/browse/${f.issue.key}`,
      closedOn: closure.closedOn,
      closedSource: closure.source,
      relation: 'own_investigation',
      sharedConcepts: concepts,
      after: counted.after,
      total: counted.total,
      firstAfter: counted.firstAfter,
      lastAfter: counted.lastAfter,
    });
  }
  return out.sort((a, b) => b.after - a.after || b.closedOn.localeCompare(a.closedOn) || a.id.localeCompare(b.id));
}

/** Build the history query for a suggested signal from its member records. */
export function queryForSignal(group: SuggestedGroup, members: SourceRecord[], aliases: AliasMap, config: AppConfig): HistoryQuery {
  const productTerms = [...new Set(members.flatMap((r) => [r.modelCode, r.productFamily]).filter((v): v is string => !!v))];
  const partNumbers = [...new Set(members.map((r) => (r.partNumber ?? '').trim()).filter((p) => p !== ''))].slice(0, 5);
  return {
    texts: members.map((r) => r.complaintTextOriginal),
    component: group.component,
    aliases,
    productTerms,
    partNumbers,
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
  /**
   * True on the quick first answer: related signals are complete, but Jira and Confluence have not
   * been searched yet, so `history` is null because it is still to come, not because nothing exists.
   */
  historyPending?: boolean;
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
  /** signals_only skips the Jira and Confluence searches: the panel shows this first, then the full answer. */
  mode: 'full' | 'signals_only' = 'full',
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

  if (mode === 'signals_only') {
    return {
      state: 'ok',
      issueKey: issue.key,
      missing: { component: structured.length === 0, componentFieldAvailable: issue.components !== null },
      relatedSignals: signals,
      history: null,
      noRecords: records.length === 0,
      historyPending: true,
    };
  }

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
    // Was this issue raised after earlier work on the same symptom was closed?
    datedItems: issue.created ? { dates: [issue.created], subject: 'issue' } : undefined,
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
