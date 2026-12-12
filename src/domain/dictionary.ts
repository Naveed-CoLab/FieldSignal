import { normalizeText } from './normalize';
import type { ConceptMatch } from './types';

/**
 * Curated symptom dictionary (docs/04_SIGNAL_ENGINE.md, step 2).
 * Maps approved phrases to canonical symptom concepts, only when the required
 * context is present and no exclusion applies. Entries are versioned together.
 */

export interface DictionaryEntry {
  id: string;
  concept: string;
  /** Regex source, matched against normalised text. */
  pattern: string;
  /** Regex source that must also match somewhere in the text, or null. */
  requiredContext: string | null;
  /** Regex sources; if any matches, the entry does not apply. */
  exclusions: string[];
  owner: string;
  rationale: string;
  examples: { text: string; matches: boolean }[];
}

export interface SymptomDictionary {
  version: string;
  entries: DictionaryEntry[];
}

/**
 * Negation guard: a symptom phrase preceded within a few words by a negation
 * ("no loss of assist", "did not cut out") is not treated as the symptom.
 */
const NEGATION_BEFORE =
  /\b(no|not|never|without|didnt|doesnt|isnt|wasnt|cannot|cant|none|unrelated|excluding|excluded|excludes)\b(?:\s+\w+){0,3}\s*$|\b(ruled out|rules out|rule out|rather than|instead of|free of|free from)(?:\s+\w+){0,2}\s*$/;

/** The same idea after the phrase: "loss of assist ruled out", "assist dropout not observed". */
const NEGATION_AFTER = /^\s*(?:\w+\s+){0,3}(ruled out|not observed|not found|not present|was excluded|were excluded|is excluded)\b/;

/** True when the phrase at [index, index + length) is negated or set aside by its surroundings. */
const isNegated = (norm: string, index: number, length: number): boolean =>
  NEGATION_BEFORE.test(norm.slice(0, index)) || NEGATION_AFTER.test(norm.slice(index + length));

const STEERING_ASSIST =String.raw`\b(steering|eps|power steering)\b.*\bassist\w*|\bassist\w*\b.*\b(steering|eps)\b|\bassist\w*\b`;

export const STARTER_DICTIONARY: SymptomDictionary = {
  version: 'dict-0.1.0',
  entries: [
    {
      id: 'steer-assist-interrupt-1',
      concept: 'STEERING_ASSIST_INTERRUPTION',
      pattern: String.raw`\b(cuts? (out|off)|cut(ting)? (out|off)|drop(s|ped|ping)? ?out|dropout|intermittent loss of|loss of|loss|lost|loses|losing|disappear(s|ed)?|interruption|interrupted|goes away|went away)\b`,
      requiredContext: STEERING_ASSIST,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Different phrasings of power-steering assist being interrupted. Requires assist context so "loss of" alone never maps.',
      examples: [
        { text: 'Intermittent loss of steering assist during a low speed turn', matches: true },
        { text: 'Steering assistance cuts out during parking manoeuvre', matches: true },
        { text: 'Intermittent EPS assist loss at low vehicle speed', matches: true },
        { text: 'Loss of coolant after long drive', matches: false },
        { text: 'No loss of assist observed', matches: false },
      ],
    },
    {
      id: 'steer-effort-high-1',
      concept: 'STEERING_EFFORT_HIGH',
      pattern: String.raw`\b(hard to turn|heavy steering|steering (is |was |feels |felt |became |becomes )?(very )?(heavy|stiff)|stiff steering|increased steering effort|high steering effort)\b`,
      requiredContext: null,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Constant high steering effort. Deliberately a different concept from assist interruption.',
      examples: [
        { text: 'Heavy steering at all speeds since new', matches: true },
        { text: 'Steering assistance cuts out during parking', matches: false },
      ],
    },
    {
      id: 'steer-vibration-1',
      concept: 'STEERING_VIBRATION',
      pattern: String.raw`\b(vibrat\w+|shimmy|shak(e|es|ing)|judder\w*)\b`,
      requiredContext: String.raw`\b(steering|wheel|column)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Vibration felt through the steering wheel or column.',
      examples: [{ text: 'Steering wheel vibration at highway speed', matches: true }],
    },
    {
      id: 'brake-pedal-soft-1',
      concept: 'BRAKE_PEDAL_SOFT',
      pattern: String.raw`\b(soft|spongy|sinks?|sinking|long travel|goes to (the )?floor|low pedal)\b`,
      requiredContext: String.raw`\b(brake|pedal)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Soft or sinking brake pedal feel.',
      examples: [{ text: 'Brake pedal feels spongy after cold start', matches: true }],
    },
    {
      id: 'brake-noise-1',
      concept: 'BRAKE_NOISE',
      pattern: String.raw`\b(squeal\w*|squeak\w*|grind\w*|scrap(e|es|ing)|groan\w*)\b`,
      requiredContext: String.raw`\b(brak\w+|caliper|pad|disc|rotor)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Audible brake noise. Rattle/knock/clunk are intentionally not mapped here.',
      examples: [{ text: 'Loud squealing from front brakes when stopping', matches: true }],
    },
    {
      id: 'thermal-overheat-1',
      concept: 'MODULE_OVERHEAT',
      pattern: String.raw`\b(overheat\w*|over heat\w*|gets? (very )?hot|too hot|thermal (issue|shutdown|cutout|event)|hot to (the )?touch)\b`,
      requiredContext: String.raw`\b(module|unit|ecu|controller|inverter|charger)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Electronic module running hot. Symptom similarity only; never a root-cause statement.',
      examples: [{ text: 'Control unit gets hot after 20 minutes', matches: true }],
    },
  ],
};

const regexCache = new Map<string, RegExp>();
const rx = (source: string, flags = ''): RegExp => {
  const key = `${flags}/${source}`;
  let r = regexCache.get(key);
  if (!r) {
    r = new RegExp(source, flags);
    regexCache.set(key, r);
  }
  return r;
};

/**
 * Extract canonical symptom concepts from a complaint.
 * Returns each matched concept once, with the phrase that triggered it.
 */
export function extractConcepts(text: string, dictionary: SymptomDictionary = STARTER_DICTIONARY): ConceptMatch[] {
  const norm = normalizeText(text);
  const found = new Map<string, ConceptMatch>();

  for (const entry of dictionary.entries) {
    if (found.has(entry.concept)) continue;
    if (entry.requiredContext && !rx(entry.requiredContext).test(norm)) continue;
    if (entry.exclusions.some((e) => rx(e).test(norm))) continue;

    const pattern = rx(entry.pattern, 'g');
    pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(norm)) !== null) {
      if (!isNegated(norm, m.index, m[0].length)) {
        found.set(entry.concept, { concept: entry.concept, matchedPhrase: m[0], entryId: entry.id });
        break;
      }
      if (m[0].length === 0) pattern.lastIndex++;
    }
  }
  return [...found.values()];
}

/**
 * Concepts the text explicitly negates or sets aside, for example
 * "no loss of assist observed" or "unrelated to assist interruption".
 */
export function negatedConcepts(text: string, dictionary: SymptomDictionary = STARTER_DICTIONARY): string[] {
  const norm = normalizeText(text);
  const found = new Set<string>();
  for (const entry of dictionary.entries) {
    if (found.has(entry.concept)) continue;
    if (entry.requiredContext && !rx(entry.requiredContext).test(norm)) continue;
    const pattern = rx(entry.pattern, 'g');
    pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(norm)) !== null) {
      if (isNegated(norm, m.index, m[0].length)) {
        found.add(entry.concept);
        break;
      }
      if (m[0].length === 0) pattern.lastIndex++;
    }
  }
  return [...found];
}

/** True when the text negates a symptom that the dictionary would otherwise match. */
export function hasNegatedSymptom(text: string, dictionary: SymptomDictionary = STARTER_DICTIONARY): boolean {
  return negatedConcepts(text, dictionary).length > 0;
}

/**
 * Validate a dictionary against its own examples and reject over-broad entries.
 * Returns a list of problems; empty means the dictionary is acceptable.
 */
export function validateDictionary(dictionary: SymptomDictionary): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const entry of dictionary.entries) {
    if (ids.has(entry.id)) problems.push(`${entry.id}: duplicate entry id`);
    ids.add(entry.id);
    if (!entry.rationale.trim()) problems.push(`${entry.id}: missing rationale`);
    if (!entry.owner.trim()) problems.push(`${entry.id}: missing owner`);
    if (entry.examples.length === 0) problems.push(`${entry.id}: needs at least one test example`);
    try {
      new RegExp(entry.pattern);
      if (entry.requiredContext) new RegExp(entry.requiredContext);
      entry.exclusions.forEach((e) => new RegExp(e));
    } catch {
      problems.push(`${entry.id}: invalid regular expression`);
      continue;
    }
    // Broad-mapping guard: generic phrases must not map without required context.
    if (!entry.requiredContext) {
      for (const generic of ['loss of', 'problem', 'issue', 'not working', 'failure', 'noise']) {
        if (new RegExp(`^(?:${entry.pattern})$`).test(generic)) {
          problems.push(`${entry.id}: maps the generic phrase "${generic}" without required context`);
        }
      }
    }
    const single: SymptomDictionary = { version: dictionary.version, entries: [entry] };
    for (const ex of entry.examples) {
      const got = extractConcepts(ex.text, single).some((c) => c.concept === entry.concept);
      if (got !== ex.matches) {
        problems.push(`${entry.id}: example "${ex.text}" expected ${ex.matches ? 'a match' : 'no match'}`);
      }
    }
  }
  return problems;
}
