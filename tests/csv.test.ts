import { describe, expect, it } from 'vitest';
import { escapeCsvCell, importCsv, parseCsv, parseObservedDate, recordKey } from '../src/domain/csv';

const HEADER = 'source_record_id,source_system,observed_date,complaint_text,component_name,product_family,model_code,model_year';
const row = (id: string, extra = '') =>
  `${id},SYNTHETIC_DEMO,2026-09-02,"Intermittent loss of steering assist during a low speed turn",Electric steering assist,Platform-A,MODEL-X,2025${extra}`;

describe('parseCsv', () => {
  it('handles quotes, embedded commas, escaped quotes, newlines, CRLF and a BOM', () => {
    const text = '﻿a,b\r\n"x, y","say ""hi"""\r\n"line1\nline2",z\r\n';
    expect(parseCsv(text)).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
      ['line1\nline2', 'z'],
    ]);
  });

  it('rejects an unterminated quoted field', () => {
    expect(() => parseCsv('a,b\n"open,c')).toThrow(/Unterminated/);
  });
});

describe('parseObservedDate', () => {
  it('accepts ISO dates and timestamps', () => {
    expect(parseObservedDate('2026-09-02')).toBe('2026-09-02T00:00:00.000Z');
    expect(parseObservedDate('2026-09-02T10:30:00+02:00')).toBe('2026-09-02T08:30:00.000Z');
  });
  it('rejects ambiguous or impossible dates', () => {
    expect(parseObservedDate('03/11/2026')).toBeNull();
    expect(parseObservedDate('2026-02-31')).toBeNull();
    expect(parseObservedDate('yesterday')).toBeNull();
  });
});

describe('importCsv', () => {
  it('imports the CSV contract example rows', () => {
    const report = importCsv(`${HEADER}\n${row('DEMO-001')}\n${row('DEMO-002')}`);
    expect(report.fileError).toBeNull();
    expect(report.accepted).toHaveLength(2);
    expect(report.accepted[0]).toMatchObject({
      sourceRecordId: 'DEMO-001',
      sourceSystem: 'SYNTHETIC_DEMO',
      componentName: 'Electric steering assist',
      modelYear: 2025,
      ungroupedReason: null,
      rowNumber: 1,
    });
  });

  it('rejects the whole file when a required header is missing', () => {
    const report = importCsv('source_record_id,source_system,complaint_text\nA,B,some complaint text here');
    expect(report.fileError).toMatch(/observed_date/);
    expect(report.accepted).toHaveLength(0);
  });

  it('reports invalid rows individually with a reason and suggestion, and never drops them silently', () => {
    const text = [
      HEADER,
      row('OK-1'),
      ',SYNTHETIC_DEMO,2026-09-02,"A valid length complaint text",Comp,,,',
      'BAD-DATE,SYNTHETIC_DEMO,03/11/2026,"A valid length complaint text",Comp,,,',
      'BAD-TEXT,SYNTHETIC_DEMO,2026-09-02,"short",Comp,,,',
      'BAD-YEAR,SYNTHETIC_DEMO,2026-09-02,"A valid length complaint text",Comp,,,1850',
    ].join('\n');
    const report = importCsv(text);
    expect(report.accepted.map((r) => r.sourceRecordId)).toEqual(['OK-1']);
    expect(report.rejected.map((e) => [e.rowNumber, e.field])).toEqual([
      [2, 'source_record_id'],
      [3, 'observed_date'],
      [4, 'complaint_text'],
      [5, 'model_year'],
    ]);
    expect(report.rejected.every((e) => e.reason.length > 0 && e.suggestion.length > 0)).toBe(true);
    expect(report.totalRows).toBe(5);
  });

  it('is idempotent: duplicates within the file and against existing records are not double-counted', () => {
    const text = `${HEADER}\n${row('DEMO-001')}\n${row('DEMO-001')}\n${row('DEMO-002')}`;
    const first = importCsv(text);
    expect(first.accepted).toHaveLength(2);
    expect(first.duplicates).toEqual([{ rowNumber: 2, sourceSystem: 'SYNTHETIC_DEMO', sourceRecordId: 'DEMO-001' }]);

    const existing = new Set(first.accepted.map((r) => recordKey(r.sourceSystem, r.sourceRecordId)));
    const second = importCsv(text, existing);
    expect(second.accepted).toHaveLength(0);
    expect(second.duplicates).toHaveLength(3);
  });

  it('accepts a missing component but marks the record ungrouped', () => {
    const text = `${HEADER}\nNO-COMP,SYNTHETIC_DEMO,2026-09-02,"Steering assist cut out twice while parking",,,,`;
    const report = importCsv(text);
    expect(report.accepted[0]).toMatchObject({ componentName: null, ungroupedReason: 'missing_component' });
  });

  it('reports unknown columns and never maps them', () => {
    const text = `${HEADER},supplier_guess\n${row('DEMO-001', ',ACME')}`;
    const report = importCsv(text);
    expect(report.unknownColumns).toEqual(['supplier_guess']);
    expect(Object.values(report.accepted[0]!)).not.toContain('ACME');
  });

  it('preserves the original narrative exactly', () => {
    const original = 'Steering   ASSIST cuts out — during parking!';
    const report = importCsv(`${HEADER}\nX,S,2026-09-02,"${original}",Comp,,,`);
    expect(report.accepted[0]!.complaintTextOriginal).toBe(original);
  });

  it('enforces row and size limits before importing anything', () => {
    const limits = { maxRows: 1, maxBytes: 10_000, maxColumns: 50, maxFieldChars: 6000 };
    const report = importCsv(`${HEADER}\n${row('A')}\n${row('B')}`, new Set(), limits);
    expect(report.fileError).toMatch(/limit is 1/);
    expect(importCsv('x'.repeat(20), new Set(), { ...limits, maxBytes: 10 }).fileError).toMatch(/bytes/);
  });
});

describe('escapeCsvCell', () => {
  it('neutralises spreadsheet formulas on export', () => {
    expect(escapeCsvCell('=SUM(A1:A9)')).toBe("'=SUM(A1:A9)");
    expect(escapeCsvCell('+1')).toBe("'+1");
    expect(escapeCsvCell('@cmd')).toBe("'@cmd");
    expect(escapeCsvCell('-2')).toBe("'-2");
    expect(escapeCsvCell('plain')).toBe('plain');
    expect(escapeCsvCell('a,"b"')).toBe('"a,""b"""');
  });
});
