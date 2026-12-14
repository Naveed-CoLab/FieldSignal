import React, { useCallback, useEffect, useState } from 'react';
import { call } from './api';
import { Box, Button, DynamicTable, EmptyState, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { SignalListItem } from '../app/service';
import { CANDIDATE_CAVEAT, conceptLabel, formatDate, stateAppearance, stateLabel, SYNTHETIC_NOTICE, triageAppearance, triageLabel } from './format';
import { DemoSetup } from './DemoSetup';
import { SignalDetailView } from './SignalDetail';

interface SignalList {
  signals: SignalListItem[];
  recordCount: number;
  syntheticOnly: boolean;
  syntheticCount: number;
}

/** Quality Signals tab: suggested groups of records, each opening an evidence view. */
export const SignalsTab = ({ refreshKey, siteUrl, projectKey, onDemoSetup }: { refreshKey: number; siteUrl: string; projectKey: string | null; onDemoSetup?: () => void }) => {
  const [list, setList] = useState<SignalList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setList(await call<SignalList>('listSignals'));
    } catch (e) {
      setError('Signals could not be loaded. Try again.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (selectedId) {
    return (
      <SignalDetailView
        id={selectedId}
        siteUrl={siteUrl}
        projectKey={projectKey}
        onBack={() => {
          setSelectedId(null);
          void load();
        }}
      />
    );
  }

  if (error) {
    return (
      <SectionMessage appearance="error" title="Something went wrong">
        <Text>{error}</Text>
        <Button onClick={() => void load()}>Retry</Button>
      </SectionMessage>
    );
  }
  if (!list) return <Spinner size="large" label="Loading signals" />;

  if (list.recordCount === 0) {
    return (
      <Stack space="space.300">
        <EmptyState
          header="No complaint records yet"
          description="Import a complaint CSV from the Data Import tab, or set up the demo workspace below. Suggested signals appear here."
        />
        <DemoSetup projectKey={projectKey} onDone={() => (onDemoSetup ? onDemoSetup() : void load())} />
      </Stack>
    );
  }

  const head = {
    cells: [
      { key: 'id', content: 'Signal' },
      { key: 'component', content: 'Component' },
      { key: 'symptom', content: 'Shared symptom' },
      { key: 'records', content: 'Records' },
      { key: 'window', content: 'First / last observed' },
      { key: 'triage', content: 'Triage priority' },
      { key: 'state', content: 'Review state' },
      { key: 'open', content: '' },
    ],
  };

  const rows = list.signals.map((s) => ({
    key: s.id,
    cells: [
      { key: 'id', content: <Text weight="medium">{s.id}</Text> },
      { key: 'component', content: <Text>{s.component}</Text> },
      {
        key: 'symptom',
        content:
          <Text>{s.concepts.length > 0 ? s.concepts.map(conceptLabel).join(', ') : 'Similar wording only'}</Text>,
      },
      { key: 'records', content: <Text>{String(s.recordCount)}</Text> },
      { key: 'window', content: <Text>{`${formatDate(s.firstObservedAt)} to ${formatDate(s.lastObservedAt)}`}</Text> },
      { key: 'triage', content: <Lozenge appearance={triageAppearance(s.triagePriority)}>{triageLabel(s.triagePriority)}</Lozenge> },
      {
        key: 'state',
        content: (
          <Stack space="space.050">
            <Inline space="space.050" alignBlock="center" shouldWrap>
              <Lozenge appearance={stateAppearance(s.state)}>{stateLabel(s.state)}</Lozenge>
              {s.investigationKeys.length > 0 && <Text>{s.investigationKeys.join(', ')}</Text>}
            </Inline>
            {s.reportedAgainAfterClosure > 0 && <Lozenge appearance="removed">Reported again</Lozenge>}
          </Stack>
        ),
      },
      {
        key: 'open',
        content: (
          <Button appearance="subtle" onClick={() => setSelectedId(s.id)}>
            View evidence
          </Button>
        ),
      },
    ],
  }));

  return (
    <Stack space="space.200">
      {list.syntheticOnly && (
        <SectionMessage appearance="warning" title="Synthetic demo data">
          <Text>{SYNTHETIC_NOTICE}</Text>
        </SectionMessage>
      )}
      {!list.syntheticOnly && list.syntheticCount > 0 && (
        <SectionMessage appearance="warning" title="Includes synthetic demo records">
          <Text>{`${list.syntheticCount} of ${list.recordCount} records are synthetic demonstration data mixed with imported files. Signals below may combine both. Remove imported data and re-import your own file to see only real records.`}</Text>
        </SectionMessage>
      )}
      <Inline spread="space-between" alignBlock="center">
        <Heading size="medium">{`${list.signals.length} suggested signals from ${list.recordCount} records`}</Heading>
        <Button onClick={() => void load()}>Refresh</Button>
      </Inline>
      <Box>
        <Text>{CANDIDATE_CAVEAT}</Text>
      </Box>
      <DynamicTable
        label="Suggested signals"
        head={head}
        rows={rows}
        rowsPerPage={10}
        emptyView={<Text>No groups were suggested. Records without a qualifying match stay as individual records.</Text>}
      />
      {list.signals.some((s) => s.reportedAgainAfterClosure > 0) && (
        <Text>
          Reported again: when someone last checked that signal, some of its complaint records were dated after earlier work on the same symptom was closed. Open the signal and search to see which work item, with your own permissions.
        </Text>
      )}
    </Stack>
  );
};
