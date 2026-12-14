import React from 'react';
import { DynamicTable, Heading, Link, Lozenge, SectionMessage, Stack, Text } from '@forge/react';
import type { HistoryResponse, SearchState, SourceOutcome } from '../app/historySearch';
import { closureSourceText, REPORTED_AGAIN_CAVEAT, type ClosureRecurrence } from '../domain/closure';
import { isSyntheticItem, type HistoryResult } from '../domain/history';
import { conceptLabel, formatDate } from './format';

/**
 * Prior Jira investigations and Confluence knowledge for a signal or an issue.
 * Every result was retrieved with the viewing user's own permissions.
 * Wording follows docs/05: results are retrieval matches, never confirmation.
 */


function stateMessage(source: 'jira' | 'confluence', state: SearchState, scope: string): { appearance: 'information' | 'warning' | 'error'; text: string } | null {
  const where = source === 'jira' ? 'Jira' : 'Confluence';
  switch (state) {
    case 'ok':
      return null;
    case 'not_configured':
      return source === 'jira'
        ? { appearance: 'information', text: 'No Jira project is chosen yet. Pick one in FieldSignal Settings to search prior investigations.' }
        : { appearance: 'information', text: 'No Confluence spaces are approved in FieldSignal Settings, so knowledge search is off.' };
    case 'partial':
      return { appearance: 'warning', text: `Only part of the ${where} search completed. The list below may be incomplete; try again.` };
    case 'denied':
      return { appearance: 'warning', text: `You do not have permission to search ${scope}, or have not yet allowed FieldSignal to act for you. History there may exist that you cannot see.` };
    case 'rate_limited':
      return { appearance: 'warning', text: `${where} is limiting requests right now. Try again in a minute.` };
    case 'unavailable':
      return { appearance: 'warning', text: `${where} search is not available to FieldSignal on this site.` };
    default:
      return { appearance: 'error', text: `The ${where} search failed. This does not mean nothing exists; try again.` };
  }
}

/** One sentence per finding. Dates only: what was closed when, and what is dated after it. */
function reportedAgainText(r: ClosureRecurrence, subject: 'records' | 'issue'): string {
  const how = closureSourceText(r.closedSource, r.closedOn);
  if (subject === 'issue') {
    const symptom = r.sharedConcepts.length > 0 ? ` Both describe ${r.sharedConcepts.map(conceptLabel).join(', ').toLowerCase()}.` : '';
    return `was closed on ${r.closedOn} (${how}). This work item was created on ${r.firstAfter}, after that.${symptom}`;
  }
  const span = r.firstAfter === r.lastAfter ? `on ${r.firstAfter}` : `from ${r.firstAfter} to ${r.lastAfter}`;
  const whose = r.relation === 'own_investigation' ? "this signal's own investigation, " : '';
  return `${whose}was closed on ${r.closedOn} (${how}). ${r.after} of ${r.total} complaint records in this signal are dated after that, ${span}.`;
}

/**
 * Shown when complaints, or the issue being viewed, are dated after earlier work on the same
 * symptom was closed. Rendered by the signal page and the issue panel, above everything else.
 */
export const ReportedAgain = ({ items, subject, siteUrl }: { items: ClosureRecurrence[]; subject: 'records' | 'issue'; siteUrl: string }) => {
  if (items.length === 0) return null;
  return (
    <SectionMessage appearance="warning" title="Reported again after closure">
      <Stack space="space.100">
        {items.map((r) => (
          <Text key={`${r.relation}:${r.id}`}>
            <Link href={`${siteUrl}${r.path}`} openNewTab>{`${r.id}: ${r.title}`}</Link>
            {` ${reportedAgainText(r, subject)}`}
          </Text>
        ))}
        <Text>{REPORTED_AGAIN_CAVEAT}</Text>
      </Stack>
    </SectionMessage>
  );
};

const relevanceText = (r: HistoryResult): string =>
  r.score === null ? 'Unranked - insufficient metadata' : `${r.score.toFixed(2)} (${r.coverage})`;

const SourceSection = ({ title, source, outcome, scope, siteUrl }: { title: string; source: 'jira' | 'confluence'; outcome: SourceOutcome; scope: string; siteUrl: string }) => {
  const message = stateMessage(source, outcome.state, scope);
  const searched = outcome.state !== 'not_configured';
  const rows = outcome.results.map((r) => ({
    key: `${r.item.source}:${r.item.id}`,
    cells: [
      {
        key: 'title',
        content: (
          <Stack space="space.050">
            <Text>
              <Link href={`${siteUrl}${r.item.path}`} openNewTab>
                {source === 'jira' ? `${r.item.id}: ${r.item.title}` : r.item.title}
              </Link>
            </Text>
            {isSyntheticItem(r.item) && <Lozenge appearance="moved">Synthetic demo content</Lozenge>}
          </Stack>
        ),
      },
      {
        key: 'kind',
        content: (
          <Stack space="space.050">
            <Text>{[source === 'jira' ? r.item.typeName : r.documentType ?? 'Page', r.item.status, r.item.container].filter(Boolean).join(' / ')}</Text>
            {r.item.closure && <Text>{`Closed ${r.item.closure.closedOn}`}</Text>}
          </Stack>
        ),
      },
      { key: 'date', content: <Text>{r.item.date ? formatDate(r.item.date) : 'Unknown'}</Text> },
      { key: 'score', content: <Text>{relevanceText(r)}</Text> },
      { key: 'why', content: <Text>{r.reasons.join(' ') || 'Retrieved by the search, with no specific matching evidence.'}</Text> },
    ],
  }));

  return (
    <Stack space="space.100">
      <Heading size="small">{title}</Heading>
      {message && (
        <SectionMessage appearance={message.appearance}>
          <Text>{message.text}</Text>
        </SectionMessage>
      )}
      {searched && outcome.results.length === 0 && outcome.state === 'ok' && (
        <Text>{`No accessible match found in ${scope}. This does not mean no prior work exists.`}</Text>
      )}
      {outcome.hiddenLowEvidence > 0 && (
        <Text>
          {`${outcome.hiddenLowEvidence} other ${outcome.hiddenLowEvidence === 1 ? 'item was' : 'items were'} returned by the search but ${outcome.hiddenLowEvidence === 1 ? 'shows' : 'show'} no matching symptom, wording or component, so ${outcome.hiddenLowEvidence === 1 ? 'it is' : 'they are'} not listed.`}
        </Text>
      )}
      {outcome.results.length > 0 && (
        <DynamicTable
          label={title}
          head={{
            cells: [
              { key: 'title', content: source === 'jira' ? 'Work item' : 'Page' },
              { key: 'kind', content: 'Type' },
              { key: 'date', content: 'Updated' },
              { key: 'score', content: 'Ranking score' },
              { key: 'why', content: 'Why it may be relevant' },
            ],
          }}
          rows={rows}
          rowsPerPage={5}
        />
      )}
    </Stack>
  );
};

export const HistoryView = ({ history, siteUrl }: { history: HistoryResponse; siteUrl: string }) => {
  const projectScope = history.searchedProjects.length > 0 ? `project ${history.searchedProjects.join(', ')}` : 'the configured Jira project';
  const spaceScope = history.searchedSpaces.length > 0 ? `space ${history.searchedSpaces.join(', ')}` : 'the approved Confluence spaces';
  const anyResults = history.jira.results.length + history.confluence.results.length > 0;
  return (
    <Stack space="space.200">
      {history.usedFallbackScope && (
        <Text>{`No project is set in FieldSignal Settings, so this searched ${projectScope} only.`}</Text>
      )}
      <SourceSection title="Prior Jira investigations" source="jira" outcome={history.jira} scope={projectScope} siteUrl={siteUrl} />
      <SourceSection title="Confluence knowledge" source="confluence" outcome={history.confluence} scope={spaceScope} siteUrl={siteUrl} />
      {anyResults && (
        <Text>
          Retrieval matches - not confirmation of the same failure mode. The ranking score orders results and is not a probability. You only see items you already have permission to open.
        </Text>
      )}
    </Stack>
  );
};
