import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, { Box, Button, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack, Text, useProductContext } from '@forge/react';
import type { IssueContext } from '../app/historySearch';
import { call } from './api';
import { conceptLabel, formatDate, triageAppearance, triageLabel } from './format';
import { HistoryView } from './HistoryView';

/**
 * FieldSignal issue panel (docs/06A_JIRA_NATIVE_EXPERIENCE.md, section 1).
 * Shows, on a Jira issue, the candidate signals and prior history that may relate to it.
 * Everything is retrieved as the viewing user when the panel opens; nothing here is precomputed.
 */
const Panel = () => {
  const context = useProductContext();
  const issueKey: string | undefined = context?.extension?.issue?.key;
  const siteUrl: string = context?.siteUrl ?? '';
  const [data, setData] = useState<IssueContext | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!issueKey) return;
    setData(undefined);
    setFailed(false);
    try {
      setData(await call<IssueContext | null>('getIssueContext', { issueKey }));
    } catch (e) {
      setFailed(true);
    }
  }, [issueKey]);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed) {
    return (
      <SectionMessage appearance="error" title="FieldSignal could not load">
        <Text>The check did not complete. This does not mean there is no related history.</Text>
        <Button onClick={() => void load()}>Try again</Button>
      </SectionMessage>
    );
  }
  if (!issueKey || data === undefined) return <Spinner size="medium" label="Checking for related history" />;
  if (data === null || data.state !== 'ok') {
    const denied = data?.state === 'denied';
    return (
      <SectionMessage appearance="warning" title={denied ? 'Permission needed' : 'FieldSignal could not read this issue'}>
        <Text>
          {denied
            ? 'FieldSignal acts with your own Jira permissions and could not read this issue. If Jira asks you to allow access, accept and reopen the panel.'
            : 'The issue could not be read just now. Try again; this does not mean there is no related history.'}
        </Text>
        <Button onClick={() => void load()}>Try again</Button>
      </SectionMessage>
    );
  }

  return (
    <Box padding="space.100">
      <Stack space="space.200">
        <Inline spread="space-between" alignBlock="center">
          <Text>Related complaint patterns and prior work, retrieved with your own permissions.</Text>
          <Button appearance="subtle" onClick={() => void load()}>Refresh</Button>
        </Inline>

        <Stack space="space.100">
          <Heading size="small">Related candidate signals</Heading>
          {data.noRecords && <Text>No complaint records have been imported yet, so there are no signals to compare with. Import a CSV from the FieldSignal tab of the project.</Text>}
          {!data.noRecords && data.relatedSignals.length === 0 && <Text>No candidate signal matches this issue's text.</Text>}
          {data.relatedSignals.map((s) => (
            <Stack key={s.id} space="space.050">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Text weight="bold">{`${s.id} - ${s.component}`}</Text>
                <Lozenge appearance={triageAppearance(s.triagePriority)}>{triageLabel(s.triagePriority)}</Lozenge>
                <Text>{`${s.recordCount} records, ${formatDate(s.firstObservedAt)} to ${formatDate(s.lastObservedAt)}`}</Text>
              </Inline>
              <Text>{s.reason}</Text>
              {s.concepts.length > 0 && <Text>{`Signal symptom: ${s.concepts.map(conceptLabel).join(', ')}. Open the FieldSignal tab of the project to see the records.`}</Text>}
            </Stack>
          ))}
          {data.relatedSignals.length > 0 && <Text>A candidate signal is a suggestion for review. It is not a confirmed defect or root cause.</Text>}
        </Stack>

        {data.missing.component && (
          <SectionMessage appearance="information" title="Component not set">
            <Text>
              {data.missing.componentFieldAvailable
                ? 'No component is set on this issue. Add one to improve matching. FieldSignal does not guess a component from the text.'
                : 'This project has no components field, so matching uses the issue text only. FieldSignal does not guess a component from the text.'}
            </Text>
          </SectionMessage>
        )}

        {data.history && <HistoryView history={data.history} siteUrl={siteUrl} />}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <Panel />
  </React.StrictMode>,
);
