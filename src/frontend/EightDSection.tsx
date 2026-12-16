import React, { useCallback, useEffect, useState } from 'react';
import { Button, ButtonGroup, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { CreateEightDResult, EightDRecord, PrepareEightDResult } from '../app/eightD';
import { call } from './api';
import { formatDate } from './format';

const pageUrl = (siteUrl: string, spaceKey: string, pageId: string) => `${siteUrl}/wiki/spaces/${encodeURIComponent(spaceKey)}/pages/${encodeURIComponent(pageId)}`;

/**
 * "8D report draft": one Confluence page that starts the 8D for this signal. FieldSignal fills in
 * what the data supports and leaves every judgement marked "To do". The person sees a summary of
 * the page first, and it is created as them, in the approved space, only after they confirm.
 */
export const EightDSection = ({ signalId, siteUrl, projectKey }: { signalId: string; siteUrl: string; projectKey: string | null }) => {
  const [page, setPage] = useState<EightDRecord | null>(null);
  const [preview, setPreview] = useState<PrepareEightDResult | 'loading' | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const status = await call<{ page?: EightDRecord | null } | null>('getEightDStatus', { id: signalId });
      // Only a record with a page id counts as a created page.
      setPage(status?.page && typeof status.page.pageId === 'string' && status.page.pageId !== '' ? status.page : null);
    } catch (e) {
      setPage(null);
    }
  }, [signalId]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const payload = { id: signalId, projectKey: projectKey ?? '', siteUrl };

  const openPreview = async () => {
    setMessage(null);
    setPreview('loading');
    try {
      setPreview(await call<PrepareEightDResult>('previewEightD', payload));
    } catch (e) {
      setPreview(undefined);
      setMessage({ ok: false, text: 'The preview could not be prepared. Nothing was created; try again.' });
    }
  };

  const create = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await call<CreateEightDResult>('createEightD', { ...payload, confirmed: true });
      if (r.ok) {
        setMessage({ ok: true, text: r.alreadyExisted ? 'This signal already has an 8D draft. No new page was created.' : `Created the 8D draft in space ${r.spaceKey}.` });
        setPreview(undefined);
        await loadStatus();
      } else {
        setMessage({ ok: false, text: r.problem });
      }
    } catch (e) {
      setMessage({ ok: false, text: 'The request did not complete. Check the Confluence space before trying again, in case the page was created.' });
    }
    setBusy(false);
  };

  const ready = preview !== undefined && preview !== 'loading' && preview.ready ? preview : null;
  const s = ready?.draft.summary;

  return (
    <Stack space="space.100">
      <Heading size="small">8D report draft in Confluence</Heading>
      <Text>
        Starts the 8D on one Confluence page: D0 and D2 filled from these records, earlier work and its closure dates for D4 and D7, and the people Teamwork Graph connects to that work as candidates for D1. Containment, root cause and actions stay marked To do for the team.
      </Text>

      {page && (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Link href={pageUrl(siteUrl, page.spaceKey, page.pageId)} openNewTab>{page.title}</Link>
          <Lozenge appearance="success">8D draft</Lozenge>
          <Text>{`created ${formatDate(page.createdAt)} in ${page.spaceKey}`}</Text>
        </Inline>
      )}

      {preview === undefined && !page && (
        <ButtonGroup label="8D actions">
          <Button onClick={() => void openPreview()}>Draft 8D report</Button>
        </ButtonGroup>
      )}
      {preview === 'loading' && <Spinner size="small" label="Gathering the records, earlier work and people" />}
      {preview !== undefined && preview !== 'loading' && !preview.ready && (
        <SectionMessage appearance="warning">
          <Text>{preview.problem}</Text>
          <Button onClick={() => setPreview(undefined)}>Close</Button>
        </SectionMessage>
      )}
      {ready && s && (
        <SectionMessage appearance="information" title="Review before creating">
          <Text>{`One page will be created in Confluence space ${ready.draft.spaceKey}, as you:`}</Text>
          <Text weight="medium">{ready.draft.title}</Text>
          <Text>{`D2 holds ${Math.min(s.records, 12)} of the ${s.records} complaint records in their original wording.`}</Text>
          <Text>
            {s.earlierWork.length > 0
              ? `D4 lists earlier work to read first: ${s.earlierWork.join(', ')}${s.knowledgePages > 0 ? `, and ${s.knowledgePages} knowledge ${s.knowledgePages === 1 ? 'page' : 'pages'}` : ''}.`
              : 'D4: no related earlier Jira work was found. The page says so; it does not mean nothing exists.'}
          </Text>
          {s.reportedAgain.length > 0 && <Text>{`D7 notes that the symptom was reported again after closure: ${s.reportedAgain.join('; ')}.`}</Text>}
          <Text>
            {s.people.length > 0
              ? `D1 names ${s.people.length} ${s.people.length === 1 ? 'person' : 'people'} connected to that earlier work, as ${s.people.length === 1 ? 'a candidate' : 'candidates'} to ask: ${s.people.join(', ')}. Names are plain text: nobody is mentioned or notified.`
              : 'D1 names nobody: Teamwork Graph had no one connected to earlier work. Choose the team yourself.'}
          </Text>
          <Text>The page states that this is a candidate signal, not a confirmed defect or root cause, and that formal 8D and CAPA records stay in your QMS.</Text>
          <ButtonGroup label="Confirm creation">
            <Button appearance="primary" isDisabled={busy} onClick={() => void create()}>{`Create page in ${ready.draft.spaceKey}`}</Button>
            <Button isDisabled={busy} onClick={() => setPreview(undefined)}>Cancel</Button>
          </ButtonGroup>
          {busy && <Spinner size="small" label="Creating the page" />}
        </SectionMessage>
      )}

      {message && (
        <SectionMessage appearance={message.ok ? 'success' : 'error'}>
          <Text>{message.text}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
};
