import { closureSourceText, REPORTED_AGAIN_CAVEAT } from '../domain/closure';
import type { AliasMap } from '../domain/normalize';
import type { DemoPagePort } from './demoPages';
import { findHistory, queryForSignal, type AtlassianPort, type HistoryResponse } from './historySearch';
import { INVESTIGATION_UNKNOWNS, symptomText } from './investigations';
import { MAX_ISSUES, MAX_PAGES, ORG_CONTEXT_CAVEAT, type OrgContext, type OrgContextRequest } from './orgContext';
import type { FieldSignalService, SignalDetail } from './service';

/**
 * "Draft 8D report in Confluence" for one signal (docs/SOURCES_AND_DECISIONS.md D79).
 * No Forge imports. Runs only when a person previews and then confirms. Nothing here is called by
 * a trigger or by the Rovo agent.
 *
 * The page is a starting point for the team, not the 8D record: FieldSignal fills in what the data
 * supports (D0 summary, D2 problem description with the evidence, earlier work for D4, recurrence
 * after closure for D7, and the people Teamwork Graph connects to that earlier work as candidates
 * for D1) and leaves every judgement (team, containment, root cause, actions) marked TO DO.
 * People are named in plain text: nobody is mentioned or notified.
 */

export type Cell = string | { text: string; href: string };

export interface EightDSection {
  heading: string;
  /** drafted: FieldSignal filled this from the data. to_do: left for the team. */
  status: 'drafted' | 'to_do';
  lines: string[];
  table?: { headers: string[]; rows: Cell[][] };
  /** Lines shown after the table. */
  after?: string[];
}

export interface EightDDraft {
  spaceKey: string;
  title: string;
  /** Shown in an information panel at the top of the page. */
  notice: string[];
  sections: EightDSection[];
  /** Counts for the preview, so the person sees what went in without reading the whole page. */
  summary: { records: number; earlierWork: string[]; knowledgePages: number; people: string[]; reportedAgain: string[] };
}

export interface EightDRecord {
  pageId: string;
  title: string;
  spaceKey: string;
  createdAt: string;
  createdBy: string;
}

export interface EightDInputs {
  history: HistoryResponse | null;
  org: OrgContext | null;
  /** https://<site>.atlassian.net, or '' when it is not known; then items are named without links. */
  siteUrl: string;
  /** YYYY-MM-DD */
  today: string;
}

const MAX_EVIDENCE = 12;
const MAX_WORDING = 280;
const MAX_EARLIER = 5;
const MAX_KNOWLEDGE = 3;
const day = (iso: string) => iso.slice(0, 10);
const shortId = (id: string) => id.split('\u0000').pop() ?? id;
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const SITE_URL = /^https:\/\/[a-z0-9][a-z0-9-]*\.(atlassian\.net|jira\.com|jira-dev\.com)$/i;

/** Only a plain Atlassian site address is used to build links; anything else is dropped. */
export const safeSiteUrl = (value: unknown): string => (typeof value === 'string' && SITE_URL.test(value.trim()) ? value.trim() : '');

const link = (siteUrl: string, text: string, path: string): Cell => (siteUrl !== '' && path.startsWith('/') ? { text, href: `${siteUrl}${path}` } : text);

const uniqueValues = (values: (string | null | undefined)[], max: number): string[] => {
  const seen: string[] = [];
  for (const v of values) {
    const t = (v ?? '').trim();
    if (t !== '' && !seen.includes(t)) seen.push(t);
  }
  return seen.length > max ? [...seen.slice(0, max), `and ${seen.length - max} more`] : seen;
};

function modelsText(detail: SignalDetail): string {
  const byModel = new Map<string, Set<number>>();
  for (const r of detail.records) {
    const model = (r.modelCode ?? r.productFamily ?? '').trim();
    if (model === '') continue;
    const years = byModel.get(model) ?? new Set<number>();
    if (r.modelYear) years.add(r.modelYear);
    byModel.set(model, years);
  }
  const parts = [...byModel.entries()].map(([model, years]) => (years.size > 0 ? `${model} (${[...years].sort().join(', ')})` : model));
  return parts.length === 0 ? 'Not stated in the records' : uniqueValues(parts, 6).join('; ');
}

/** "9 records in 8 of 10 weeks, at most 2 in one week (week of 2026-10-26). Record volume, not a failure rate." */
function weeklyText(detail: SignalDetail): string {
  const weeks = detail.trend;
  if (weeks.length === 0) return 'No dated records.';
  const busy = weeks.filter((w) => w.count > 0).length;
  const peak = weeks.reduce((best, w) => (w.count > best.count ? w : best), weeks[0]!);
  return `${plural(detail.records.length, 'record', 'records')} in ${busy} of ${weeks.length} weeks, at most ${peak.count} in one week (week of ${day(peak.weekStart)}). Record volume, not a failure rate.`;
}

export const eightDTitle = (detail: SignalDetail): string =>
  clip(`${detail.synthetic ? 'SYNTHETIC DEMO DATA: ' : ''}8D draft: ${symptomText(detail)} on ${detail.group.component} (${detail.group.id})`, 250);

/** The exact page that would be created. Shown to the person, in summary, before they confirm. */
export function buildEightDDraft(detail: SignalDetail, spaceKey: string, inputs: EightDInputs): EightDDraft {
  const g = detail.group;
  const n = detail.records.length;
  const siteUrl = safeSiteUrl(inputs.siteUrl);
  const history = inputs.history;
  const parts = uniqueValues(detail.records.map((r) => r.partNumber), 6);

  const notice = [
    `Prepared by FieldSignal on ${inputs.today} from candidate signal ${g.id}. A candidate signal is a suggestion for review. It is not a confirmed defect, root cause, supplier fault or safety finding.`,
    ...(detail.synthetic
      ? ['The complaint records behind this signal are synthetic demonstration data, not real complaints.']
      : detail.syntheticCount > 0
        ? [`${detail.syntheticCount} of the ${n} complaint records behind this signal are synthetic demonstration data, not real complaints.`]
        : []),
    'Sections marked TO DO are for the team. FieldSignal does not choose the team, containment, root cause or actions. Formal 8D and CAPA records stay in your QMS: this page is a starting point, not the record.',
    'Earlier work and people were found with the permissions of the person who created this page, so some readers may not be able to open every item.',
  ];

  // ---- D0
  const d0: EightDSection = {
    heading: 'D0 Signal summary',
    status: 'drafted',
    lines: [],
    table: {
      headers: ['Field', 'Value'],
      rows: [
        ['Signal', g.id],
        ['Component', g.component],
        ['Symptom', symptomText(detail)],
        ['Complaint records', detail.syntheticCount > 0 && !detail.synthetic ? `${n} (${detail.syntheticCount} synthetic)` : String(n)],
        ['First and latest record', `${day(g.firstObservedAt)} to ${day(g.lastObservedAt)}`],
        ['Records per week', weeklyText(detail)],
        ['Models (model years)', modelsText(detail)],
        ['Part numbers', parts.length > 0 ? parts.join(', ') : 'Not stated in the records'],
        ['Review priority', `${g.triage.rule} This is a review priority, not a safety severity.`],
        ['Jira investigation', detail.investigations.length > 0 ? detail.investigations.map((l) => l.issueKey).join(', ') : 'None yet'],
      ],
    },
  };

  // ---- D1
  const org = inputs.org;
  const people = org?.state === 'ok' ? org.people : [];
  const d1: EightDSection = {
    heading: 'D1 Team',
    status: 'to_do',
    lines: ['Choose the team. FieldSignal does not assign anyone.'],
  };
  if (people.length > 0) {
    d1.lines.push(`People connected to the earlier work found below, as candidates to ask. ${ORG_CONTEXT_CAVEAT} Nobody was mentioned or notified.`);
    d1.table = {
      headers: ['Person', 'Connection to earlier work', 'Teams'],
      rows: people.map((p) => [p.name, p.connections.join('; '), p.teams.length > 0 ? p.teams.map((t) => t.name).join(', ') : 'None recorded']),
    };
  } else if (!history || (history.jira.results.length === 0 && history.confluence.results.length === 0)) {
    d1.lines.push('No related earlier work was found, so Teamwork Graph had nobody to suggest.');
  } else if (!org || org.state === 'ok' || org.state === 'nothing_to_check') {
    d1.lines.push('Teamwork Graph recorded nobody connected to the earlier work found below. Add people yourself.');
  } else {
    d1.lines.push(`Teamwork Graph could not be asked (${org.state}). Add people yourself.`);
  }

  // ---- D2
  const shown = detail.records.slice(0, MAX_EVIDENCE);
  // The part number column appears only when some record states one.
  const withParts = shown.some((r) => (r.partNumber ?? '').trim() !== '');
  const d2: EightDSection = {
    heading: 'D2 Problem description',
    status: 'drafted',
    lines: [
      `What: ${plural(n, 'complaint record describes', 'complaint records describe')} ${symptomText(detail)}.`,
      `Where: component "${g.component}". Models: ${modelsText(detail)}.${parts.length > 0 ? ` Part numbers stated: ${parts.join(', ')}.` : ''}`,
      `When: first record ${day(g.firstObservedAt)}, latest ${day(g.lastObservedAt)}. ${weeklyText(detail)}`,
      'How many: this is record volume, not a failure rate. No units-in-service data is available.',
      `Why these records were grouped: ${g.explanation}`,
    ],
    table: {
      headers: ['Record', 'Date', 'Model', ...(withParts ? ['Part number'] : []), 'Complaint wording (as received)'],
      rows: shown.map((r) => [
        shortId(r.id),
        day(r.observedAt),
        [r.modelCode ?? r.productFamily ?? '', r.modelYear ? String(r.modelYear) : ''].filter((t) => t !== '').join(' ') || '-',
        ...(withParts ? [r.partNumber ?? '-'] : []),
        clip(r.complaintTextOriginal, MAX_WORDING),
      ]),
    },
    after: n > shown.length ? [`${n - shown.length} more records are listed in FieldSignal under signal ${g.id}.`] : [],
  };

  // ---- D4
  const d4: EightDSection = { heading: 'D4 Root cause', status: 'to_do', lines: ['Root cause is not known. FieldSignal does not suggest one.'] };
  const earlier = history?.jira.results.slice(0, MAX_EARLIER) ?? [];
  const knowledge = history?.confluence.results.slice(0, MAX_KNOWLEDGE) ?? [];
  if (!history) {
    d4.lines.push('The search for earlier work did not run. This does not mean nothing exists.');
  } else {
    if (earlier.length > 0) {
      d4.lines.push('Read the earlier investigations first (found by the history search, strongest evidence first):');
      d4.table = {
        headers: ['Earlier work', 'Status', 'Closed', 'Why it may be related'],
        rows: earlier.map((r) => [
          link(siteUrl, `${r.item.id}: ${clip(r.item.title, 120)}`, r.item.path),
          r.item.status ?? '-',
          r.item.closure ? r.item.closure.closedOn : 'Not closed',
          r.reasons.join(' '),
        ]),
      };
    } else if (history.jira.state === 'ok' || history.jira.state === 'not_configured') {
      d4.lines.push(`No related earlier Jira work was found${history.searchedProjects.length > 0 ? ` in ${history.searchedProjects.join(', ')}` : ''}. This does not mean nothing exists.`);
    } else {
      d4.lines.push(`The Jira search did not complete (${history.jira.state}). This does not mean nothing exists.`);
    }
    const after: string[] = [];
    if (knowledge.length > 0) {
      after.push(`Knowledge pages to read: ${knowledge.map((r) => `${r.item.title}${r.documentType ? ` (${r.documentType})` : ''}`).join('; ')}.`);
    } else if (history.confluence.state !== 'ok' && history.confluence.state !== 'not_configured') {
      after.push(`The Confluence search did not complete (${history.confluence.state}). This does not mean nothing exists.`);
    }
    d4.after = after;
  }

  // ---- D7
  const reportedAgain = history?.reportedAgain ?? [];
  const d7: EightDSection = { heading: 'D7 Prevent recurrence', status: 'to_do', lines: [] };
  if (reportedAgain.length > 0) {
    d7.lines.push('Complaints on this symptom are dated after earlier work on it was closed. Before reusing the earlier actions, check whether these reports have the same cause.');
    for (const r of reportedAgain) {
      d7.lines.push(
        `${r.id} (${clip(r.title, 120)}) was closed on ${r.closedOn}, ${closureSourceText(r.closedSource, r.closedOn)}. ${r.after} of the ${r.total} complaint records in this signal are dated after that day, the first on ${r.firstAfter}.`,
      );
    }
    d7.lines.push(REPORTED_AGAIN_CAVEAT);
  } else {
    d7.lines.push('To be completed by the team.');
  }

  const todo = (heading: string): EightDSection => ({ heading, status: 'to_do', lines: ['To be completed by the team.'] });

  return {
    spaceKey,
    title: eightDTitle(detail),
    notice,
    sections: [
      d0,
      d1,
      d2,
      todo('D3 Interim containment'),
      d4,
      todo('D5 Permanent corrective actions'),
      todo('D6 Implement and validate the corrective actions'),
      d7,
      todo('D8 Close and recognise the team'),
      { heading: 'Unknowns', status: 'drafted', lines: INVESTIGATION_UNKNOWNS },
      {
        heading: 'Source',
        status: 'drafted',
        lines: [`FieldSignal signal ${g.id}. Engine ${g.versions.engine}, dictionary ${g.versions.dictionary}. Created from the Investigation section of the signal page.`],
      },
    ],
    summary: {
      records: n,
      earlierWork: earlier.map((r) => r.item.id),
      knowledgePages: knowledge.length,
      people: people.map((p) => p.name),
      reportedAgain: reportedAgain.map((r) => `${r.id} closed ${r.closedOn}: ${r.after} of ${r.total} records after`),
    },
  };
}

// ---- Confluence storage format ------------------------------------------------------------------

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const cellHtml = (cell: Cell) => (typeof cell === 'string' ? escapeHtml(cell) : `<a href="${escapeHtml(cell.href)}">${escapeHtml(cell.text)}</a>`);

const statusMacro = (status: EightDSection['status']) =>
  `<ac:structured-macro ac:name="status"><ac:parameter ac:name="colour">${status === 'drafted' ? 'Blue' : 'Grey'}</ac:parameter>` +
  `<ac:parameter ac:name="title">${status === 'drafted' ? 'Drafted by FieldSignal' : 'To do'}</ac:parameter></ac:structured-macro>`;

/** Page body in Confluence storage format. Every value is escaped; links only to the site itself. */
export function eightDHtml(draft: EightDDraft): string {
  const out: string[] = [];
  out.push(`<ac:structured-macro ac:name="info"><ac:rich-text-body>${draft.notice.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}</ac:rich-text-body></ac:structured-macro>`);
  for (const s of draft.sections) {
    const isD = /^D\d/.test(s.heading);
    out.push(`<h2>${escapeHtml(s.heading)}${isD ? ` ${statusMacro(s.status)}` : ''}</h2>`);
    for (const l of s.lines) out.push(`<p>${escapeHtml(l)}</p>`);
    if (s.table && s.table.rows.length > 0) {
      out.push(
        `<table><tbody><tr>${s.table.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>` +
          s.table.rows.map((row) => `<tr>${row.map((c) => `<td>${cellHtml(c)}</td>`).join('')}</tr>`).join('') +
          '</tbody></table>',
      );
    }
    for (const l of s.after ?? []) out.push(`<p>${escapeHtml(l)}</p>`);
  }
  return out.join('');
}

// ---- gathering, preview and creation -------------------------------------------------------------

export interface EightDPorts {
  atlassian: AtlassianPort;
  /** Teamwork Graph, as the asking user. */
  orgContext: (request: OrgContextRequest) => Promise<OrgContext>;
  pages: DemoPagePort;
}

export interface EightDRequest {
  signalId: string;
  fallbackProjectKey: string | null;
  cloudId: string;
  siteUrl: string;
  today: string;
}

export type PrepareEightDResult = { ready: true; draft: EightDDraft; existing: EightDRecord | null } | { ready: false; problem: string };

/** Pages created in the last few minutes may not be in the search index yet; their record is kept. */
const INDEX_GRACE_MS = 10 * 60 * 1000;

/** The page already created for this signal, if it still exists. A record whose page is gone is forgotten. */
export async function existingEightD(service: FieldSignalService, pages: DemoPagePort, signalId: string, now: Date = new Date()): Promise<EightDRecord | null> {
  const record = await service.eightDPage(signalId);
  if (!record) return null;
  if (await pages.exists(record.pageId)) return record;
  if (now.getTime() - Date.parse(record.createdAt) < INDEX_GRACE_MS) return record;
  await service.setEightDPage(signalId, null);
  return null;
}

/** Everything the page needs, read as the acting user: the signal, earlier work, and the people connected to it. */
export async function prepareEightD(service: FieldSignalService, ports: EightDPorts, request: EightDRequest): Promise<PrepareEightDResult> {
  const [detail, config] = await Promise.all([service.getSignal(request.signalId), service.getConfig()]);
  if (!detail) return { ready: false, problem: 'Signal not found. It may have changed after a new import.' };
  const spaceKey = config.confluenceSpaceKeys[0];
  if (!spaceKey) return { ready: false, problem: 'Add an approved Confluence space in FieldSignal Settings first. The 8D draft is created there.' };

  const existing = await existingEightD(service, ports.pages, detail.group.id);
  let history: HistoryResponse | null = null;
  try {
    history = await findHistory(ports.atlassian, config, {
      query: queryForSignal(detail.group, detail.records, config.aliases as AliasMap, config),
      excludeIssueKeys: detail.investigations.map((l) => l.issueKey),
      excludePageIds: existing ? [existing.pageId] : [],
      fallbackProjectKey: request.fallbackProjectKey,
      datedItems: { dates: detail.records.map((r) => r.observedAt), subject: 'records' },
    });
  } catch {
    history = null;
  }

  let org: OrgContext | null = null;
  if (history) {
    const issues = history.jira.results.filter((r) => r.item.graphId).slice(0, MAX_ISSUES).map((r) => ({ key: r.item.id, id: r.item.graphId as string }));
    const pages = history.confluence.results.filter((r) => r.item.graphId).slice(0, MAX_PAGES).map((r) => ({ id: r.item.graphId as string, title: r.item.title }));
    if ((issues.length > 0 || pages.length > 0) && request.cloudId !== '') {
      try {
        org = await ports.orgContext({ cloudId: request.cloudId, issues, pages });
      } catch {
        org = null;
      }
    }
  }

  return { ready: true, draft: buildEightDDraft(detail, spaceKey, { history, org, siteUrl: request.siteUrl, today: request.today }), existing };
}

export type CreateEightDResult =
  | { ok: true; pageId: string; title: string; spaceKey: string; alreadyExisted: boolean }
  | { ok: false; problem: string };

/**
 * Create the 8D draft page as the acting user. Idempotent per signal: if a page was already created
 * for this signal and still exists, that page is returned and nothing new is written.
 */
export async function createEightD(
  service: FieldSignalService,
  ports: EightDPorts,
  request: EightDRequest & { actorAccountId: string; now?: Date },
): Promise<CreateEightDResult> {
  const prepared = await prepareEightD(service, ports, request);
  if (!prepared.ready) return { ok: false, problem: prepared.problem };
  if (prepared.existing) return { ok: true, pageId: prepared.existing.pageId, title: prepared.existing.title, spaceKey: prepared.existing.spaceKey, alreadyExisted: true };

  const { draft } = prepared;
  const spaceId = await ports.pages.spaceId(draft.spaceKey);
  if (!spaceId) return { ok: false, problem: `Space ${draft.spaceKey} was not found, or you do not have permission to see it. Nothing was created.` };
  const created = await ports.pages.create({ spaceId, title: draft.title, html: eightDHtml(draft) });
  if (!created.ok) {
    const problem =
      created.status === 401 || created.status === 403
        ? `Confluence did not allow this: you do not have permission to create pages in space ${draft.spaceKey}. Nothing was created.`
        : created.status === 400 && /title/i.test(created.message)
          ? `A page called "${draft.title}" already exists in space ${draft.spaceKey}. Open it there, or rename it and try again.`
          : created.status === 429
            ? 'Confluence is limiting requests right now. Nothing was created; try again in a minute.'
            : `Confluence returned ${created.status}. Nothing was created; try again.`;
    return { ok: false, problem };
  }
  const record: EightDRecord = {
    pageId: created.id,
    title: draft.title,
    spaceKey: draft.spaceKey,
    createdAt: (request.now ?? new Date()).toISOString(),
    createdBy: request.actorAccountId,
  };
  await service.setEightDPage(request.signalId, record);
  return { ok: true, pageId: created.id, title: draft.title, spaceKey: draft.spaceKey, alreadyExisted: false };
}
