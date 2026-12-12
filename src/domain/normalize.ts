/**
 * Text normalisation. The original text is never modified; these functions
 * return derived copies only.
 */

/** Small, documented stop-word list. Domain terms and negations are NOT removed. */
export const STOP_WORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'of', 'to', 'in', 'on', 'at', 'and', 'or', 'is', 'was', 'were', 'are', 'be', 'been',
  'it', 'its', 'this', 'that', 'with', 'for', 'from', 'by', 'as', 'my', 'i', 'we', 'our', 'they', 'their',
  'has', 'have', 'had', 'reported', 'customer', 'vehicle', 'issue', 'problem', 'during', 'when', 'while',
  'after', 'then', 'also', 'again', 'there', 'which',
]);

/** Lowercase, Unicode-normalise, replace punctuation with spaces, collapse whitespace. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/'/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Tokens with stop-words removed. Negations ("no", "not", "without") are kept. */
export function tokenize(text: string): string[] {
  return normalizeText(text)
    .split(' ')
    .filter((t) => t.length > 0 && !STOP_WORDS.has(t));
}

/** Word unigrams and bigrams over stop-word-filtered tokens. */
export function wordNgrams(text: string): string[] {
  const t = tokenize(text);
  const bigrams: string[] = [];
  for (let i = 0; i + 1 < t.length; i++) bigrams.push(`${t[i]} ${t[i + 1]}`);
  return [...t, ...bigrams];
}

/** Character n-grams (3 to 5) over the normalised text, to tolerate spelling variation. */
export function charNgrams(text: string): string[] {
  const s = normalizeText(text);
  const out: string[] = [];
  for (let n = 3; n <= 5; n++) {
    for (let i = 0; i + n <= s.length; i++) out.push(s.slice(i, i + n));
  }
  return out;
}

/**
 * Component alias map: canonical name -> accepted aliases.
 * Only admin-reviewed aliases are used; nothing is inferred from narrative text.
 */
export type AliasMap = Readonly<Record<string, readonly string[]>>;

const aliasKey = (s: string) => normalizeText(s);

/** Returns the canonical component name, or the normalised input when no alias applies. */
export function canonicalComponent(name: string, aliases: AliasMap): { canonical: string; viaAlias: boolean } {
  const key = aliasKey(name);
  for (const [canonical, list] of Object.entries(aliases)) {
    if (aliasKey(canonical) === key) return { canonical, viaAlias: false };
    if (list.some((a) => aliasKey(a) === key)) return { canonical, viaAlias: true };
  }
  return { canonical: name.trim(), viaAlias: false };
}
