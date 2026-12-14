import React, { useCallback, useEffect, useState } from 'react';
import { Button, ButtonGroup, Heading, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { DemoPagesStatus, LoadDemoPagesResult, RemoveDemoPagesResult } from '../app/demoPages';
import type { AppConfig } from '../app/service';
import { call } from './api';

/**
 * Demo workspace knowledge (docs/06A section 5): synthetic 8D, FMEA and control-plan pages in Confluence.
 * Creating and removing them are explicit actions; nothing here runs on its own.
 */
export const DemoPagesSection = ({ configVersion = 0 }: { configVersion?: number }) => {
  const [status, setStatus] = useState<DemoPagesStatus | null>(null);
  // The first approved Confluence space from Settings; null until loaded or when none is set.
  const [spaceKey, setSpaceKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [pages, config] = await Promise.all([call<DemoPagesStatus>('getDemoPagesStatus'), call<AppConfig>('getConfig')]);
      setStatus(pages);
      setSpaceKey(config.confluenceSpaceKeys[0] ?? null);
    } catch (e) {
      setStatus(null);
    }
  }, []);

  // Runs on first render and again whenever Settings are saved, so a newly approved space shows up
  // here without reloading the page.
  useEffect(() => {
    void refresh();
  }, [refresh, configVersion]);

  const create = async () => {
    setBusy('Creating synthetic pages');
    setMessage(null);
    try {
      const r = await call<LoadDemoPagesResult>('loadDemoPages');
      const made = `Created ${r.created.length} synthetic page(s); ${r.alreadyPresent.length} ${r.alreadyPresent.length === 1 ? 'was' : 'were'} already there.`;
      setMessage(
        r.failed.length > 0
          ? { ok: false, text: `${made} Not created: ${r.failed.map((f) => f.message).join(' ')}` }
          : { ok: true, text: `${made} Confluence search can take a minute or two to index new pages.` },
      );
    } catch (e) {
      setMessage({ ok: false, text: 'The synthetic pages were not created. If Confluence asked you to allow access, accept and try again.' });
    }
    await refresh();
    setBusy(null);
  };

  const remove = async () => {
    setBusy('Removing synthetic pages');
    setMessage(null);
    try {
      const r = await call<RemoveDemoPagesResult>('removeDemoPages');
      if (r.failed.length === 0) {
        setMessage({ ok: true, text: `Removed ${r.removed.length} synthetic page(s). They are in the space trash, where a space admin can restore or purge them.` });
      } else if (r.permissionDenied) {
        setMessage({ ok: false, text: `Confluence did not allow this: you do not have permission to delete pages in the space, so ${r.failed.length} page(s) were not removed (${r.removed.length} removed). Ask a space admin to delete the pages titled "SYNTHETIC DEMO".` });
      } else {
        setMessage({ ok: false, text: `Removed ${r.removed.length}; ${r.failed.length} page(s) could not be removed. Try again.` });
      }
    } catch (e) {
      setMessage({ ok: false, text: 'The synthetic pages were not removed. Try again.' });
    }
    await refresh();
    setBusy(null);
  };

  const present = status?.pages ?? [];
  return (
    <Stack space="space.100">
      <Heading size="small">Demo knowledge in Confluence</Heading>
      <Text>
        {spaceKey
          ? `Creates ${status?.total ?? 3} invented knowledge pages (an 8D report, an FMEA extract and a control plan) in space ${spaceKey}, the first approved space in Settings, so the knowledge search has something to find. Each title starts with "SYNTHETIC DEMO - NOT REAL CUSTOMER HISTORY" and each page opens with a banner. Only the pages created by this button are ever removed.`
          : 'Add an approved Confluence space in Settings to create the synthetic knowledge pages (an 8D report, an FMEA extract and a control plan).'}
      </Text>
      {present.length > 0 && <Text>{`Present now in ${status?.spaceKey ?? 'the space'}: ${present.length} page(s).`}</Text>}
      <ButtonGroup label="Demo knowledge actions">
        <Button isDisabled={busy !== null || !spaceKey} onClick={() => void create()}>Create synthetic knowledge pages</Button>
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
