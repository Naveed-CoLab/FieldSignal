import React, { useState } from 'react';
import { Button, ButtonGroup, Heading, Inline, Label, Link, Lozenge, SectionMessage, Spinner, Stack, Text, Textfield } from '@forge/react';
import type { CreateInvestigationResult, InvestigationDraft, LinkInvestigationResult } from '../app/investigations';
import type { SignalDetail } from '../app/service';
import { call } from './api';
import { formatDate } from './format';

type Preview = { ready: true; draft: InvestigationDraft; component: string | null } | { ready: false; problem: string } | null;

/**
 * "Investigation" section of a signal: the Jira issues that cover it, and the two explicit actions
 * that connect a signal to Jira. Creating an issue always shows exactly what will be written first
 * and needs a second click to confirm. Linking stores the connection in FieldSignal only.
 */
export const InvestigationSection = ({
  detail,
  siteUrl,
  projectKey,
  onChanged,
}: {
  detail: SignalDetail;
  siteUrl: string;
  projectKey: string | null;
  onChanged: () => Promise<void>;
}) => {
  const id = detail.group.id;
  const [preview, setPreview] = useState<Preview | 'loading' | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [issueKey, setIssueKey] = useState('');
  const hasCreated = detail.investigations.some((l) => l.how === 'created');

  const openPreview = async () => {
    setMessage(null);
    setPreview('loading');
    try {
      setPreview(await call<Preview>('previewInvestigation', { id, projectKey: projectKey ?? '' }));
    } catch (e) {
      setPreview(undefined);
      setMessage({ ok: false, text: 'The preview could not be prepared. Nothing was created; try again.' });
    }
  };

  const create = async () => {
    setBusy('Creating the Jira issue');
    setMessage(null);
    try {
      const r = await call<CreateInvestigationResult>('createInvestigation', { id, projectKey: projectKey ?? '', confirmed: true });
      if (r.ok) {
        setMessage({
          ok: true,
          text: r.alreadyExisted
            ? `This signal already has investigation ${r.issueKey}. No new issue was created.`
            : `Created ${r.issueKey}${r.componentSet ? ` with component "${r.componentSet}"` : ''}. The signal is now marked as under investigation.`,
        });
        setPreview(undefined);
        await onChanged();
      } else {
        setMessage({ ok: false, text: r.problem });
      }
    } catch (e) {
      setMessage({ ok: false, text: 'The request did not complete. Check Jira before trying again, in case the issue was created.' });
    }
    setBusy(null);
  };

  const link = async () => {
    setBusy('Linking');
    setMessage(null);
    try {
      const r = await call<LinkInvestigationResult>('linkInvestigation', { id, issueKey });
      if (r.ok) {
        setMessage({ ok: true, text: `Linked ${r.issueKey} ("${r.issueSummary}"). Nothing was changed in Jira.` });
        setIssueKey('');
        await onChanged();
      } else {
        setMessage({ ok: false, text: r.problem });
      }
    } catch (e) {
      setMessage({ ok: false, text: 'The link was not saved. Try again.' });
    }
    setBusy(null);
  };

  const unlink = async (key: string) => {
    setBusy('Removing the link');
    setMessage(null);
    try {
      await call<{ ok: boolean }>('unlinkInvestigation', { id, issueKey: key });
      setMessage({ ok: true, text: `${key} is no longer linked to this signal. The Jira issue itself was not changed.` });
      await onChanged();
    } catch (e) {
      setMessage({ ok: false, text: 'The link was not removed. Try again.' });
    }
    setBusy(null);
  };

  return (
    <Stack space="space.100">
      <Heading size="small">Investigation in Jira</Heading>
      {detail.investigations.length === 0 && <Text>No Jira investigation covers this signal yet.</Text>}
      {detail.investigations.map((l) => (
        <Inline key={l.issueKey} space="space.100" alignBlock="center" shouldWrap>
          <Link href={`${siteUrl}/browse/${l.issueKey}`} openNewTab>{l.issueKey}</Link>
          <Lozenge appearance={l.how === 'created' ? 'success' : 'inprogress'}>{l.how === 'created' ? 'Created from this signal' : 'Linked'}</Lozenge>
          <Text>{`on ${formatDate(l.at)}`}</Text>
          <Button appearance="subtle" isDisabled={busy !== null} onClick={() => void unlink(l.issueKey)}>Remove link</Button>
        </Inline>
      ))}

      {preview === undefined && (
        <ButtonGroup label="Investigation actions">
          <Button appearance="primary" isDisabled={busy !== null || hasCreated} onClick={() => void openPreview()}>Create Jira investigation</Button>
        </ButtonGroup>
      )}
      {preview === 'loading' && <Spinner size="small" label="Preparing the preview" />}
      {preview !== undefined && preview !== 'loading' && preview !== null && !preview.ready && (
        <SectionMessage appearance="warning">
          <Text>{preview.problem}</Text>
          <Button onClick={() => setPreview(undefined)}>Close</Button>
        </SectionMessage>
      )}
      {preview !== undefined && preview !== 'loading' && preview !== null && preview.ready && (
        <SectionMessage appearance="information" title="Review before creating">
          <Text>{`One ${preview.draft.issueTypeName} will be created in project ${preview.draft.projectKey}, as you.`}</Text>
          <Text weight="medium">{preview.draft.summary}</Text>
          <Text>
            {`The description will hold the ${Math.min(detail.records.length, 12)} evidence records in their original wording, why they were grouped, the triage rule, the unknowns and a suggested checklist. It states that this is a candidate signal, not a confirmed defect or root cause.`}
          </Text>
          <Text>
            {preview.component
              ? `Component "${preview.component}" exists in the project and will be set.`
              : `No project component exactly matches "${detail.group.component}", so the component field is left empty. It is not guessed.`}
          </Text>
          <Text>{`Labels: ${preview.draft.labels.join(', ')}.`}</Text>
          <ButtonGroup label="Confirm creation">
            <Button appearance="primary" isDisabled={busy !== null} onClick={() => void create()}>Confirm and create</Button>
            <Button isDisabled={busy !== null} onClick={() => setPreview(undefined)}>Cancel</Button>
          </ButtonGroup>
        </SectionMessage>
      )}

      <Stack space="space.050">
        <Label labelFor="link-issue-key">Or link an existing Jira issue</Label>
        <Inline space="space.100" alignBlock="center">
          <Textfield id="link-issue-key" value={issueKey} onChange={(e) => setIssueKey(e.target.value)} placeholder="AUTO-12" width="small" />
          <Button isDisabled={busy !== null || issueKey.trim() === ''} onClick={() => void link()}>Link issue</Button>
          {busy && <Spinner size="small" label={busy} />}
        </Inline>
        <Text>Linking is recorded in FieldSignal only. The Jira issue is not changed.</Text>
      </Stack>

      {message && (
        <SectionMessage appearance={message.ok ? 'success' : 'error'}>
          <Text>{message.text}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
};
