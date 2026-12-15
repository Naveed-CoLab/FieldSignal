/**
 * Shared domain types. Nothing in src/domain may import from Forge:
 * the domain is pure, deterministic and testable without a tenant.
 */

/** One imported complaint record. Original values are never overwritten. */
export interface SourceRecord {
  /** Stable within sourceSystem. Dedup key is (sourceSystem, sourceRecordId). */
  sourceRecordId: string;
  sourceSystem: string;
  /** Normalised UTC ISO timestamp. */
  observedAt: string;
  /** Date exactly as supplied in the file. */
  observedDateOriginal: string;
  complaintTextOriginal: string;
  /** As supplied; null means unknown, never "guessed". */
  componentName: string | null;
  productFamily: string | null;
  modelCode: string | null;
  /** Optional part number, as supplied. Pairs that share one get a small, explained boost. */
  partNumber?: string | null;
  modelYear: number | null;
  sourceCategory: string | null;
  sourceStatus: string | null;
  /** Set when the record cannot be grouped automatically. */
  ungroupedReason: 'missing_component' | null;
  /** 1-based data row number in the uploaded file (header is row 0). */
  rowNumber: number;
}

export interface RowError {
  rowNumber: number;
  field: string;
  reason: string;
  /** A concrete suggestion the user can act on. */
  suggestion: string;
}

export interface ImportReport {
  accepted: SourceRecord[];
  rejected: RowError[];
  /** Rows whose (sourceSystem, sourceRecordId) repeated an earlier row or an existing record. */
  duplicates: { rowNumber: number; sourceSystem: string; sourceRecordId: string }[];
  unknownColumns: string[];
  totalRows: number;
  /** File-level problem; when set nothing was imported. */
  fileError: string | null;
}

export interface ConceptMatch {
  concept: string;
  /** The phrase in the normalised text that triggered the mapping. */
  matchedPhrase: string;
  /** Dictionary entry id, for the explanation and audit. */
  entryId: string;
}

export interface PairFeatures {
  a: string;
  b: string;
  conceptMatch: number;
  wordSimilarity: number;
  charSimilarity: number;
  /** 0 when polarity/negation conflict, otherwise 1. */
  contextCompatibility: number;
  composite: number;
  sharedConcepts: string[];
  /** True when no curated concept applied to either record. */
  lexicalFallback: boolean;
  /** True when both records carry the same part number; the composite includes PART_NUMBER_BONUS. */
  samePartNumber?: boolean;
}

export type TriagePriority = 'P1' | 'P2' | 'P3' | 'INSUFFICIENT_EVIDENCE';

export interface TriageResult {
  priority: TriagePriority;
  /** Human-readable rule that fired, shown verbatim in the UI. */
  rule: string;
}

export interface SuggestedGroup {
  /** Deterministic id derived from member ids. */
  id: string;
  component: string;
  memberIds: string[];
  /** Records linked only by borderline pairs; shown as "possible related record". */
  borderlineIds: string[];
  pairs: PairFeatures[];
  concepts: string[];
  firstObservedAt: string;
  lastObservedAt: string;
  strongestPair: number;
  weakestPair: number;
  /** True when some member pairs fall below the cohesion floor. */
  lowCohesion: boolean;
  triage: TriageResult;
  explanation: string;
  versions: EngineVersions;
}

export interface EngineVersions {
  engine: string;
  dictionary: string;
  threshold: number;
  thresholdSource: 'calibrated' | 'default_uncalibrated';
}
