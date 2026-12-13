import React, { useCallback, useEffect, useState } from 'react';
import { call } from './api';
import { Box, Button, ButtonGroup, DynamicTable, Heading, Inline, Label, BarChart, Lozenge, SectionMessage, Spinner, Stack, Tag, TagGroup, Text, TextArea } from '@forge/react';
import type { HistoryResponse } from '../app/historySearch';
import type { ReviewState, SignalDetail } from '../app/service';
import { HistoryView } from './HistoryView';
import { InvestigationSection } from './InvestigationSection';
import { OrgContextSection } from './OrgContextSection';
import { CANDIDATE_CAVEAT, conceptLabel, formatDate, shortRecordId, stateAppearance, stateLabel, triageAppearance, triageLabel } from './format';

/** Evidence view for one suggested signal: what was grouped, why, and the human review controls. */
export const SignalDetailView = ({ id, onBack, siteUrl, projectKey }: { id: string; onBack: () => void; siteUrl: string; projectKey: string | null }) => {
  const [detail, setDetail] = useState<SignalDetail | null | undefined>(undefined);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  // undefined = not searched yet, 'loading', 'failed', or the response.
  const [history, setHistory] = useState<HistoryResponse | 'loading' | 'failed' | undefined>(undefined);

  const findHistory = async () => {
    setHistory('loading');
    try {
      const result = await call<HistoryResponse | null>('getSignalHistory', { id, projectKey: projectKey ?? '' });
      setHistory(result ?? 'failed');
    } catch (e) {
      setHistory('failed');
    }
  };

  const load = useCallback(async () => {
    try {
      setDetail(await call<SignalDetail | null>('getSignal', { id }));
    } catch (e) {
      setDetail(null);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const review = async (state: ReviewState) => {
    setSaving(true);
    setMessage(null);
    try {
      const result = await call<{ ok: boolean; problem?: string }>('reviewSignal', { id, state, reason });
      setMessage(result.ok ? { ok: true, text: `Marked as ${stateLabel(state).toLowerCase()}.` } : { ok: false, text: result.problem ?? 'The decision was not saved.' });
      if (result.ok) {
        setReason('');
        await load();
      }
    } catch (e) {
      setMessage({ ok: false, text: 'The decision was not saved. Try again.' });
    }
    setSaving(false);
  };

  if (detail === undefined) return <Spinner size="large" label="Loading signal" />;
  if (detail === null) {
    return (
      <Stack space="space.200">
        <Button appearance="subtle" onClick={onBack}>Back to signals</Button>
        <SectionMessage appearance="warning" title="Signal not found">
          <Text>This signal is no longer available. It may have changed after a new import.</Text>
        </SectionMessage>
      </Stack>
    );
  }

  const { group } = detail;
  const calibrated = group.versions.thresholdSource === 'calibrated';

  const recordRows = detail.records.map((r) => ({
    key: r.id,
    cells: [
      { key: 'id', content: <Text weight="medium">{shortRecordId(r.id)}</Text> },
      { key: 'date', content: <Text>{formatDate(r.observedAt)}</Text> },
      { key: 'text', content: <Text>{r.complaintTextOriginal}</Text> },
      {
        key: 'mapped',
        content: <Text>{r.concepts.map((c) => `"${c.matchedPhrase}"`).join(', ') || 'No dictionary phrase'}</Text>,
      },
      { key: 'model', content: <Text>{[r.productFamily, r.modelCode].filter(Boolean).join(' / ') || 'Not supplied'}</Text> },
    ],
  }));

  const pairRows = group.pairs.slice(0, 25).map((p) => ({
    key: `${p.a}|${p.b}`,
    cells: [
      { key: 'pair', content: <Text>{`${shortRecordId(p.a)} and ${shortRecordId(p.b)}`}</Text> },
      { key: 'score', content: <Text weight="medium">{p.composite.toFixed(2)}</Text> },
      { key: 'concept', content: <Text>{p.lexicalFallback ? 'none (wording only)' : p.conceptMatch.toFixed(2)}</Text> },
      { key: 'word', content: <Text>{p.wordSimilarity.toFixed(2)}</Text> },
      { key: 'char', content: <Text>{p.charSimilarity.toFixed(2)}</Text> },
    ],
  }));

  return (
    <Stack space="space.300">
      <Inline space="space.200" alignBlock="center">
        <Button appearance="subtle" onClick={onBack}>Back to signals</Button>
        <Heading size="large">{`${group.id} - ${group.component}`}</Heading>
        <Lozenge appearance={stateAppearance(detail.state)}>{stateLabel(detail.state)}</Lozenge>
        <Lozenge appearance={triageAppearance(group.triage.priority)}>{triageLabel(group.triage.priority)}</Lozenge>
      </Inline>

      <SectionMessage appearance="information" title="Why these records were grouped">
        <Text>{group.explanation}</Text>
        <Text>{CANDIDATE_CAVEAT}</Text>
      </SectionMessage>

      {group.lowCohesion && (
        <SectionMessage appearance="warning" title="Review this group carefully">
          <Text>Some records are linked only through other records, not directly to each other. Consider splitting before confirming.</Text>
        </SectionMessage>
      )}

      <Stack space="space.100">
        <Heading size="small">Shared symptom</Heading>
        {group.concepts.length > 0 ? (
          <TagGroup>
            {group.concepts.map((c) => (
              <Tag key={c} text={conceptLabel(c)} />
            ))}
          </TagGroup>
        ) : (
          <Text>No curated symptom concept applied. The suggestion is based on similar wording only.</Text>
        )}
        <Text>{`Triage rule that fired: ${group.triage.rule}`}</Text>
        <Text>
          {`Observed ${formatDate(group.firstObservedAt)} to ${formatDate(group.lastObservedAt)}. Pair scores from ${group.weakestPair.toFixed(2)} to ${group.strongestPair.toFixed(2)}. ` +
            `${calibrated ? 'Calibrated' : 'Uncalibrated starting'} threshold ${group.versions.threshold}. Engine ${group.versions.engine}, dictionary ${group.versions.dictionary}.`}
        </Text>
      </Stack>

      <Stack space="space.100">
        <Heading size="small">{`Records in this signal (${detail.records.length})`}</Heading>
        <DynamicTable
          label="Original records"
          head={{
            cells: [
              { key: 'id', content: 'Record' },
              { key: 'date', content: 'Observed' },
              { key: 'text', content: 'Original complaint text' },
              { key: 'mapped', content: 'Phrase mapped by dictionary' },
              { key: 'model', content: 'Product' },
            ],
          }}
          rows={recordRows}
          rowsPerPage={10}
        />
      </Stack>

      {detail.borderlineRecords.length > 0 && (
        <Stack space="space.100">
          <Heading size="small">Possible related records (not included)</Heading>
          {detail.borderlineRecords.map((r) => (
            <Text key={r.id}>{`${shortRecordId(r.id)} (${formatDate(r.observedAt)}): ${r.complaintTextOriginal}`}</Text>
          ))}
        </Stack>
      )}

      {detail.trend.length > 1 && (
        <Stack space="space.100">
          <Heading size="small">Records per week</Heading>
          <BarChart
            data={detail.trend}
            xAccessor="weekStart"
            yAccessor="count"
            title="Weekly record count"
            subtitle={`${detail.trendLabel}. No denominator is available, so no rate is shown.`}
            height={260}
          />
        </Stack>
      )}

      <Stack space="space.100">
        <Heading size="small">Pair evidence</Heading>
        <DynamicTable
          label="Pair-level scores, strongest first"
          head={{
            cells: [
              { key: 'pair', content: 'Record pair' },
              { key: 'score', content: 'Combined score' },
              { key: 'concept', content: 'Symptom concept match' },
              { key: 'word', content: 'Word similarity' },
              { key: 'char', content: 'Character similarity' },
            ],
          }}
          rows={pairRows}
          rowsPerPage={10}
        />
        <Text>Scores order and explain suggestions. They are not probabilities.</Text>
      </Stack>

      <Stack space="space.100">
        <Heading size="small">Have we investigated something like this before?</Heading>
        <Text>Searches the configured Jira project and approved Confluence spaces with your own permissions.</Text>
        <Inline space="space.100" alignBlock="center">
          <Button isDisabled={history === 'loading'} onClick={() => void findHistory()}>
            {history === undefined ? 'Find previous investigations' : 'Search again'}
          </Button>
          {history === 'loading' && <Spinner size="small" label="Searching Jira and Confluence" />}
        </Inline>
        {history === 'failed' && (
          <SectionMessage appearance="error">
            <Text>The search did not complete. This does not mean nothing exists. If Jira asked you to allow access, accept and search again.</Text>
          </SectionMessage>
        )}
        {history !== undefined && history !== 'loading' && history !== 'failed' && <HistoryView history={history} siteUrl={siteUrl} />}
        {history !== undefined && history !== 'loading' && history !== 'failed' && <OrgContextSection history={history} />}
      </Stack>

      <InvestigationSection detail={detail} siteUrl={siteUrl} projectKey={projectKey} onChanged={load} />

      <Box>
        <Stack space="space.100">
          <Heading size="small">Human review</Heading>
          {detail.decision && (
            <Text>{`Last decision: ${stateLabel(detail.decision.state)} on ${formatDate(detail.decision.decidedAt)} - "${detail.decision.reason}"`}</Text>
          )}
          <Label labelFor="review-reason">Reason for your decision (required)</Label>
          <TextArea id="review-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: same symptom across nine records, worth one investigation" />
          <ButtonGroup label="Review actions">
            <Button appearance="primary" isDisabled={saving} onClick={() => void review('reviewed')}>Confirm as investigation candidate</Button>
            <Button isDisabled={saving} onClick={() => void review('dismissed')}>Dismiss</Button>
            <Button appearance="subtle" isDisabled={saving} onClick={() => void review('candidate')}>Reset to candidate</Button>
          </ButtonGroup>
          {message && (
            <SectionMessage appearance={message.ok ? 'success' : 'error'}>
              <Text>{message.text}</Text>
            </SectionMessage>
          )}
          <Text>Confirming means these records warrant one shared investigation. It does not confirm a root cause.</Text>
        </Stack>
      </Box>
    </Stack>
  );
};
