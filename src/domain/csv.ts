import type { ImportReport, RowError, SourceRecord } from './types';

/**
 * CSV contract: docs/03_CSV_DATA_CONTRACT.md
 * UTF-8, header row, comma delimiter, quoted fields supported.
 */

export const REQUIRED_HEADERS = [
  'source_record_id',
  'source_system',
  'observed_date',
  'complaint_text',
] as const;

export const OPTIONAL_HEADERS = [
  'component_name',
  'product_family',
  'model_code',
  'part_number',
  'model_year',
  'source_category',
  'source_status',
] as const;

const KNOWN_HEADERS = new Set<string>([...REQUIRED_HEADERS, ...OPTIONAL_HEADERS]);
const PART_NUMBER_MAX = 60;

export interface ImportLimits {
  maxRows: number;
  maxBytes: number;
  maxColumns: number;
  maxFieldChars: number;
}

/** Conservative defaults; replace with values measured against Forge limits. */
export const DEFAULT_LIMITS: ImportLimits = {
  maxRows: 5000,
  maxBytes: 2 * 1024 * 1024,
  maxColumns: 50,
  maxFieldChars: 6000,
};

const TEXT_MIN = 10;
const TEXT_MAX = 5000;
const MODEL_YEAR_MIN = 1980;

/**
 * Parse RFC 4180 style CSV into rows of fields.
 * Handles quoted fields, escaped quotes (""), embedded commas and newlines, CRLF and a BOM.
 * Throws on an unterminated quoted field.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  for (; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw new Error('Unterminated quoted field');
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop fully empty lines (for example a trailing newline).
  return rows.filter((r) => !(r.length === 1 && r[0]!.trim() === ''));
}

/** Parse an ISO date or timestamp. Returns null when not parseable. */
export function parseObservedDate(value: string): string | null {
  const v = value.trim();
  // Accept YYYY-MM-DD or a full ISO 8601 timestamp; reject ambiguous formats such as 03/04/2026.
  if (!/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(v)) return null;
  const iso = v.length === 10 ? `${v}T00:00:00Z` : v.replace(' ', 'T');
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  // Reject impossible calendar dates that Date would roll over (e.g. 2026-02-31).
  const [y, m, day] = v.slice(0, 10).split('-').map(Number);
  const check = new Date(Date.UTC(y!, m! - 1, day!));
  if (check.getUTCMonth() !== m! - 1 || check.getUTCDate() !== day!) return null;
  return d.toISOString();
}

const emptyToNull = (v: string | undefined): string | null => {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
};

export const recordKey = (sourceSystem: string, sourceRecordId: string): string =>
  `${sourceSystem}\u0000${sourceRecordId}`;

/**
 * Validate and convert a CSV file into source records.
 * - Missing required headers reject the whole file.
 * - Invalid rows are reported individually and never silently dropped.
 * - Duplicate (source_system, source_record_id) rows are reported and skipped (idempotent re-import).
 * - Missing component is accepted but marked ungrouped.
 * - Unknown columns are reported and ignored, never mapped.
 */
export function importCsv(
  text: string,
  existingKeys: ReadonlySet<string> = new Set(),
  limits: ImportLimits = DEFAULT_LIMITS,
  now: Date = new Date(),
): ImportReport {
  const empty: ImportReport = {
    accepted: [],
    rejected: [],
    duplicates: [],
    unknownColumns: [],
    totalRows: 0,
    fileError: null,
  };

  const bytes = new TextEncoder().encode(text).length;
  if (bytes > limits.maxBytes) {
    return { ...empty, fileError: `File is ${bytes} bytes; the limit is ${limits.maxBytes} bytes.` };
  }

  let rows: string[][];
  try {
    rows = parseCsv(text);
  } catch (e) {
    return { ...empty, fileError: `File could not be parsed as CSV: ${(e as Error).message}.` };
  }
  if (rows.length === 0) return { ...empty, fileError: 'File is empty.' };

  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  if (header.length > limits.maxColumns) {
    return { ...empty, fileError: `File has ${header.length} columns; the limit is ${limits.maxColumns}.` };
  }
  const missing = REQUIRED_HEADERS.filter((h) => !header.includes(h));
  if (missing.length > 0) {
    return { ...empty, fileError: `Missing required column(s): ${missing.join(', ')}.` };
  }
  const repeated = header.filter((h, idx) => h !== '' && header.indexOf(h) !== idx);
  if (repeated.length > 0) {
    return { ...empty, fileError: `Column name(s) appear more than once: ${[...new Set(repeated)].join(', ')}.` };
  }

  const dataRows = rows.slice(1);
  if (dataRows.length > limits.maxRows) {
    return { ...empty, fileError: `File has ${dataRows.length} rows; the limit is ${limits.maxRows}.` };
  }

  const col = (name: string) => header.indexOf(name);
  const unknownColumns = header.filter((h) => h !== '' && !KNOWN_HEADERS.has(h));
  const report: ImportReport = { ...empty, unknownColumns, totalRows: dataRows.length };
  const seen = new Set<string>();
  const maxYear = now.getUTCFullYear() + 2;

  dataRows.forEach((cells, idx) => {
    const rowNumber = idx + 1;
    const get = (name: string) => (col(name) >= 0 ? cells[col(name)] : undefined);
    const errors: RowError[] = [];
    const fail = (field: string, reason: string, suggestion: string) =>
      errors.push({ rowNumber, field, reason, suggestion });

    if (cells.some((c) => c.length > limits.maxFieldChars)) {
      fail('(row)', `A field is longer than ${limits.maxFieldChars} characters.`, 'Shorten the field or split the record.');
    }

    const sourceRecordId = (get('source_record_id') ?? '').trim();
    if (sourceRecordId === '') fail('source_record_id', 'Value is empty.', 'Provide the stable record ID from the source system.');

    const sourceSystem = (get('source_system') ?? '').trim();
    if (sourceSystem === '') fail('source_system', 'Value is empty.', 'Provide the source system name, for example CUSTOMER_EXPORT.');

    const dateRaw = (get('observed_date') ?? '').trim();
    const observedAt = dateRaw === '' ? null : parseObservedDate(dateRaw);
    if (dateRaw === '') fail('observed_date', 'Value is empty.', 'Provide an ISO date such as 2026-09-02.');
    else if (observedAt === null) fail('observed_date', `"${dateRaw}" is not an ISO date or timestamp.`, 'Use YYYY-MM-DD or an ISO 8601 timestamp.');

    const text = (get('complaint_text') ?? '').trim();
    if (text.length < TEXT_MIN) fail('complaint_text', `Text has ${text.length} characters; the minimum is ${TEXT_MIN}.`, 'Provide the full complaint narrative.');
    else if (text.length > TEXT_MAX) fail('complaint_text', `Text has ${text.length} characters; the maximum is ${TEXT_MAX}.`, 'Shorten the narrative.');

    let modelYear: number | null = null;
    const yearRaw = emptyToNull(get('model_year'));
    if (yearRaw !== null) {
      const n = Number(yearRaw);
      if (!Number.isInteger(n) || n < MODEL_YEAR_MIN || n > maxYear) {
        fail('model_year', `"${yearRaw}" is not a plausible model year.`, `Use a four-digit year between ${MODEL_YEAR_MIN} and ${maxYear}, or leave it empty.`);
      } else {
        modelYear = n;
      }
    }

    const partNumber = emptyToNull(get('part_number'));
    if (partNumber !== null && partNumber.length > PART_NUMBER_MAX) {
      fail('part_number', `Part number has ${partNumber.length} characters; the maximum is ${PART_NUMBER_MAX}.`, 'Use the part number only, without a description.');
    }

    if (errors.length > 0) {
      report.rejected.push(...errors);
      return;
    }

    const key = recordKey(sourceSystem, sourceRecordId);
    if (seen.has(key) || existingKeys.has(key)) {
      report.duplicates.push({ rowNumber, sourceSystem, sourceRecordId });
      return;
    }
    seen.add(key);

    const componentName = emptyToNull(get('component_name'));
    const record: SourceRecord = {
      sourceRecordId,
      sourceSystem,
      observedAt: observedAt!,
      observedDateOriginal: dateRaw,
      complaintTextOriginal: text,
      componentName,
      productFamily: emptyToNull(get('product_family')),
      modelCode: emptyToNull(get('model_code')),
      partNumber: partNumber,
      modelYear,
      sourceCategory: emptyToNull(get('source_category')),
      sourceStatus: emptyToNull(get('source_status')),
      ungroupedReason: componentName === null ? 'missing_component' : null,
      rowNumber,
    };
    report.accepted.push(record);
  });

  return report;
}

/**
 * Escape a cell for CSV export so spreadsheet apps do not run it as a formula.
 * Cells starting with = + - @ tab or carriage return are prefixed with a single quote.
 */
export function escapeCsvCell(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}
