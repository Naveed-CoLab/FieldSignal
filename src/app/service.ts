import type { EightDRecord } from './eightD';
import { importCsv, recordKey, type ImportLimits, DEFAULT_LIMITS } from '../domain/csv';
import { extractConcepts } from '../domain/dictionary';
import { DEFAULT_GROUPING, recordId, suggestGroups, type GroupingConfig } from '../domain/grouping';
import type { AliasMap } from '../domain/normalize';
import { TREND_LABEL, weeklyCounts, type WeekBucket } from '../domain/trend';
import type { ConceptMatch, RowError, SourceRecord, SuggestedGroup } from '../domain/types';
import { ChunkedList, type KeyValue } from '../storage/keyValue';

/**
 * Application service: everything the UI and the Rovo actions need, with no Forge imports.
 * All state lives behind the KeyValue interface, so this is fully testable in memory.
 */

export interface AppConfig {
  /** Jira project used for investigations. Empty until an admin configures it. */
  projectKey: string;
  /** Issue type names the admin mapped as investigation types. */
  investigationIssueTypes: string[];
  /** Confluence spaces approved for quality knowledge. Empty means Confluence search is off. */
  confluenceSpaceKeys: string[];
  /** Canonical component -> approved aliases. */
  aliases: Record<string, string[]>;
  /** The single automated write (docs/06A section 2). Off until an admin enables it. */
  recurrenceCommentEnabled: boolean;
}

export const DEFAULT_CONFIG: AppConfig = {
  projectKey: '',
  investigationIssueTypes: [],
  confluenceSpaceKeys: [],
  aliases: {},
  recurrenceCommentEnabled: false,
};

export type ReviewState = 'candidate' | 'reviewed' | 'investigating' | 'resolved' | 'dismissed';

export interface ReviewDecision {
  state: ReviewState;
  reason: string;
  actorAccountId: string;
  decidedAt: string;
}

/**
 * A Jira issue that a person created from, or linked to, a signal.
 * Signal ids change when an import adds records to a group, so the link also keeps the
 * member record ids it was made for and is matched to current signals by overlap.
 */
export interface InvestigationLink {
  issueKey: string;
  signalId: string;
  memberIds: string[];
  how: 'created' | 'linked';
  actorAccountId: string;
  at: string;
}

export interface ImportSummary {
  importId: string;
  fileName: string;
  importedAt: string;
  actorAccountId: string;
  totalRows: number;
  acceptedCount: number;
  duplicateCount: number;
  rejectedCount: number;
  ungroupedMissingComponent: number;
  unknownColumns: string[];
  /** Datasets marked synthetic are labelled as such on every screen. */
  synthetic: boolean;
}

export interface ImportResult {
  summary: ImportSummary | null;
  fileError: string | null;
  rejected: RowError[];
  duplicates: { rowNumber: number; sourceSystem: string; sourceRecordId: string }[];
}

export interface SignalListItem {
  id: string;
  component: string;
  concepts: string[];
  recordCount: number;
  firstObservedAt: string;
  lastObservedAt: string;
  triagePriority: string;
  triageRule: string;
  lowCohesion: boolean;
  state: ReviewState;
  /** Jira issues a person created from or linked to this signal. */
  investigationKeys: string[];
  /**
   * Records found dated after closed work on the same symptom, as of the last time someone checked
   * this signal. 0 when none, or never checked. Carries no issue key, title or date.
   */
  reportedAgainAfterClosure: number;
}

/**
 * What the last check found for one signal. Deliberately holds only counts: the list is shown to
 * everyone who can open the project page, so it must not name an issue they may not be able to open.
 */
export interface ReportedAgainFlag {
  /** From the history search: earlier closed work on the same symptom concept. */
  earlier: number;
  /** From the signal's own investigations. */
  own: number;
  checkedAt: string;
}

export interface SignalDetail {
  group: SuggestedGroup;
  state: ReviewState;
  decision: ReviewDecision | null;
  investigations: InvestigationLink[];
  /** True when every record in the signal is synthetic demonstration data. */
  synthetic: boolean;
  /** How many of the signal's records are synthetic demonstration data. */
  syntheticCount: number;
  records: (SourceRecord & { id: string; concepts: ConceptMatch[] })[];
  borderlineRecords: (SourceRecord & { id: string })[];
  trend: WeekBucket[];
  trendLabel: string;
}

/**
 * The Overview tab: where the complaint records sit and how they move, at a glance.
 * Counts are record volume, never a failure rate.
 */
export interface OverviewData {
  recordCount: number;
  syntheticOnly: boolean;
  syntheticCount: number;
  /** Records that are not in any suggested signal. */
  ungroupedCount: number;
  /** Records that cannot be grouped because the component is missing. */
  missingComponentCount: number;
  firstObservedAt: string | null;
  lastObservedAt: string | null;
  signalCount: number;
  /** Signals at P1 or P2 review priority. */
  reviewSoonCount: number;
  /** Signals with a Jira investigation created or linked. */
  investigatingCount: number;
  /** Signals whose last check found records dated after closed earlier work. */
  reportedAgainCount: number;
  /** Records per component, most first (a Pareto). Component names are canonical. */
  components: { component: string; records: number; inSignals: number }[];
  /** Records in signals per shared symptom, most first. */
  symptoms: { symptom: string; records: number; signals: number }[];
  /** Records per week, all components. */
  weekly: WeekBucket[];
  trendLabel: string;
  /** The largest signals. */
  topSignals: { id: string; component: string; concepts: string[]; records: number; priority: string; state: ReviewState; reportedAgain: boolean }[];
}

const OVERVIEW_TOP = 8;

const KEY = {
  config: 'config',
  records: 'records',
  signals: 'signals',
  imports: 'imports',
  decisions: 'decisions',
  investigations: 'investigations',
  reportedAgain: 'reportedAgain',
  eightD: 'eightDPages',
} as const;

const MAX_LINKS = 500;

/** A link applies to a group when at least half of the records it was made for are still in it. */
function linkApplies(link: InvestigationLink, group: SuggestedGroup): boolean {
  if (link.signalId === group.id) return true;
  if (link.memberIds.length === 0) return false;
  const members = new Set(group.memberIds);
  const kept = link.memberIds.filter((id) => members.has(id)).length;
  return kept * 2 >= link.memberIds.length;
}

/** Sources whose records are synthetic demo data. */
const SYNTHETIC_SOURCES = new Set(['SYNTHETIC_DEMO']);

export class FieldSignalService {
  private records: ChunkedList<SourceRecord>;
  private signals: ChunkedList<SuggestedGroup>;

  constructor(
    private kv: KeyValue,
    private limits: ImportLimits = DEFAULT_LIMITS,
    private now: () => Date = () => new Date(),
  ) {
    this.records = new ChunkedList<SourceRecord>(kv, KEY.records);
    this.signals = new ChunkedList<SuggestedGroup>(kv, KEY.signals);
  }

  // ---- configuration -------------------------------------------------------

  async getConfig(): Promise<AppConfig> {
    return { ...DEFAULT_CONFIG, ...((await this.kv.get<Partial<AppConfig>>(KEY.config)) ?? {}) };
  }

  /** Validates and saves configuration. Returns problems instead of saving when input is invalid. */
  async saveConfig(input: Partial<AppConfig>): Promise<{ config: AppConfig; problems: string[] }> {
    const current = await this.getConfig();
    const next: AppConfig = { ...current, ...input };
    const problems: string[] = [];

    next.projectKey = next.projectKey.trim().toUpperCase();
    if (next.projectKey !== '' && !/^[A-Z][A-Z0-9_]{1,9}$/.test(next.projectKey)) {
      problems.push('Project key must be 2 to 10 characters: letters, digits or underscore, starting with a letter.');
    }
    next.investigationIssueTypes = clean(next.investigationIssueTypes);
    next.confluenceSpaceKeys = clean(next.confluenceSpaceKeys);
    if (next.confluenceSpaceKeys.some((k) => !/^[A-Za-z0-9_~-]{1,255}$/.test(k))) {
      problems.push('Confluence space keys may contain only letters, digits, underscore, hyphen or tilde.');
    }
    if (problems.length > 0) return { config: current, problems };

    await this.kv.set(KEY.config, next);
    // Aliases change which records are comparable, so signals are recomputed.
    if (JSON.stringify(current.aliases) !== JSON.stringify(next.aliases)) await this.recomputeSignals();
    return { config: next, problems };
  }

  /**
   * Add approved component aliases without removing existing ones, then recompute signals
   * if anything changed. Used when the demo dataset is loaded.
   */
  async mergeAliases(aliases: Record<string, string[]>): Promise<void> {
    const config = await this.getConfig();
    const merged: Record<string, string[]> = { ...config.aliases };
    for (const [canonical, list] of Object.entries(aliases)) {
      merged[canonical] = [...new Set([...(merged[canonical] ?? []), ...list])];
    }
    if (JSON.stringify(merged) === JSON.stringify(config.aliases)) return;
    await this.kv.set(KEY.config, { ...config, aliases: merged });
    await this.recomputeSignals();
  }

  // ---- import --------------------------------------------------------------

  /** Validate, de-duplicate and store a CSV file, then recompute suggested groups. */
  async importComplaints(csvText: string, fileName: string, actorAccountId: string): Promise<ImportResult> {
    const existing = await this.records.readAll();
    const existingKeys = new Set(existing.map((r) => recordKey(r.sourceSystem, r.sourceRecordId)));
    const report = importCsv(csvText, existingKeys, this.limits, this.now());

    if (report.fileError) {
      return { summary: null, fileError: report.fileError, rejected: [], duplicates: [] };
    }

    if (report.accepted.length > 0) {
      await this.records.writeAll([...existing, ...report.accepted]);
      await this.recomputeSignals();
    }

    const importedAt = this.now().toISOString();
    const summary: ImportSummary = {
      importId: `imp-${importedAt.replace(/[^0-9]/g, '').slice(0, 14)}`,
      fileName: fileName.slice(0, 200),
      importedAt,
      actorAccountId,
      totalRows: report.totalRows,
      acceptedCount: report.accepted.length,
      duplicateCount: report.duplicates.length,
      rejectedCount: new Set(report.rejected.map((e) => e.rowNumber)).size,
      ungroupedMissingComponent: report.accepted.filter((r) => r.ungroupedReason === 'missing_component').length,
      unknownColumns: report.unknownColumns,
      synthetic: report.accepted.length > 0 && report.accepted.every((r) => SYNTHETIC_SOURCES.has(r.sourceSystem)),
    };
    const history = (await this.kv.get<ImportSummary[]>(KEY.imports)) ?? [];
    await this.kv.set(KEY.imports, [summary, ...history].slice(0, 50));

    return { summary, fileError: null, rejected: report.rejected, duplicates: report.duplicates };
  }

  async listImports(): Promise<ImportSummary[]> {
    return (await this.kv.get<ImportSummary[]>(KEY.imports)) ?? [];
  }

  // ---- signals -------------------------------------------------------------

  private async groupingConfig(): Promise<GroupingConfig> {
    const config = await this.getConfig();
    return { ...DEFAULT_GROUPING, aliases: config.aliases as AliasMap };
  }

  /** Re-run grouping over all stored records. Human decisions are kept by signal id. */
  async recomputeSignals(): Promise<void> {
    const all = await this.records.readAll();
    const { groups } = suggestGroups(all, await this.groupingConfig());
    await this.signals.writeAll(groups);
  }

  private async decisions(): Promise<Record<string, ReviewDecision>> {
    return (await this.kv.get<Record<string, ReviewDecision>>(KEY.decisions)) ?? {};
  }

  async listSignals(): Promise<{ signals: SignalListItem[]; recordCount: number; syntheticOnly: boolean; syntheticCount: number }> {
    const [groups, decisions, all, links, flags] = await Promise.all([
      this.signals.readAll(),
      this.decisions(),
      this.records.readAll(),
      this.investigationLinks(),
      this.reportedAgainFlags(),
    ]);
    return {
      signals: groups.map((g) => ({
        id: g.id,
        component: g.component,
        concepts: g.concepts,
        recordCount: g.memberIds.length,
        firstObservedAt: g.firstObservedAt,
        lastObservedAt: g.lastObservedAt,
        triagePriority: g.triage.priority,
        triageRule: g.triage.rule,
        lowCohesion: g.lowCohesion,
        state: decisions[g.id]?.state ?? 'candidate',
        investigationKeys: links.filter((l) => linkApplies(l, g)).map((l) => l.issueKey),
        reportedAgainAfterClosure: Math.max(flags[g.id]?.earlier ?? 0, flags[g.id]?.own ?? 0),
      })),
      recordCount: all.length,
      syntheticOnly: all.length > 0 && all.every((r) => SYNTHETIC_SOURCES.has(r.sourceSystem)),
      syntheticCount: all.filter((r) => SYNTHETIC_SOURCES.has(r.sourceSystem)).length,
    };
  }

  async getSignal(id: string): Promise<SignalDetail | null> {
    const [groups, decisions, all, links] = await Promise.all([this.signals.readAll(), this.decisions(), this.records.readAll(), this.investigationLinks()]);
    const group = groups.find((g) => g.id === id);
    if (!group) return null;
    const byId = new Map(all.map((r) => [recordId(r), r]));
    const pick = (ids: string[]) =>
      ids
        .map((rid) => byId.get(rid))
        .filter((r): r is SourceRecord => r !== undefined)
        .sort((a, b) => a.observedAt.localeCompare(b.observedAt));

    const members = pick(group.memberIds);
    return {
      group,
      state: decisions[id]?.state ?? 'candidate',
      decision: decisions[id] ?? null,
      investigations: links.filter((l) => linkApplies(l, group)),
      synthetic: members.length > 0 && members.every((r) => SYNTHETIC_SOURCES.has(r.sourceSystem)),
      syntheticCount: members.filter((r) => SYNTHETIC_SOURCES.has(r.sourceSystem)).length,
      records: members.map((r) => ({ ...r, id: recordId(r), concepts: extractConcepts(r.complaintTextOriginal) })),
      borderlineRecords: pick(group.borderlineIds).map((r) => ({ ...r, id: recordId(r) })),
      trend: weeklyCounts(members.map((r) => r.observedAt)),
      trendLabel: TREND_LABEL,
    };
  }

  /** All suggested groups and all stored records, for matching a Jira issue against signals. */
  async signalsAndRecords(): Promise<{ groups: SuggestedGroup[]; records: SourceRecord[] }> {
    const [groups, records] = await Promise.all([this.signals.readAll(), this.records.readAll()]);
    return { groups, records };
  }

  /** Record a human review decision. A reason is required so the decision can be audited. */
  async reviewSignal(id: string, state: ReviewState, reason: string, actorAccountId: string): Promise<{ ok: boolean; problem?: string }> {
    const allowed: ReviewState[] = ['candidate', 'reviewed', 'investigating', 'resolved', 'dismissed'];
    if (!allowed.includes(state)) return { ok: false, problem: 'Unknown review state.' };
    if (reason.trim().length < 3) return { ok: false, problem: 'Please give a short reason for this decision.' };
    const groups = await this.signals.readAll();
    if (!groups.some((g) => g.id === id)) return { ok: false, problem: 'Signal not found. It may have changed after a new import.' };
    const decisions = await this.decisions();
    decisions[id] = { state, reason: reason.trim().slice(0, 500), actorAccountId, decidedAt: this.now().toISOString() };
    await this.kv.set(KEY.decisions, decisions);
    return { ok: true };
  }

  // ---- overview ------------------------------------------------------------------

  async overview(): Promise<OverviewData> {
    const [groups, decisions, all, links, flags, config] = await Promise.all([
      this.signals.readAll(),
      this.decisions(),
      this.records.readAll(),
      this.investigationLinks(),
      this.reportedAgainFlags(),
      this.getConfig(),
    ]);
    // Component names in records are as supplied; signals use the canonical name. Map aliases to it.
    const canonical = new Map<string, string>();
    for (const [name, aliases] of Object.entries(config.aliases)) {
      canonical.set(name.trim().toLowerCase(), name);
      for (const a of aliases) canonical.set(a.trim().toLowerCase(), name);
    }
    const nameOf = (raw: string) => canonical.get(raw.trim().toLowerCase()) ?? raw.trim();

    const grouped = new Set(groups.flatMap((g) => g.memberIds));
    const byComponent = new Map<string, { records: number; inSignals: number }>();
    for (const r of all) {
      if (!r.componentName) continue;
      const c = nameOf(r.componentName);
      const row = byComponent.get(c) ?? { records: 0, inSignals: 0 };
      row.records++;
      if (grouped.has(recordId(r))) row.inSignals++;
      byComponent.set(c, row);
    }
    const bySymptom = new Map<string, { records: number; signals: number }>();
    for (const g of groups) {
      for (const concept of g.concepts.length > 0 ? g.concepts : ['__wording_only__']) {
        const row = bySymptom.get(concept) ?? { records: 0, signals: 0 };
        row.records += g.memberIds.length;
        row.signals++;
        bySymptom.set(concept, row);
      }
    }
    const dates = all.map((r) => r.observedAt).filter((d) => !Number.isNaN(Date.parse(d))).sort();
    const stateOf = (id: string): ReviewState => decisions[id]?.state ?? 'candidate';
    const flagged = (id: string) => Math.max(flags[id]?.earlier ?? 0, flags[id]?.own ?? 0) > 0;

    return {
      recordCount: all.length,
      syntheticOnly: all.length > 0 && all.every((r) => SYNTHETIC_SOURCES.has(r.sourceSystem)),
      syntheticCount: all.filter((r) => SYNTHETIC_SOURCES.has(r.sourceSystem)).length,
      ungroupedCount: all.filter((r) => !grouped.has(recordId(r))).length,
      missingComponentCount: all.filter((r) => r.ungroupedReason === 'missing_component').length,
      firstObservedAt: dates[0] ?? null,
      lastObservedAt: dates[dates.length - 1] ?? null,
      signalCount: groups.length,
      reviewSoonCount: groups.filter((g) => g.triage.priority === 'P1' || g.triage.priority === 'P2').length,
      investigatingCount: groups.filter((g) => links.some((l) => linkApplies(l, g))).length,
      reportedAgainCount: groups.filter((g) => flagged(g.id)).length,
      components: [...byComponent.entries()]
        .map(([component, v]) => ({ component, ...v }))
        .sort((a, b) => b.records - a.records || a.component.localeCompare(b.component))
        .slice(0, OVERVIEW_TOP),
      symptoms: [...bySymptom.entries()]
        .map(([symptom, v]) => ({ symptom, ...v }))
        .sort((a, b) => b.records - a.records || a.symptom.localeCompare(b.symptom))
        .slice(0, OVERVIEW_TOP),
      weekly: weeklyCounts(dates),
      trendLabel: TREND_LABEL,
      topSignals: [...groups]
        .sort((a, b) => b.memberIds.length - a.memberIds.length || a.id.localeCompare(b.id))
        .slice(0, 5)
        .map((g) => ({
          id: g.id,
          component: g.component,
          concepts: g.concepts,
          records: g.memberIds.length,
          priority: g.triage.priority,
          state: stateOf(g.id),
          reportedAgain: flagged(g.id),
        })),
    };
  }

  // ---- reported again after closure ---------------------------------------------

  private async reportedAgainFlags(): Promise<Record<string, ReportedAgainFlag>> {
    return (await this.kv.get<Record<string, ReportedAgainFlag>>(KEY.reportedAgain)) ?? {};
  }

  /**
   * Remember, for the signal list, how many records a check found dated after closed work.
   * A count of 0 clears that source. Flags of signals that no longer exist are dropped.
   */
  async noteReportedAgain(signalId: string, source: 'earlier' | 'own', after: number): Promise<void> {
    const [groups, flags] = await Promise.all([this.signals.readAll(), this.reportedAgainFlags()]);
    const current = new Set(groups.map((g) => g.id));
    if (!current.has(signalId)) return;
    const count = Math.max(0, Math.floor(after));
    const previous = flags[signalId];
    const stale = Object.keys(flags).some((id) => !current.has(id));
    if (!stale && (previous?.[source] ?? 0) === count) return;
    const kept: Record<string, ReportedAgainFlag> = {};
    for (const [id, flag] of Object.entries(flags)) if (current.has(id)) kept[id] = flag;
    const next: ReportedAgainFlag = { earlier: previous?.earlier ?? 0, own: previous?.own ?? 0, checkedAt: this.now().toISOString() };
    next[source] = count;
    if (next.earlier === 0 && next.own === 0) delete kept[signalId];
    else kept[signalId] = next;
    await this.kv.set(KEY.reportedAgain, kept);
  }

  // ---- 8D draft pages created from signals --------------------------------------

  /** The 8D draft page FieldSignal created for a signal, if it recorded one. */
  async eightDPage(signalId: string): Promise<EightDRecord | null> {
    return ((await this.kv.get<Record<string, EightDRecord>>(KEY.eightD)) ?? {})[signalId] ?? null;
  }

  /** Record (or, with null, forget) the 8D draft page for a signal. The page itself is never touched. */
  async setEightDPage(signalId: string, record: EightDRecord | null): Promise<void> {
    const all = { ...((await this.kv.get<Record<string, EightDRecord>>(KEY.eightD)) ?? {}) };
    if (record) all[signalId] = record;
    else delete all[signalId];
    await this.kv.set(KEY.eightD, all);
  }

  // ---- investigations linked to signals ----------------------------------------

  async investigationLinks(): Promise<InvestigationLink[]> {
    return (await this.kv.get<InvestigationLink[]>(KEY.investigations)) ?? [];
  }

  /** Signals (by current id) that an issue was created from or linked to. */
  async signalsForIssue(issueKey: string): Promise<{ signalId: string; how: InvestigationLink['how'] }[]> {
    const [groups, links] = await Promise.all([this.signals.readAll(), this.investigationLinks()]);
    const mine = links.filter((l) => l.issueKey === issueKey);
    const out: { signalId: string; how: InvestigationLink['how'] }[] = [];
    for (const g of groups) {
      const link = mine.find((l) => linkApplies(l, g));
      if (link) out.push({ signalId: g.id, how: link.how });
    }
    return out;
  }

  /** Record that an issue belongs to a signal. Returns false when that pair is already recorded. */
  async addInvestigationLink(signalId: string, issueKey: string, how: InvestigationLink['how'], actorAccountId: string): Promise<boolean> {
    const [groups, links] = await Promise.all([this.signals.readAll(), this.investigationLinks()]);
    const group = groups.find((g) => g.id === signalId);
    if (!group) return false;
    if (links.some((l) => l.issueKey === issueKey && linkApplies(l, group))) return false;
    const link: InvestigationLink = { issueKey, signalId, memberIds: group.memberIds, how, actorAccountId, at: this.now().toISOString() };
    await this.kv.set(KEY.investigations, [link, ...links].slice(0, MAX_LINKS));
    return true;
  }

  /** Forget a link. This never touches the Jira issue itself. */
  async removeInvestigationLink(signalId: string, issueKey: string): Promise<boolean> {
    const [groups, links] = await Promise.all([this.signals.readAll(), this.investigationLinks()]);
    const group = groups.find((g) => g.id === signalId);
    const kept = links.filter((l) => !(l.issueKey === issueKey && (l.signalId === signalId || (group !== undefined && linkApplies(l, group)))));
    if (kept.length === links.length) return false;
    await this.kv.set(KEY.investigations, kept);
    return true;
  }

  /** Records that could not be grouped because a required field is missing. Never guessed. */
  async listIncompleteRecords(limit = 50): Promise<{ id: string; sourceRecordId: string; observedAt: string; text: string }[]> {
    const all = await this.records.readAll();
    return all
      .filter((r) => r.ungroupedReason === 'missing_component')
      .slice(0, Math.max(1, Math.min(limit, 200)))
      .map((r) => ({ id: recordId(r), sourceRecordId: r.sourceRecordId, observedAt: r.observedAt, text: r.complaintTextOriginal }));
  }

  /** Remove all imported records and derived signals. Used by "Remove demo data". */
  async clearData(): Promise<void> {
    await this.records.clear();
    await this.signals.clear();
    await this.kv.delete(KEY.decisions);
    await this.kv.delete(KEY.imports);
    // Links point at signals that no longer exist. The Jira issues themselves are left alone.
    await this.kv.delete(KEY.investigations);
    await this.kv.delete(KEY.reportedAgain);
  }
}

const clean = (values: string[] | undefined): string[] => [...new Set((values ?? []).map((v) => v.trim()).filter((v) => v !== ''))];

/**
 * The UI Kit file picker hands over file content as a string. Its exact encoding is not
 * documented in the type definitions, so accept a data URL, bare base64 or plain text.
 */
export function decodeFileData(data: string): string {
  const dataUrl = /^data:[^,]*?(;base64)?,/.exec(data);
  if (dataUrl) {
    const body = data.slice(dataUrl[0].length);
    return dataUrl[1] ? fromBase64(body) : decodeURIComponent(body);
  }
  const compact = data.replace(/\s+/g, '');
  const looksBase64 = compact.length > 0 && compact.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(compact);
  // A real CSV contains commas and line breaks, which base64 never does.
  if (looksBase64 && !data.includes(',')) return fromBase64(compact);
  return data;
}

function fromBase64(b64: string): string {
  const binary = atob(b64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8').decode(bytes);
}
