import { escapeSearchPhrase, type QueryVariants } from './query';

/**
 * Turn query variants into bounded JQL and CQL strings (docs/05_ATLASSIAN_MATCHING_SPEC.md).
 * Pure string building: no network calls here. The caller runs each query with the
 * viewing user's permissions and de-duplicates results by issue id / page id.
 *
 * TO VERIFY against a live site before relying on it: `text ~` behaviour in JQL and CQL,
 * and the maximum query length accepted by the search endpoints.
 */

export interface JiraScope {
  projectKeys: string[];
  /** Issue type names the admin mapped as investigation/quality types. */
  issueTypes: string[];
  /** Issue keys to exclude, e.g. the issue being viewed and issues already linked to the signal. */
  excludeIssueKeys?: string[];
}

export interface ConfluenceScope {
  spaceKeys: string[];
  /** Optional labels the admin configured, e.g. 8d, fmea, control-plan. */
  labels?: string[];
}

/** Keep each query small; long OR lists are split across several queries. */
export const MAX_CLAUSES_PER_QUERY = 8;

const quote = (s: string) => `"${s.replace(/[\\"]/g, ' ').trim()}"`;
const list = (values: string[]) => values.map(quote).join(', ');
const chunk = <T,>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

/** `text ~ "words"` matches issues/pages containing the words; phrases are escaped first. */
const textClause = (phrase: string) => `text ~ ${quote(escapeSearchPhrase(phrase))}`;

function termGroups(variants: QueryVariants): string[][] {
  // Order matters for recall: curated phrases first, then component names, then single terms.
  // Component names are searched as text, NOT with `component in (...)`: JQL rejects the whole
  // query when a component value does not exist in the project.
  const phrases = [...(variants.partNumbers ?? []), ...variants.conceptPhrases, ...variants.component];
  const groups = [...chunk(phrases, MAX_CLAUSES_PER_QUERY), ...chunk(variants.discriminativeTerms, MAX_CLAUSES_PER_QUERY)];
  return groups.filter((g) => g.length > 0);
}

/** Build JQL queries. Returns [] when the scope is not configured, so nothing is searched by accident. */
export function buildJql(variants: QueryVariants, scope: JiraScope): string[] {
  if (scope.projectKeys.length === 0) return [];
  const filters = [`project in (${list(scope.projectKeys)})`];
  if (scope.issueTypes.length > 0) filters.push(`issuetype in (${list(scope.issueTypes)})`);
  const exclude = (scope.excludeIssueKeys ?? []).filter((k) => /^[A-Z][A-Z0-9_]*-\d+$/.test(k));
  if (exclude.length > 0) filters.push(`key not in (${exclude.join(', ')})`);

  return termGroups(variants).map(
    (group) => `${filters.join(' AND ')} AND (${group.map(textClause).join(' OR ')}) ORDER BY updated DESC`,
  );
}

/** Build CQL queries over admin-selected spaces only. Never searches all spaces. */
export function buildCql(variants: QueryVariants, scope: ConfluenceScope): string[] {
  if (scope.spaceKeys.length === 0) return [];
  const filters = [`space in (${list(scope.spaceKeys)})`, 'type = page'];
  if (scope.labels && scope.labels.length > 0) filters.push(`label in (${list(scope.labels)})`);
  return termGroups(variants).map((group) => `${filters.join(' AND ')} AND (${group.map(textClause).join(' OR ')})`);
}

/**
 * The single automated write FieldSignal makes (docs/06A_JIRA_NATIVE_EXPERIENCE.md, section 2).
 * It runs as the app, so it must contain no titles, issue keys, page names, excerpts or counts.
 */
export const RECURRENCE_COMMENT =
  'FieldSignal recurrence check: possible related history was found for this issue. ' +
  'Open the FieldSignal panel on this issue (Apps button, then FieldSignal) to review what you have access to. ' +
  'This is a retrieval suggestion, not confirmation of the same failure mode.';

/** Guard used by tests and by the comment writer: the comment may not carry identifying detail. */
export function isPermissionSafeComment(text: string): boolean {
  const hasIssueKey = /\b[A-Z][A-Z0-9_]+-\d+\b/.test(text);
  const hasUrl = /https?:\/\//i.test(text);
  const hasCount = /\b\d+\b/.test(text);
  return !hasIssueKey && !hasUrl && !hasCount;
}
