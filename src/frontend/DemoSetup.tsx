import React, { useState } from 'react';
import { Button, Heading, Inline, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { LoadDemoResult } from '../app/demoHistory';
import type { LoadDemoPagesResult } from '../app/demoPages';
import type { AppConfig, ImportResult } from '../app/service';
import { call } from './api';

interface StepLine {
  kind: 'done' | 'skipped' | 'problem';
  text: string;
}

/**
 * One-click demo workspace (docs/02_PRD.md M13): runs the same explicit actions as the separate
 * buttons on the Data Import tab, one after another, and reports each step. Everything it creates
 * is labelled synthetic, nothing is created twice, and the Data Import tab removes it again.
 */
export const DemoSetup = ({ projectKey, onDone }: { projectKey: string | null | undefined; onDone: () => void }) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [lines, setLines] = useState<StepLine[]>([]);

  const run = async () => {
    const out: StepLine[] = [];
    const add = (kind: StepLine['kind'], text: string) => {
      out.push({ kind, text });
      setLines([...out]);
    };
    setLines([]);
    try {
      // 1. Settings: use this project for investigations if none was chosen yet.
      setBusy('Checking settings');
      let config = await call<AppConfig>('getConfig');
      if (!config.projectKey && projectKey) {
        const saved = await call<{ config: AppConfig; problems: string[] }>('saveConfig', {
          projectKey,
          investigationIssueTypes: config.investigationIssueTypes,
          confluenceSpaceKeys: config.confluenceSpaceKeys,
          recurrenceCommentEnabled: config.recurrenceCommentEnabled,
        });
        if (saved.problems.length === 0) {
          config = saved.config;
          add('done', `Settings: project ${projectKey} is now the project for investigations.`);
        }
      }

      // 2. Complaint records: two synthetic files through the normal import path.
      setBusy('Loading synthetic complaint records');
      const a = await call<ImportResult>('loadDemoComplaints', { set: 'a' });
      const b = await call<ImportResult>('loadDemoComplaints', { set: 'b' });
      const accepted = (a.summary?.acceptedCount ?? 0) + (b.summary?.acceptedCount ?? 0);
      add('done', accepted > 0 ? `Complaint records: ${accepted} synthetic records imported from two files.` : 'Complaint records: already loaded, nothing was imported twice.');

      // 3. Past investigations in Jira, created as the person who clicked.
      setBusy('Creating synthetic past investigations in Jira');
      const history = await call<LoadDemoResult>('loadDemoHistory', { projectKey: projectKey ?? '' });
      if (history.failed.length > 0) {
        add('problem', `Past investigations: ${history.created.length} created. ${history.failed[0]!.message}`);
      } else {
        add('done', `Past investigations: ${history.created.length} created in Jira, ${history.alreadyPresent.length} already there.`);
      }

      // 4. Knowledge pages in Confluence, only when an approved space exists.
      if (config.confluenceSpaceKeys.length > 0) {
        setBusy('Creating synthetic knowledge pages in Confluence');
        const pages = await call<LoadDemoPagesResult>('loadDemoPages');
        if (pages.failed.length > 0) {
          add('problem', `Knowledge pages: ${pages.created.length} created. ${pages.failed[0]!.message}`);
        } else {
          add('done', `Knowledge pages: ${pages.created.length} created in space ${config.confluenceSpaceKeys[0]}, ${pages.alreadyPresent.length} already there. Confluence search needs a minute or two to index new pages.`);
        }
      } else {
        add('skipped', 'Knowledge pages: skipped, because no Confluence space is approved yet. Add a space key in Settings and run this again to create them.');
      }
    } catch (e) {
      add('problem', 'The setup stopped early. If Jira or Confluence asked you to allow access, accept and run it again. It never creates anything twice.');
    }
    setBusy(null);
    onDone();
  };

  const problems = lines.filter((l) => l.kind === 'problem');
  return (
    <Stack space="space.100">
      <Heading size="small">Demo workspace</Heading>
      <Text>
        {`One click loads two synthetic complaint files, creates 4 synthetic past investigations as Jira work items${projectKey ? ` in project ${projectKey}` : ''} and, if a Confluence space is approved in Settings, 3 synthetic knowledge pages. Everything is labelled synthetic and can be removed again on the Data Import tab.`}
      </Text>
      <Inline space="space.100" alignBlock="center">
        <Button appearance="primary" isDisabled={busy !== null} onClick={() => void run()}>Set up demo workspace</Button>
        {busy && <Spinner size="small" label={busy} />}
        {busy && <Text>{busy}</Text>}
      </Inline>
      {lines.length > 0 && (
        <SectionMessage appearance={problems.length > 0 ? 'warning' : 'success'} title={busy ? 'Setting up' : problems.length > 0 ? 'Set up, with something to check' : 'Demo workspace is ready'}>
          {lines.map((l) => (
            <Text key={l.text}>{l.text}</Text>
          ))}
          {!busy && problems.length === 0 && <Text>Open the Quality Signals tab to see the suggested signals.</Text>}
        </SectionMessage>
      )}
    </Stack>
  );
};
