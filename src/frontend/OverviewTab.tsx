import React, { useCallback, useEffect, useState } from 'react';
import { BarChart, Box, Button, DynamicTable, Heading, HorizontalBarChart, Inline, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { call } from './api';
import type { OverviewData } from '../app/service';
import { conceptLabel, formatDate, stateAppearance, stateLabel, SYNTHETIC_NOTICE, triageAppearance, triageLabel } from './format';
import { DemoSetup } from './DemoSetup';

/**
 * Overview tab: where the complaint records sit and how they move, at a glance.
 * Every number here is record volume or a count of signals. None of it is a failure rate.
 */

const symptomName = (s: string) => (s === '__wording_only__' ? 'Similar wording only' : conceptLabel(s));

/** One figure in the summary row. */
const Figure = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <Box padding="space.150" backgroundColor="color.background.neutral.subtle" xcss={{ borderRadius: 'border.radius.200', minWidth: '150px' }}>
    <Stack space="space.050">
      <Text size="small" color="color.text.subtlest">{label}</Text>
      <Heading size="large">{value}</Heading>
      {note && <Text size="small" color="color.text.subtlest">{note}</Text>}
    </Stack>
  </Box>
);

export const OverviewTab = ({ refreshKey, projectKey, onDemoSetup }: { refreshKey: number; projectKey: string | null; onDemoSetup?: () => void }) => {
  const [data, setData] = useState<OverviewData | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setData(await call<OverviewData>('getOverview'));
    } catch (e) {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (failed) {
    return (
      <SectionMessage appearance="error" title="The overview could not be loaded">
        <Button onClick={() => void load()}>Try again</Button>
      </SectionMessage>
    );
  }
  if (!data) return <Spinner size="large" label="Loading overview" />;
  if (data.recordCount === 0) {
    return (
      <Stack space="space.300">
        <Text>No complaint records yet. Import a CSV on the Data Import tab, or set up the demo workspace below.</Text>
        <DemoSetup projectKey={projectKey} onDone={() => (onDemoSetup ? onDemoSetup() : void load())} />
      </Stack>
    );
  }

  const groupedCount = data.recordCount - data.ungroupedCount;
  // The horizontal chart draws the first row at the bottom, so the rows are reversed to put the largest on top.
  const componentRows = data.components.map((c) => ({ component: c.component, records: c.records })).reverse();
  const symptomRows = data.symptoms.map((s) => ({ symptom: symptomName(s.symptom), records: s.records })).reverse();

  return (
    <Stack space="space.300">
      {data.syntheticOnly && (
        <SectionMessage appearance="warning" title="Synthetic demo data">
          <Text>{SYNTHETIC_NOTICE}</Text>
        </SectionMessage>
      )}

      <Inline spread="space-between" alignBlock="center">
        <Text>{`${data.recordCount} complaint records, ${formatDate(data.firstObservedAt ?? '')} to ${formatDate(data.lastObservedAt ?? '')}.`}</Text>
        <Button onClick={() => void load()}>Refresh</Button>
      </Inline>

      <Inline space="space.200" shouldWrap>
        <Figure label="Candidate signals" value={String(data.signalCount)} note={`${groupedCount} of ${data.recordCount} records grouped`} />
        <Figure label="Review soon (P1 or P2)" value={String(data.reviewSoonCount)} note="Review priority, not severity" />
        <Figure label="With a Jira investigation" value={String(data.investigatingCount)} note="Created or linked by a person" />
        <Figure label="Reported again after closure" value={String(data.reportedAgainCount)} note="As of the last check on each signal" />
        <Figure label="Missing a component" value={String(data.missingComponentCount)} note="Listed on Data Import, never guessed" />
      </Inline>

      <Inline space="space.300" shouldWrap alignBlock="start">
        <Box xcss={{ minWidth: '420px', flexGrow: 1 }}>
          <HorizontalBarChart
            data={componentRows}
            // In this UI Kit version the category goes in xAccessor, even for the horizontal chart.
            xAccessor="component"
            yAccessor="records"
            title="Complaint records by component"
            subtitle="Most first. Record volume, not a failure rate."
            height={300}
          />
        </Box>
        <Box xcss={{ minWidth: '420px', flexGrow: 1 }}>
          <HorizontalBarChart
            data={symptomRows}
            xAccessor="symptom"
            yAccessor="records"
            title="Records in signals by shared symptom"
            subtitle="From the curated symptom dictionary."
            height={300}
          />
        </Box>
      </Inline>

      {data.weekly.length > 1 && (
        <BarChart data={data.weekly} xAccessor="weekStart" yAccessor="count" title="Complaint records per week" subtitle={`${data.trendLabel}. All components.`} height={240} />
      )}

      <Stack space="space.100">
        <Heading size="small">Largest signals</Heading>
        <DynamicTable
          label="Largest signals"
          head={{
            cells: [
              { key: 'id', content: 'Signal' },
              { key: 'component', content: 'Component' },
              { key: 'symptom', content: 'Shared symptom' },
              { key: 'records', content: 'Records' },
              { key: 'priority', content: 'Triage priority' },
              { key: 'state', content: 'Review state' },
            ],
          }}
          rows={data.topSignals.map((s) => ({
            key: s.id,
            cells: [
              { key: 'id', content: <Text weight="medium">{s.id}</Text> },
              { key: 'component', content: <Text>{s.component}</Text> },
              { key: 'symptom', content: <Text>{s.concepts.length > 0 ? s.concepts.map(conceptLabel).join(', ') : 'Similar wording only'}</Text> },
              { key: 'records', content: <Text>{String(s.records)}</Text> },
              { key: 'priority', content: <Lozenge appearance={triageAppearance(s.priority)}>{triageLabel(s.priority)}</Lozenge> },
              {
                key: 'state',
                content: (
                  <Stack space="space.050">
                    <Lozenge appearance={stateAppearance(s.state)}>{stateLabel(s.state)}</Lozenge>
                    {s.reportedAgain && <Lozenge appearance="removed">Reported again</Lozenge>}
                  </Stack>
                ),
              },
            ],
          }))}
        />
        <Text>Open the Quality Signals tab to see the evidence behind each signal.</Text>
      </Stack>
    </Stack>
  );
};
