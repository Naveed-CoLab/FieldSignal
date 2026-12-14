import React, { useCallback, useEffect, useState } from 'react';
import { call } from './api';
import { Button, Heading, HelperMessage, Inline, Label, SectionMessage, Select, Spinner, Stack, Text, Textfield, Toggle } from '@forge/react';
import type { AppConfig } from '../app/service';
import type { NamedKey } from '../atlassian/client';
import { RECURRENCE_COMMENT } from '../domain/atlassianQueries';

const toList = (value: string): string[] => value.split(',').map((v) => v.trim()).filter((v) => v !== '');

interface Option {
  label: string;
  value: string;
}
interface SettingsOptions {
  projects: NamedKey[] | null;
  issueTypes: string[] | null;
  spaces: NamedKey[] | null;
}

const named = (items: NamedKey[]): Option[] => items.map((i) => ({ label: `${i.name} (${i.key})`, value: i.key }));
/** A saved value that is no longer in the list is still offered, so saving never drops it silently. */
const withSaved = (options: Option[], saved: string[]): Option[] => [...options, ...saved.filter((v) => !options.some((o) => o.value === v)).map((v) => ({ label: v, value: v }))];

/** Settings tab: where FieldSignal may look for prior investigations and knowledge. */
export const SettingsTab = ({ currentProjectKey, onSaved }: { currentProjectKey: string | null | undefined; onSaved?: () => void }) => {
  const [loaded, setLoaded] = useState(false);
  const [projectKey, setProjectKey] = useState('');
  const [issueTypes, setIssueTypes] = useState<string[]>([]);
  const [spaces, setSpaces] = useState<string[]>([]);
  const [commentEnabled, setCommentEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // Lists for the pickers, read with the viewer's own permissions. null = could not be read: type the key instead.
  const [options, setOptions] = useState<SettingsOptions>({ projects: null, issueTypes: null, spaces: null });

  const loadOptions = useCallback(async (key: string) => {
    try {
      setOptions(await call<SettingsOptions>('getSettingsOptions', { projectKey: key }));
    } catch (e) {
      setOptions({ projects: null, issueTypes: null, spaces: null });
    }
  }, []);

  useEffect(() => {
    // Wait for the page context, so the project key can be suggested before the form first renders.
    if (currentProjectKey === undefined) return;
    call<AppConfig>('getConfig')
      .then((c) => {
        const key = c.projectKey || currentProjectKey || '';
        setProjectKey(key);
        setIssueTypes(c.investigationIssueTypes);
        setSpaces(c.confluenceSpaceKeys);
        setCommentEnabled(c.recurrenceCommentEnabled);
        setLoaded(true);
        void loadOptions(key);
      })
      .catch(() => {
        setMessage({ ok: false, text: 'Settings could not be loaded.' });
        setLoaded(true);
      });
  }, [currentProjectKey, loadOptions]);

  const chooseProject = (key: string) => {
    setProjectKey(key);
    // Issue types belong to a project, so the list is read again for the new one.
    void loadOptions(key);
  };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const result = await call<{ config: AppConfig; problems: string[] }>('saveConfig', {
        projectKey,
        investigationIssueTypes: issueTypes,
        confluenceSpaceKeys: spaces,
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

  const projectOptions = options.projects ? withSaved(named(options.projects), projectKey ? [projectKey] : []) : null;
  const typeOptions = options.issueTypes ? withSaved(options.issueTypes.map((t) => ({ label: t, value: t })), issueTypes) : null;
  const spaceOptions = options.spaces ? withSaved(named(options.spaces), spaces) : null;

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading size="medium">Where FieldSignal may search</Heading>
        <Text>FieldSignal searches only the Jira project and Confluence spaces chosen here, and only shows each person what they already have permission to open.</Text>
      </Stack>

      <Stack space="space.050">
        <Label labelFor="project-key">Jira project for investigations</Label>
        {projectOptions ? (
          <Select
            inputId="project-key"
            options={projectOptions}
            value={projectOptions.find((o) => o.value === projectKey) ?? null}
            onChange={(o: Option | null) => chooseProject(o?.value ?? '')}
            placeholder="Choose a project"
            isClearable
          />
        ) : (
          <Textfield id="project-key" defaultValue={projectKey} onChange={(e) => setProjectKey(e.target.value.trim().toUpperCase())} placeholder="AUTO" width="medium" />
        )}
        <HelperMessage>{currentProjectKey ? `The project where engineering investigations are tracked. This page is in project ${currentProjectKey}.` : 'The project where engineering investigations are tracked.'}</HelperMessage>
      </Stack>

      <Stack space="space.050">
        <Label labelFor="issue-types">Investigation work types</Label>
        {typeOptions ? (
          <Select
            inputId="issue-types"
            isMulti
            options={typeOptions}
            value={typeOptions.filter((o) => issueTypes.includes(o.value))}
            onChange={(chosen: Option[] | null) => setIssueTypes((chosen ?? []).map((o) => o.value))}
            placeholder="All work types in the project"
          />
        ) : (
          <Textfield id="issue-types" defaultValue={issueTypes.join(', ')} onChange={(e) => setIssueTypes(toList(e.target.value))} placeholder="Investigation, Bug" width="large" />
        )}
        <HelperMessage>The work types that count as investigations. Leave empty to search every work type in the project.</HelperMessage>
      </Stack>

      <Stack space="space.050">
        <Label labelFor="space-keys">Approved Confluence spaces</Label>
        {spaceOptions ? (
          <Select
            inputId="space-keys"
            isMulti
            options={spaceOptions}
            value={spaceOptions.filter((o) => spaces.includes(o.value))}
            onChange={(chosen: Option[] | null) => setSpaces((chosen ?? []).map((o) => o.value))}
            placeholder="No spaces: Confluence search is off"
          />
        ) : (
          <Textfield id="space-keys" defaultValue={spaces.join(', ')} onChange={(e) => setSpaces(toList(e.target.value))} placeholder="QUAL, ENG" width="large" />
        )}
        <HelperMessage>
          {spaceOptions
            ? 'Spaces holding 8D reports, FMEAs, control plans or test reports. The list shows spaces you can open. Leave empty to turn Confluence search off.'
            : 'The list of spaces could not be read, so type space keys separated by commas. Leave empty to turn Confluence search off.'}
        </HelperMessage>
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
