import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, { Box, Button, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack, Text, useProductContext } from '@forge/react';
import type { IssueContext } from '../app/historySearch';
import type { LinkInvestigationResult } from '../app/investigations';
import { call } from './api';
import { conceptLabel, formatDate, triageAppearance, triageLabel } from './format';
import { HistoryView, ReportedAgain } from './HistoryView';
import { OrgContextSection } from './OrgContextSection';

/**
 * FieldSignal issue panel (docs/06A_JIRA_NATIVE_EXPERIENCE.md, section 1).
 * Shows, on a Jira issue, the candidate signals and prior history that may relate to it.
 * Everything is retrieved as the viewing user when the panel opens; nothing here is precomputed.
 */
/** What the getIssueContext resolver returns: the live context plus what people have recorded. */
type PanelData = IssueContext & {
  linkedSignals: { signalId: string; how: 'created' | 'linked' }[];
  backgroundCheckedAt: string | null;
};

const Panel = () => {
  const context = useProductContext();
  const issueKey: string | undefined = context?.extension?.issue?.key;
  const siteUrl: string = context?.siteUrl ?? '';
  const [data, setData] = useState<PanelData | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [linking, setLinking] = useState<string | null>(null);
  const [linkMessage, setLinkMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!issueKey) return;
    setData(undefined);
    setFailed(false);
    // Two calls start together. The quick one (signals only) is shown as soon as it arrives;
    // the full one replaces it when the Jira and Confluence searches finish.
    let fullArrived = false;
    void call<PanelData | null>('getIssueSignals', { issueKey })
      .then((quick) => {
        if (!fullArrived && quick && quick.state === 'ok') setData(quick);
      })
      .catch(() => undefined);
    try {
      const full = await call<PanelData | null>('getIssueContext', { issueKey });
      fullArrived = true;
      setData(full);
    } catch (e) {
      fullArrived = true;
      setFailed(true);
    }
  }, [issueKey]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Explicit action: record in FieldSignal that this issue covers a signal. Jira is not changed. */
  const linkTo = async (signalId: string) => {
    if (!issueKey) return;
    setLinking(signalId);
    setLinkMessage(null);
    try {
      const r = await call<LinkInvestigationResult>('linkInvestigation', { id: signalId, issueKey });
      setLinkMessage(r.ok ? { ok: true, text: `This issue is now linked to signal ${signalId}. Nothing was changed in Jira.` } : { ok: false, text: r.problem });
      if (r.ok) setData(await call<PanelData | null>('getIssueContext', { issueKey }));
    } catch (e) {
      setLinkMessage({ ok: false, text: 'The link was not saved. Try again.' });
    }
    setLinking(null);
  };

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

  const linked = new Map(data.linkedSignals.map((l) => [l.signalId, l.how]));

  return (
    <Box padding="space.100">
      <Stack space="space.200">
        <Inline spread="space-between" alignBlock="center">
          <Text>Related complaint patterns and prior work, retrieved with your own permissions.</Text>
          <Button appearance="subtle" onClick={() => void load()}>Refresh</Button>
        </Inline>

        {data.history && <ReportedAgain items={data.history.reportedAgain} subject={data.history.reportedAgainSubject} siteUrl={siteUrl} />}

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
                {linked.has(s.id) ? (
                  <Lozenge appearance="success">{linked.get(s.id) === 'created' ? 'This issue was created from this signal' : 'Linked to this issue'}</Lozenge>
                ) : (
                  <Button appearance="subtle" isDisabled={linking !== null} onClick={() => void linkTo(s.id)}>Link this issue to the signal</Button>
                )}
              </Inline>
              <Text>{s.reason}</Text>
              {s.concepts.length > 0 && <Text>{`Signal symptom: ${s.concepts.map(conceptLabel).join(', ')}. Open the FieldSignal tab of the project to see the records.`}</Text>}
            </Stack>
          ))}
          {data.linkedSignals.filter((l) => !data.relatedSignals.some((s) => s.id === l.signalId)).map((l) => (
            <Text key={l.signalId}>{`${l.how === 'created' ? 'This issue was created from' : 'This issue is linked to'} signal ${l.signalId}. Open the FieldSignal tab of the project to see its records.`}</Text>
          ))}
          {linkMessage && (
            <SectionMessage appearance={linkMessage.ok ? 'success' : 'error'}>
              <Text>{linkMessage.text}</Text>
            </SectionMessage>
          )}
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

        {data.historyPending && (
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" label="Searching Jira and Confluence" />
            <Text>Searching Jira and Confluence for earlier work, with your own permissions.</Text>
          </Inline>
        )}
        {data.history && <HistoryView history={data.history} siteUrl={siteUrl} />}
        {data.history && <OrgContextSection history={data.history} />}
        {data.backgroundCheckedAt && <Text>{`A background recurrence check also ran when this issue was created (${formatDate(data.backgroundCheckedAt)}). What you see above was searched just now with your own permissions.`}</Text>}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <Panel />
  </React.StrictMode>,
);
