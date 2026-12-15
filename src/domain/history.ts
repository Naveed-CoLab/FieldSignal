import type { Closure } from './closure';
import { STARTER_DICTIONARY, type SymptomDictionary } from './dictionary';
import { normalizeText, type AliasMap } from './normalize';
import {
  componentMatch,
  dateContext,
  productMatch,
  rankCandidates,
  type EvidenceTier,
  type FeatureValues,
  type RankedCandidate,
} from './ranking';
import { buildCorpus, FEATURE_WEIGHTS, pairFeatures } from './similarity';
import type { SourceRecord, SuggestedGroup } from './types';

/**
 * Ranking of retrieved Jira issues and Confluence pages against a signal or a Jira issue
 * (docs/05_ATLASSIAN_MATCHING_SPEC.md). Search does the recall; this module orders and explains.
 * A result is a retrieval candidate, never confirmation of the same failure mode.
 */

export interface HistoryCandidate {
  source: 'jira' | 'confluence';
  /** Jira issue key or Confluence page id. */
  id: string;
  title: string;
  /** Site-relative path, e.g. /browse/KAN-12 or /wiki/spaces/Q/pages/1/Title. */
  path: string;
  /** Text used for matching: summary and description, or title and excerpt. */
  text: string;
  /** Structured component names. null when the field does not exist for this item. */
  components: string[] | null;
  labels: string[];
  /** Jira issue type name; null for pages. */
  typeName: string | null;
  status: string | null;
  /** ISO timestamp of the last update; null when unknown. */
  date: string | null;
  /** Confluence space name or Jira project key, for display. */
  container: string | null;
  /** Numeric Jira issue id or Confluence page id, used to look the item up in Teamwork Graph. */
  graphId?: string;
  /** When a Jira work item was closed, if that is recorded. Absent or null for open items and for pages. */
  closure?: Closure | null;
}

/** True for content FieldSignal created as synthetic demonstration history (label or title prefix). */
export const isSyntheticItem = (item: Pick<HistoryCandidate, 'labels' | 'title'>): boolean =>
  item.labels.includes('fieldsignal-demo') || item.title.toUpperCase().startsWith('SYNTHETIC DEMO');

export interface HistoryQuery {
  /** Member complaint texts of a signal, or a Jira issue's summary and description. */
  texts: string[];
  /** Canonical component, or null when unknown. Never guessed. */
  component: string | null;
  aliases: AliasMap;
  /** Product identifiers supplied on the records (family, model code). Empty when none. */
  productTerms: string[];
  /** Part numbers supplied on the records. Empty or absent when none. */
  partNumbers?: string[];
  windowStart: string;
  windowEnd: string;
  /** Jira issue types the admin mapped as investigation types. Empty means "not configured". */
  relevantIssueTypes: string[];
}

export interface ComponentEvidence {
  tier: EvidenceTier;
  relation: 'exact' | 'alias' | 'mismatch';
  /** The value that matched, as found on the item. */
  matchedValue: string | null;
}

export interface HistoryResult extends RankedCandidate<HistoryCandidate> {
  sharedConcepts: string[];
  componentEvidence: ComponentEvidence | null;
  documentType: string | null;
  /** Short human-readable reasons, shown under the result. */
  reasons: string[];
}

/** Confluence labels the admin can use to mark document types. */
export const DOCUMENT_TYPE_LABELS: Readonly<Record<string, string>> = {
  '8d': '8D',
  fmea: 'FMEA',
  dfmea: 'FMEA',
  pfmea: 'FMEA',
  'control-plan': 'CONTROL_PLAN',
  'test-report': 'TEST_REPORT',
  investigation: 'INVESTIGATION',
};

const QUERY_ID = '__query__';
const labelToName = (label: string) => normalizeText(label.replace(/[-_]+/g, ' '));
const readable = (concept: string) => concept.toLowerCase().split('_').join(' ');

/** Where the component evidence for a candidate comes from, in order of trust. */
export function findComponentEvidence(
  candidate: HistoryCandidate,
  component: string | null,
  aliases: AliasMap,
): ComponentEvidence | null {
  if (component === null) return null;
  const canonical = normalizeText(component);
  const aliasNames = (aliases[component] ?? []).map(normalizeText);

  // 1. Structured components field (most trusted).
  if (candidate.components !== null && candidate.components.length > 0) {
    for (const c of candidate.components) {
      if (normalizeText(c) === canonical) return { tier: 'structured_field', relation: 'exact', matchedValue: c };
    }
    for (const c of candidate.components) {
      if (aliasNames.includes(normalizeText(c))) return { tier: 'structured_field', relation: 'alias', matchedValue: c };
    }
    // The field is filled in and names something else: a known mismatch.
    return { tier: 'structured_field', relation: 'mismatch', matchedValue: candidate.components.join(', ') };
  }

  // 2. Labels: an exact name on any label beats an alias on an earlier one.
  const exactLabel = candidate.labels.find((label) => labelToName(label) === canonical);
  if (exactLabel) return { tier: 'label', relation: 'exact', matchedValue: exactLabel };
  const aliasLabel = candidate.labels.find((label) => aliasNames.includes(labelToName(label)));
  if (aliasLabel) return { tier: 'label', relation: 'alias', matchedValue: aliasLabel };

  // 3. Explicit mention in the text (weak evidence, shown as "mentioned in text").
  const text = ` ${normalizeText(candidate.text)} `;
  if (text.includes(` ${canonical} `)) return { tier: 'description', relation: 'exact', matchedValue: component };
  for (const alias of aliases[component] ?? []) {
    if (text.includes(` ${normalizeText(alias)} `)) return { tier: 'description', relation: 'alias', matchedValue: alias };
  }

  // Nothing to go on: unavailable, not a mismatch.
  return null;
}

function documentTypeOf(candidate: HistoryCandidate): string | null {
  if (candidate.source === 'jira') return candidate.typeName;
  for (const label of candidate.labels) {
    const type = DOCUMENT_TYPE_LABELS[label.toLowerCase()];
    if (type) return type;
  }
  return null;
}

/**
 * Rank retrieved candidates against a query.
 * Missing metadata is unavailable (excluded from the score), never zero.
 */
export function rankHistory(
  query: HistoryQuery,
  candidates: HistoryCandidate[],
  dictionary: SymptomDictionary = STARTER_DICTIONARY,
): HistoryResult[] {
  if (candidates.length === 0) return [];
  const key = (c: HistoryCandidate) => `${c.source}:${c.id}`;
  const corpus = buildCorpus(
    [{ id: QUERY_ID, text: query.texts.join('. ') }, ...candidates.map((c) => ({ id: key(c), text: c.text }))],
    dictionary,
  );

  const productTerms = query.productTerms.map(normalizeText).filter((t) => t.length >= 3);
  const prepared = candidates.map((candidate) => {
    const pair = pairFeatures(corpus, QUERY_ID, key(candidate));
    const hasText = normalizeText(candidate.text).length > 0;
    const evidence = findComponentEvidence(candidate, query.component, query.aliases);
    const docType = documentTypeOf(candidate);

    const text = ` ${normalizeText(candidate.text)} `;
    const productHit = productTerms.find((t) => text.includes(` ${t} `)) ?? null;
    const partHit = (query.partNumbers ?? []).find((p) => normalizeText(p).length >= 3 && text.includes(` ${normalizeText(p)} `)) ?? null;

    let documentType: number | null = null;
    if (candidate.source === 'jira') {
      if (query.relevantIssueTypes.length > 0 && candidate.typeName) {
        documentType = query.relevantIssueTypes.some((t) => t.toLowerCase() === candidate.typeName!.toLowerCase()) ? 1 : 0;
      }
    } else if (docType) {
      documentType = docType === '8D' || docType === 'FMEA' || docType === 'INVESTIGATION' ? 1 : 0.5;
    }

    // Text relevance asks "does this document cover the symptom we are looking for?".
    // A long report legitimately mentions several symptoms, so the concept part measures how much
    // of the QUERY's concepts the document covers (containment), not symmetric overlap.
    const queryConcepts = corpus.concepts[0]!;
    const textRelevance =
      queryConcepts.size > 0
        ? (FEATURE_WEIGHTS.concept * (pair.sharedConcepts.length / queryConcepts.size) +
            FEATURE_WEIGHTS.word * pair.wordSimilarity +
            FEATURE_WEIGHTS.char * pair.charSimilarity) *
          pair.contextCompatibility
        : pair.composite;

    const features: FeatureValues = {
      text: hasText ? Math.round(textRelevance * 1000) / 1000 : null,
      component: evidence ? componentMatch(evidence.tier, evidence.relation) : null,
      // Only a weak text mention is possible until a product field is configured.
      product: productHit || partHit ? productMatch('description', 'exact') : null,
      date: dateContext(candidate.date, query.windowStart, query.windowEnd),
      documentType,
    };

    const reasons: string[] = [];
    if (pair.sharedConcepts.length > 0) reasons.push(`Same symptom concept: ${pair.sharedConcepts.map(readable).join(', ')}.`);
    else if (hasText && textRelevance >= 0.15) reasons.push('Similar wording, but no shared symptom concept from the dictionary.');
    if (pair.contextCompatibility === 0) reasons.push('The text explicitly sets this symptom aside or reports it as not observed.');
    if (evidence) {
      const where =
        evidence.tier === 'structured_field' ? 'in the components field' : evidence.tier === 'label' ? 'as a label' : 'mentioned in text';
      if (evidence.relation === 'mismatch') reasons.push(`Different component in the components field (${evidence.matchedValue}).`);
      else reasons.push(`Component ${evidence.relation === 'alias' ? 'alias ' : ''}"${evidence.matchedValue}" ${where}.`);
    }
    if (partHit) reasons.push(`Part number "${partHit}" mentioned in text.`);
    if (productHit) reasons.push(`Product "${productHit}" mentioned in text.`);
    if (features.date === 1) reasons.push('Updated within the signal window.');
    else if (features.date === 0.5) reasons.push('Updated within a year of the signal window.');
    else if (features.date === 0.2) reasons.push('Older than a year; may still hold relevant learning.');
    if (candidate.source === 'confluence' && docType) reasons.push(`Document type from label: ${docType}.`);

    // A component or product that is only mentioned in text is weak supporting evidence:
    // it may raise a result but must never rank it below having no evidence at all.
    const weakPositive: ('component' | 'product')[] = [];
    if (evidence && evidence.relation !== 'mismatch' && evidence.tier !== 'structured_field' && evidence.tier !== 'label') weakPositive.push('component');
    if (productHit || partHit) weakPositive.push('product');

    return { candidate, features, weakPositive, sharedConcepts: pair.sharedConcepts, evidence, docType, reasons };
  });

  const ranked = rankCandidates(prepared.map((p) => ({ item: p.candidate, features: p.features, weakPositive: p.weakPositive })));
  const byKey = new Map(prepared.map((p) => [key(p.candidate), p]));
  return ranked.map((r) => {
    const p = byKey.get(key(r.item))!;
    return { ...r, sharedConcepts: p.sharedConcepts, componentEvidence: p.evidence, documentType: p.docType, reasons: p.reasons };
  });
}

export interface RelatedSignal {
  id: string;
  component: string;
  concepts: string[];
  recordCount: number;
  firstObservedAt: string;
  lastObservedAt: string;
  triagePriority: string;
  sharedConcepts: string[];
  /** Whether the issue's component matches the signal's component; null when the issue has none. */
  componentMatches: boolean | null;
  score: number;
  reason: string;
}

/** Minimum wording similarity for a signal with no shared concept to be listed. */
const LEXICAL_FLOOR = 0.3;

/**
 * Candidate signals that may relate to a Jira issue.
 * A signal is listed when it shares a curated symptom concept with the issue text, or its
 * wording is clearly similar. A known component mismatch removes it.
 */
export function relatedSignals(
  issueTexts: string[],
  issueComponents: string[],
  groups: SuggestedGroup[],
  recordsById: ReadonlyMap<string, SourceRecord>,
  aliases: AliasMap,
  dictionary: SymptomDictionary = STARTER_DICTIONARY,
): RelatedSignal[] {
  const issueText = issueTexts.join('. ');
  if (normalizeText(issueText).length === 0) return [];
  const out: RelatedSignal[] = [];

  for (const group of groups) {
    const memberText = group.memberIds
      .map((id) => recordsById.get(id)?.complaintTextOriginal ?? '')
      .filter((t) => t !== '')
      .join('. ');
    if (memberText === '') continue;

    const corpus = buildCorpus([{ id: 'issue', text: issueText }, { id: 'signal', text: memberText }], dictionary);
    const pair = pairFeatures(corpus, 'issue', 'signal');

    let componentMatches: boolean | null = null;
    if (issueComponents.length > 0) {
      const names = [group.component, ...(aliases[group.component] ?? [])].map(normalizeText);
      componentMatches = issueComponents.some((c) => names.includes(normalizeText(c)));
    }
    if (componentMatches === false) continue;
    if (pair.sharedConcepts.length === 0 && pair.composite < LEXICAL_FLOOR) continue;

    const reason =
      pair.sharedConcepts.length > 0
        ? `Shares the symptom concept ${pair.sharedConcepts.map(readable).join(', ')} with ${group.memberIds.length} complaint records.`
        : `Wording is similar to ${group.memberIds.length} complaint records (no shared dictionary concept).`;
    out.push({
      id: group.id,
      component: group.component,
      concepts: group.concepts,
      recordCount: group.memberIds.length,
      firstObservedAt: group.firstObservedAt,
      lastObservedAt: group.lastObservedAt,
      triagePriority: group.triage.priority,
      sharedConcepts: pair.sharedConcepts,
      componentMatches,
      score: pair.composite,
      reason,
    });
  }
  return out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

/** Plain text from an Atlassian Document Format value (Jira v3 descriptions). */
export function adfToText(node: unknown): string {
  if (node === null || node === undefined) return '';
  if (typeof node === 'string') return node;
  if (typeof node !== 'object') return '';
  const n = node as { type?: string; text?: string; content?: unknown[] };
  if (n.type === 'text' && typeof n.text === 'string') return n.text;
  if (n.type === 'hardBreak') return '\n';
  if (!Array.isArray(n.content)) return '';
  const inner = n.content.map(adfToText).join(n.type === 'doc' || n.type === 'bulletList' || n.type === 'orderedList' ? '\n' : '');
  const block = n.type === 'paragraph' || n.type === 'heading' || n.type === 'listItem' || n.type === 'blockquote';
  return block ? `${inner}\n` : inner;
}

/** Remove Confluence search highlight markers and collapse whitespace. */
export const cleanExcerpt = (excerpt: string): string =>
  excerpt.replace(/@@@(end)?hl@@@/g, '').replace(/&hellip;|…/g, ' ').replace(/\s+/g, ' ').trim();
