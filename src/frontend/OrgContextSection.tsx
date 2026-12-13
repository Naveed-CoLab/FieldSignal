import React, { useState } from 'react';
import { Button, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text, User } from '@forge/react';
import type { HistoryResponse } from '../app/historySearch';
import { MAX_ISSUES, MAX_PAGES, type OrgContext } from '../app/orgContext';
import { call } from './api';

/**
 * "Who has context?" - organisational context from Atlassian Teamwork Graph for the related
 * prior work that the history search found: the people connected to it, their teams, and
 * other work linked to it. Asked for explicitly, and answered with the viewer's own permissions.
 */
export const OrgContextSection = ({ history }: { history: HistoryResponse }) => {
  const [context, setContext] = useState<OrgContext | 'loading' | 'failed' | undefined>(undefined);

  const issues = history.jira.results.filter((r) => r.item.graphId).slice(0, MAX_ISSUES).map((r) => ({ key: r.item.id, id: r.item.graphId as string }));
  const pages = history.confluence.results.filter((r) => r.item.graphId).slice(0, MAX_PAGES).map((r) => ({ id: r.item.graphId as string, title: r.item.title }));
  if (issues.length === 0 && pages.length === 0) return null;

  const load = async () => {
    setContext('loading');
    try {
      setContext(await call<OrgContext>('getOrgContext', { issues, pages }));
    } catch (e) {
      setContext('failed');
    }
  };

  const ready = context !== undefined && context !== 'loading' && context !== 'failed' ? context : null;

  return (
    <Stack space="space.100">
      <Heading size="small">Who has context?</Heading>
      <Text>{`Asks Atlassian Teamwork Graph who is connected to the related work above (${[issues.length > 0 ? issues.map((i) => i.key).join(', ') : '', pages.length > 0 ? `${pages.length} knowledge ${pages.length === 1 ? 'page' : 'pages'}` : ''].filter((t) => t !== '').join(' and ')}), which teams they are in, and what else is linked to it.`}</Text>
      <Inline space="space.100" alignBlock="center">
        <Button isDisabled={context === 'loading'} onClick={() => void load()}>{context === undefined ? 'Ask Teamwork Graph' : 'Ask again'}</Button>
        {context === 'loading' && <Spinner size="small" label="Asking Teamwork Graph" />}
      </Inline>

      {context === 'failed' && (
        <SectionMessage appearance="error">
          <Text>Teamwork Graph did not answer. This does not mean nobody has context; try again.</Text>
        </SectionMessage>
      )}
      {ready && ready.state !== 'ok' && (
        <SectionMessage appearance="warning">
          <Text>
            {ready.state === 'denied'
              ? 'FieldSignal has not been allowed to read Teamwork Graph for you on this site. An admin can grant the Teamwork Graph permissions for FieldSignal under Connected apps in Atlassian Administration.'
              : ready.state === 'unavailable'
                ? 'Teamwork Graph is not available to FieldSignal on this site.'
                : 'Teamwork Graph returned an error. This does not mean nobody has context; try again.'}
          </Text>
        </SectionMessage>
      )}
      {ready && ready.state === 'ok' && ready.empty && (
        <Text>Teamwork Graph returned no people or linked work for these items that you can see. If the FieldSignal Teamwork Graph permissions were not granted by an admin, results are empty rather than an error.</Text>
      )}

      {ready && ready.state === 'ok' && ready.people.length > 0 && (
        <Stack space="space.100">
          <Text weight="medium">People connected to this prior work</Text>
          {ready.people.map((p) => (
            <Stack key={p.accountId} space="space.025">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <User accountId={p.accountId} />
                {p.teams.map((t) => (
                  <Lozenge key={t.name}>{t.name}</Lozenge>
                ))}
              </Inline>
              {p.connections.map((c) => (
                <Text key={c}>{c}</Text>
              ))}
            </Stack>
          ))}
        </Stack>
      )}

      {ready && ready.state === 'ok' && ready.connectedWork.length > 0 && (
        <Stack space="space.050">
          <Text weight="medium">Other work linked to it</Text>
          {ready.connectedWork.map((w) => (
            <Inline key={`${w.from}-${w.key}`} space="space.100" alignBlock="center" shouldWrap>
              {w.url ? <Link href={w.url} openNewTab>{`${w.key}: ${w.summary}`}</Link> : <Text>{`${w.key}: ${w.summary}`}</Text>}
              {w.status && <Lozenge>{w.status}</Lozenge>}
              <Text>{`linked to ${w.from}`}</Text>
            </Inline>
          ))}
        </Stack>
      )}
      {ready && ready.state === 'ok' && <Text>{ready.caveat}</Text>}
    </Stack>
  );
};
