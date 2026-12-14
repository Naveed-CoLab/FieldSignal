import React, { useCallback, useEffect, useState } from 'react';
import { call } from './api';
import { Button, ButtonGroup, DynamicTable, FilePicker, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { ImportResult, ImportSummary } from '../app/service';
import { DemoHistorySection } from './DemoHistorySection';
import { DemoPagesSection } from './DemoPagesSection';
import { DemoSetup } from './DemoSetup';
import { formatDate, shortRecordId, SYNTHETIC_NOTICE } from './format';

interface IncompleteRecord {
  id: string;
  sourceRecordId: string;
  observedAt: string;
  text: string;
}

/** Data Import tab: upload a fixed-schema CSV, see exactly what was accepted and rejected. */
export const ImportTab = ({
  onDataChanged,
  onConfigChanged,
  projectKey,
  configVersion = 0,
  dataVersion = 0,
}: {
  onDataChanged: () => void;
  onConfigChanged?: () => void;
  projectKey: string | null | undefined;
  configVersion?: number;
  dataVersion?: number;
}) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [incomplete, setIncomplete] = useState<IncompleteRecord[]>([]);
  const [history, setHistory] = useState<ImportSummary[]>([]);
  const [confirmClear, setConfirmClear] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [inc, hist] = await Promise.all([
        call<IncompleteRecord[]>('listIncompleteRecords'),
        call<ImportSummary[]>('listImports'),
      ]);
      setIncomplete(inc);
      setHistory(hist);
    } catch (e) {
      // The main action reports its own errors; a failed refresh only leaves the lists stale.
    }
  }, []);

  // Also re-read when records were loaded from another tab (the one-click demo setup).
  useEffect(() => {
    void refresh();
  }, [refresh, dataVersion]);

  const run = async (label: string, action: () => Promise<ImportResult>) => {
    setBusy(label);
    setError(null);
    setResult(null);
    try {
      setResult(await action());
      await refresh();
      onDataChanged();
    } catch (e) {
      setError('The import did not complete. Nothing was changed. Try again.');
    }
    setBusy(null);
  };

  const onFiles = async (files: { data: string; name: string; size: number; type: string }[]) => {
    const file = files[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Only .csv files are accepted.');
      return;
    }
    await run('Importing file', () => call<ImportResult>('importCsv', { data: file.data, fileName: file.name }));
  };

  const clear = async () => {
    setBusy('Removing data');
    setError(null);
    try {
      await call('clearData');
      setResult(null);
      setConfirmClear(false);
      await refresh();
      onDataChanged();
    } catch (e) {
      setError('Data could not be removed. Try again.');
    }
    setBusy(null);
  };

  const summary = result?.summary ?? null;

  return (
    <Stack space="space.300">
      <DemoSetup
        projectKey={projectKey}
        onDone={() => {
          onDataChanged();
          onConfigChanged?.();
        }}
      />

      <Stack space="space.100">
        <Heading size="medium">Import complaint records</Heading>
        <Text>
          Upload a UTF-8 CSV with the columns source_record_id, source_system, observed_date and complaint_text. Optional columns:
          component_name, product_family, model_code, model_year, source_category, source_status.
        </Text>
        <FilePicker label="Complaint CSV file" description="One .csv file, up to 5,000 rows. Dates must be ISO format, for example 2026-09-02." onChange={onFiles} />
        <Inline space="space.100" alignBlock="center">
          <Button isDisabled={busy !== null} onClick={() => void run('Loading demo dataset', () => call<ImportResult>('loadDemoComplaints'))}>
            Load synthetic demo dataset
          </Button>
          <Button isDisabled={busy !== null} onClick={() => void run('Loading second demo dataset', () => call<ImportResult>('loadDemoComplaints', { set: 'b' }))}>
            Load second synthetic dataset
          </Button>
          {busy && <Spinner size="small" label={busy} />}
          {busy && <Text>{busy}</Text>}
        </Inline>
      </Stack>

      {error && (
        <SectionMessage appearance="error" title="Import problem">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {result?.fileError && (
        <SectionMessage appearance="error" title="File was not imported">
          <Text>{result.fileError}</Text>
        </SectionMessage>
      )}

      {summary && (
        <Stack space="space.200">
          <SectionMessage appearance={summary.rejectedCount > 0 ? 'warning' : 'success'} title={`Import finished: ${summary.fileName}`}>
            <Text>
              {`${summary.totalRows} rows read. ${summary.acceptedCount} accepted, ${summary.duplicateCount} ${summary.duplicateCount === 1 ? 'duplicate' : 'duplicates'} skipped, ${summary.rejectedCount} rejected.`}
            </Text>
            {summary.ungroupedMissingComponent > 0 && (
              <Text>{`${summary.ungroupedMissingComponent} accepted records have no component and stay ungrouped until someone assigns one.`}</Text>
            )}
            {summary.unknownColumns.length > 0 && <Text>{`Ignored unknown columns: ${summary.unknownColumns.join(', ')}.`}</Text>}
            {summary.synthetic && <Text>{SYNTHETIC_NOTICE}</Text>}
          </SectionMessage>

          {result && result.rejected.length > 0 && (
            <Stack space="space.100">
              <Heading size="small">Rejected rows</Heading>
              <DynamicTable
                label="Rows that were not imported, with the reason"
                head={{
                  cells: [
                    { key: 'row', content: 'Row' },
                    { key: 'field', content: 'Field' },
                    { key: 'reason', content: 'Reason' },
                    { key: 'fix', content: 'How to fix' },
                  ],
                }}
                rows={result.rejected.map((e, i) => ({
                  key: `${e.rowNumber}-${e.field}-${i}`,
                  cells: [
                    { key: 'row', content: <Text>{String(e.rowNumber)}</Text> },
                    { key: 'field', content: <Text>{e.field}</Text> },
                    { key: 'reason', content: <Text>{e.reason}</Text> },
                    { key: 'fix', content: <Text>{e.suggestion}</Text> },
                  ],
                }))}
                rowsPerPage={10}
              />
            </Stack>
          )}

          {result && result.duplicates.length > 0 && (
            <Text>{`Duplicates skipped (already imported or repeated in the file): ${result.duplicates.map((d) => `${d.sourceRecordId} (row ${d.rowNumber})`).slice(0, 20).join(', ')}${result.duplicates.length > 20 ? ' ...' : ''}`}</Text>
          )}
        </Stack>
      )}

      {incomplete.length > 0 && (
        <Stack space="space.100">
          <Heading size="small">{`Records ungrouped because the component is missing (${incomplete.length})`}</Heading>
          <Text>FieldSignal does not guess a component from the complaint text. These records stay out of grouping until a person assigns one.</Text>
          <DynamicTable
            label="Records missing a component"
            head={{
              cells: [
                { key: 'id', content: 'Record' },
                { key: 'date', content: 'Observed' },
                { key: 'text', content: 'Original complaint text' },
              ],
            }}
            rows={incomplete.map((r) => ({
              key: r.id,
              cells: [
                { key: 'id', content: <Text weight="medium">{shortRecordId(r.id)}</Text> },
                { key: 'date', content: <Text>{formatDate(r.observedAt)}</Text> },
                { key: 'text', content: <Text>{r.text}</Text> },
              ],
            }))}
            rowsPerPage={5}
          />
        </Stack>
      )}

      {history.length > 0 && (
        <Stack space="space.100">
          <Heading size="small">Import history</Heading>
          <DynamicTable
            label="Previous imports"
            head={{
              cells: [
                { key: 'when', content: 'Imported' },
                { key: 'file', content: 'File' },
                { key: 'rows', content: 'Rows' },
                { key: 'accepted', content: 'Accepted' },
                { key: 'dup', content: 'Duplicates' },
                { key: 'rej', content: 'Rejected' },
                { key: 'kind', content: 'Data' },
              ],
            }}
            rows={history.map((h) => ({
              key: `${h.importId}-${h.importedAt}`,
              cells: [
                { key: 'when', content: <Text>{h.importedAt.slice(0, 16).replace('T', ' ')}</Text> },
                { key: 'file', content: <Text>{h.fileName}</Text> },
                { key: 'rows', content: <Text>{String(h.totalRows)}</Text> },
                { key: 'accepted', content: <Text>{String(h.acceptedCount)}</Text> },
                { key: 'dup', content: <Text>{String(h.duplicateCount)}</Text> },
                { key: 'rej', content: <Text>{String(h.rejectedCount)}</Text> },
                { key: 'kind', content: h.synthetic ? <Lozenge appearance="moved">Synthetic</Lozenge> : <Lozenge>Customer file</Lozenge> },
              ],
            }))}
            rowsPerPage={5}
          />
        </Stack>
      )}

      <DemoHistorySection projectKey={projectKey} refreshKey={dataVersion} />

      <DemoPagesSection configVersion={configVersion + dataVersion} />

      <Stack space="space.100">
        <Heading size="small">Remove imported data</Heading>
        <Text>Deletes every imported record, suggested signal, review decision and import history entry from this site. Jira issues and Confluence pages are not touched.</Text>
        {confirmClear ? (
          <ButtonGroup label="Confirm removal">
            <Button appearance="danger" isDisabled={busy !== null} onClick={() => void clear()}>Yes, remove all imported data</Button>
            <Button isDisabled={busy !== null} onClick={() => setConfirmClear(false)}>Cancel</Button>
          </ButtonGroup>
        ) : (
          <Inline>
            <Button isDisabled={busy !== null} onClick={() => setConfirmClear(true)}>Remove imported data</Button>
          </Inline>
        )}
      </Stack>
    </Stack>
  );
};
