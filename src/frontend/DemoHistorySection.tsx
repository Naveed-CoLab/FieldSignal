import React, { useCallback, useEffect, useState } from 'react';
import { Button, ButtonGroup, Heading, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { DemoHistoryStatus, LoadDemoResult, RemoveDemoResult } from '../app/demoHistory';
import { call } from './api';

/**
 * Demo workspace history (docs/06A section 5): synthetic prior investigations as Jira issues.
 * Creating and removing them are explicit actions; nothing here runs on its own.
 */
export const DemoHistorySection = ({ projectKey, refreshKey = 0 }: { projectKey: string | null | undefined; refreshKey?: number }) => {
  const [status, setStatus] = useState<DemoHistoryStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await call<DemoHistoryStatus>('getDemoHistoryStatus'));
    } catch (e) {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, refreshKey]);

  const create = async () => {
    setBusy('Creating synthetic issues in Jira');
    setMessage(null);
    try {
      const r = await call<LoadDemoResult>('loadDemoHistory', { projectKey: projectKey ?? '' });
      if (r.failed.length > 0) {
        setMessage({ ok: false, text: `Created ${r.created.length}. ${r.failed.length} could not be created: ${r.failed[0]!.message}` });
      } else {
        setMessage({ ok: true, text: `Created ${r.created.length} synthetic issue(s)${r.alreadyPresent.length > 0 ? `; ${r.alreadyPresent.length} were already there` : ''}. Jira can take a minute to make new issues searchable.` });
      }
    } catch (e) {
      setMessage({ ok: false, text: 'The synthetic issues were not created. If Jira asked you to allow access, accept and try again.' });
    }
    await refresh();
    setBusy(null);
  };

  const remove = async () => {
    setBusy('Removing synthetic issues');
    setMessage(null);
    try {
      const r = await call<RemoveDemoResult>('removeDemoHistory');
      if (r.failed.length === 0) {
        setMessage({ ok: true, text: `Removed ${r.removed.length} synthetic issue(s).` });
      } else if (r.permissionDenied) {
        setMessage({
          ok: false,
          text: `Jira did not allow this: you do not have the "Delete issues" permission in this project, so ${r.failed.join(', ')} ${r.failed.length === 1 ? 'was' : 'were'} not removed (${r.removed.length} removed). Ask a project admin to grant that permission or to delete the issues labelled fieldsignal-demo.`,
        });
      } else {
        setMessage({ ok: false, text: `Removed ${r.removed.length}; could not remove ${r.failed.join(', ')}. Try again.` });
      }
    } catch (e) {
      setMessage({ ok: false, text: 'The synthetic issues were not removed. Try again.' });
    }
    await refresh();
    setBusy(null);
  };

  const present = status?.issueKeys ?? [];
  return (
    <Stack space="space.100">
      <Heading size="small">Demo history in Jira</Heading>
      <Text>
        {`Creates ${status?.total ?? 4} invented past investigations as Jira issues${projectKey ? ` in project ${projectKey}` : ''}, so the history search has something to find. Each one is titled "SYNTHETIC DEMO - NOT REAL CUSTOMER HISTORY", carries the label fieldsignal-demo, and can be removed here if you have Jira's "Delete issues" permission in the project. Only the issues created by this button are ever removed.`}
      </Text>
      {present.length > 0 && <Text>{`Present now: ${present.join(', ')}.`}</Text>}
      <ButtonGroup label="Demo history actions">
        <Button isDisabled={busy !== null} onClick={() => void create()}>Create synthetic past investigations</Button>
        <Button isDisabled={busy !== null || present.length === 0} onClick={() => void remove()}>Remove them</Button>
      </ButtonGroup>
      {busy && <Spinner size="small" label={busy} />}
      {message && (
        <SectionMessage appearance={message.ok ? 'success' : 'error'}>
          <Text>{message.text}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
};
