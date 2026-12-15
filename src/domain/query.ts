import { extractConcepts, STARTER_DICTIONARY, type SymptomDictionary } from './dictionary';
import { tokenize, type AliasMap } from './normalize';
import { tfidfVectors } from './similarity';

/**
 * Query construction for Jira/Confluence history search (docs/05_ATLASSIAN_MATCHING_SPEC.md).
 * Produces several bounded query variants; the caller turns them into JQL/CQL.
 * Never includes a guessed supplier, part number or product.
 */

/** Curated phrase variants per concept, used to bridge customer and engineering vocabulary. */
export const CONCEPT_PHRASES: Readonly<Record<string, readonly string[]>> = {
  STEERING_ASSIST_INTERRUPTION: ['loss of assist', 'assist dropout', 'assist interruption', 'assist cuts out', 'intermittent assist', 'EPS assist loss'],
  STEERING_EFFORT_HIGH: ['heavy steering', 'high steering effort', 'stiff steering'],
  STEERING_VIBRATION: ['steering vibration', 'steering shimmy', 'steering wheel shake'],
  BRAKE_PEDAL_SOFT: ['soft brake pedal', 'spongy pedal', 'long pedal travel'],
  BRAKE_NOISE: ['brake squeal', 'brake noise', 'brake grinding'],
  MODULE_OVERHEAT: ['overheating', 'thermal shutdown', 'thermal event', 'over temperature'],
};

/** Generic words that must not drive a search. */
const SEARCH_STOP = new Set(['issue', 'problem', 'vehicle', 'customer', 'reported', 'complaint', 'car', 'driver', 'noticed', 'happened']);

export interface QueryVariants {
  component: string[];
  conceptPhrases: string[];
  discriminativeTerms: string[];
  concepts: string[];
  /** Part numbers supplied on the records; searched as exact phrases, first. */
  partNumbers?: string[];
}

const MAX_TERMS = 10;
const MAX_PHRASES = 12;

/**
 * Build query variants from the texts that define a signal (member complaints)
 * or from a Jira issue (summary + description).
 */
export function buildQueryVariants(
  texts: string[],
  component: string | null,
  aliases: AliasMap = {},
  backgroundTexts: string[] = [],
  dictionary: SymptomDictionary = STARTER_DICTIONARY,
): QueryVariants {
  const concepts = [...new Set(texts.flatMap((t) => extractConcepts(t, dictionary).map((c) => c.concept)))].sort();
  const conceptPhrases = [...new Set(concepts.flatMap((c) => CONCEPT_PHRASES[c] ?? []))].slice(0, MAX_PHRASES);

  // Discriminative terms: highest mean TF-IDF across the signal texts, against a background corpus.
  const docs = [...texts, ...backgroundTexts].map((t) => tokenize(t).filter((w) => !SEARCH_STOP.has(w) && w.length > 2));
  const vectors = tfidfVectors(docs).slice(0, texts.length);
  const totals = new Map<string, number>();
  for (const v of vectors) for (const [term, w] of v) totals.set(term, (totals.get(term) ?? 0) + w);
  const discriminativeTerms = [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_TERMS)
    .map(([term]) => term);

  const componentTerms = component === null ? [] : [component, ...(aliases[component] ?? [])];
  return { component: [...new Set(componentTerms)], conceptPhrases, discriminativeTerms, concepts, partNumbers: [] };
}

/** Escape a phrase for use inside a quoted JQL/CQL text search. */
export function escapeSearchPhrase(phrase: string): string {
  return phrase.replace(/[\\"]/g, ' ').replace(/[+\-&|!(){}\[\]^~*?:/]/g, ' ').replace(/\s+/g, ' ').trim();
}
