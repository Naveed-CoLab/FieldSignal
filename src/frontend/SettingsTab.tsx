import React, { useEffect, useState } from 'react';
import { call } from './api';
import { Button, Heading, HelperMessage, Inline, Label, SectionMessage, Spinner, Stack, Text, Textfield, Toggle } from '@forge/react';
import type { AppConfig } from '../app/service';
import { RECURRENCE_COMMENT } from '../domain/atlassianQueries';

const toList = (value: string): string[] => value.split(',').map((v) => v.trim()).filter((v) => v !== '');

/** Settings tab: where FieldSignal may look for prior investigations and knowledge. */
export const SettingsTab = ({ currentProjectKey, onSaved }: { currentProjectKey: string | null | undefined; onSaved?: () => void }) => {
  const [loaded, setLoaded] = useState(false);
  const [projectKey, setProjectKey] = useState('');
  const [issueTypes, setIssueTypes] = useState('');
  const [spaces, setSpaces] = useState('');
  const [commentEnabled, setCommentEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    // Wait for the page context, so the project key can be suggested before the form first renders.
    if (currentProjectKey === undefined) return;
    call<AppConfig>('getConfig')
      .then((c) => {
        setProjectKey(c.projectKey || currentProjectKey || '');
        setIssueTypes(c.investigationIssueTypes.join(', '));
        setSpaces(c.confluenceSpaceKeys.join(', '));
        setCommentEnabled(c.recurrenceCommentEnabled);
        setLoaded(true);
      })
      .catch(() => {
        setMessage({ ok: false, text: 'Settings could not be loaded.' });
        setLoaded(true);
      });
  }, [currentProjectKey]);

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const result = await call<{ config: AppConfig; problems: string[] }>('saveConfig', {
        projectKey,
        investigationIssueTypes: toList(issueTypes),
        confluenceSpaceKeys: toList(spaces),
        recurrenceCommentEnabled: commentEnabled,
      });
      setMessage(result.problems.length > 0 ? { ok: false, text: result.problems.join(' ') } : { ok: true, text: 'Settings saved.' });
      // The other tabs were rendered before this save; tell the page so they re-read the settings.
      if (result.problems.length === 0) onSaved?.();
    } catch (e) {
      setMessage({ ok: false, text: 'Settings were not saved. Try again.' });
    }
    setSaving(false);
  };

  if (!loaded) return <Spinner size="large" label="Loading settings" />;

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading size="medium">Where FieldSignal may search</Heading>
        <Text>FieldSignal searches only the Jira project and Confluence spaces listed here, and only shows each person what they already have permission to open.</Text>
      </Stack>

      <Stack space="space.050">
        <Label labelFor="project-key">Jira project key for investigations</Label>
        <Textfield id="project-key" defaultValue={projectKey} onChange={(e) => setProjectKey(e.target.value)} placeholder="AUTO" width="medium" />
        <HelperMessage>{currentProjectKey ? `The project where engineering investigations are tracked. This page is in project ${currentProjectKey}.` : 'The project where engineering investigations are tracked.'}</HelperMessage>
      </Stack>

      <Stack space="space.050">
        <Label labelFor="issue-types">Investigation issue types</Label>
        <Textfield id="issue-types" defaultValue={issueTypes} onChange={(e) => setIssueTypes(e.target.value)} placeholder="Investigation, Bug" width="large" />
        <HelperMessage>Comma-separated issue type names. Leave empty to search all issue types in the project.</HelperMessage>
      </Stack>

      <Stack space="space.050">
        <Label labelFor="space-keys">Approved Confluence spaces</Label>
        <Textfield id="space-keys" defaultValue={spaces} onChange={(e) => setSpaces(e.target.value)} placeholder="QUAL, ENG" width="large" />
        <HelperMessage>Comma-separated space keys holding 8D reports, FMEAs, control plans or test reports. Leave empty to turn Confluence search off.</HelperMessage>
      </Stack>

      <Stack space="space.100">
        <Heading size="small">Recurrence comment on new investigations</Heading>
        <Inline space="space.100" alignBlock="center">
          <Toggle id="recurrence-comment" isChecked={commentEnabled} onChange={(e) => setCommentEnabled(e.target.checked === true)} />
          <Label labelFor="recurrence-comment">Post one comment when possible related history is found</Label>
        </Inline>
        <Text>This is the only thing FieldSignal does without someone clicking a button. The comment is posted at most once per issue and names no issues, pages or counts. Exact text:</Text>
        <SectionMessage appearance="information">
          <Text>{RECURRENCE_COMMENT}</Text>
        </SectionMessage>
        <Text>To show the FieldSignal panel on every work item without adding it one by one, a Jira admin opens the panel's menu (the three dots) on any work item and chooses "Show for all work items".</Text>
        <HelperMessage>The check runs in the background when an issue is created in the project above (Jira may deliver the event up to a few minutes later). It records only whether something was found. With this switch off, nothing is posted.</HelperMessage>
      </Stack>

      <Inline space="space.100" alignBlock="center">
        <Button appearance="primary" isDisabled={saving} onClick={() => void save()}>Save settings</Button>
        {saving && <Spinner size="small" label="Saving" />}
      </Inline>

      {message && (
        <SectionMessage appearance={message.ok ? 'success' : 'error'}>
          <Text>{message.text}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
};
