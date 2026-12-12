import { describe, expect, it } from 'vitest';
import { buildCql, buildJql, isPermissionSafeComment, MAX_CLAUSES_PER_QUERY, RECURRENCE_COMMENT } from '../src/domain/atlassianQueries';
import type { QueryVariants } from '../src/domain/query';

const variants: QueryVariants = {
  component: ['Electric steering assist', 'EPS unit'],
  conceptPhrases: ['loss of assist', 'assist dropout', 'assist cuts out'],
  discriminativeTerms: ['parking', 'manoeuvre', 'dropout'],
  concepts: ['STEERING_ASSIST_INTERRUPTION'],
};

describe('JQL builder', () => {
  it('limits the search to configured projects and issue types', () => {
    const [first] = buildJql(variants, { projectKeys: ['AUTO'], issueTypes: ['Investigation', 'Bug'] });
    expect(first).toContain('project in ("AUTO")');
    expect(first).toContain('issuetype in ("Investigation", "Bug")');
    expect(first).toContain('text ~ "assist dropout"');
    expect(first).toMatch(/ORDER BY updated DESC$/);
  });

  it('searches component names as text, never with the component field', () => {
    const all = buildJql(variants, { projectKeys: ['AUTO'], issueTypes: [] }).join('\n');
    expect(all).toContain('text ~ "Electric steering assist"');
    expect(all).not.toMatch(/component\s+(in|=)/);
  });

  it('excludes the issue being viewed and ignores malformed keys', () => {
    const [first] = buildJql(variants, { projectKeys: ['AUTO'], issueTypes: [], excludeIssueKeys: ['AUTO-12', 'x) OR 1=1'] });
    expect(first).toContain('key not in (AUTO-12)');
    expect(first).not.toContain('1=1');
  });

  it('returns no query when no project is configured', () => {
    expect(buildJql(variants, { projectKeys: [], issueTypes: [] })).toEqual([]);
  });

  it('splits long term lists into bounded queries', () => {
    const many: QueryVariants = { ...variants, discriminativeTerms: Array.from({ length: 20 }, (_, i) => `term${i}`) };
    const queries = buildJql(many, { projectKeys: ['AUTO'], issueTypes: [] });
    expect(queries.length).toBeGreaterThan(2);
    for (const q of queries) expect(q.split(' OR ').length).toBeLessThanOrEqual(MAX_CLAUSES_PER_QUERY);
  });

  it('neutralises quotes and search operators in terms', () => {
    const hostile: QueryVariants = { ...variants, conceptPhrases: ['assist" OR project = SECRET'], component: [], discriminativeTerms: [] };
    const [q] = buildJql(hostile, { projectKeys: ['AUTO'], issueTypes: [] });
    expect(q).toContain('text ~ "assist OR project = SECRET"');
    expect(q!.match(/"/g)!.length % 2).toBe(0);
  });
});

describe('CQL builder', () => {
  it('searches only admin-selected spaces and pages, with optional labels', () => {
    const [first] = buildCql(variants, { spaceKeys: ['QUAL'], labels: ['8d', 'fmea'] });
    expect(first).toContain('space in ("QUAL")');
    expect(first).toContain('type = page');
    expect(first).toContain('label in ("8d", "fmea")');
  });

  it('never searches when no space is configured', () => {
    expect(buildCql(variants, { spaceKeys: [] })).toEqual([]);
  });
});

describe('recurrence comment', () => {
  it('carries no titles, keys, links or counts', () => {
    expect(isPermissionSafeComment(RECURRENCE_COMMENT)).toBe(true);
    expect(RECURRENCE_COMMENT).toMatch(/not confirmation of the same failure mode/);
  });

  it('the guard rejects comments that leak detail', () => {
    expect(isPermissionSafeComment('See AUTO-41 for the earlier investigation')).toBe(false);
    expect(isPermissionSafeComment('Found 3 related investigations')).toBe(false);
    expect(isPermissionSafeComment('See https://example.atlassian.net/wiki/x')).toBe(false);
  });
});
