import Resolver from '@forge/resolver';
import { demoHistoryStatus, loadDemoHistory, removeDemoHistory, type DemoIssuePort } from '../app/demoHistory';
import { demoPagesStatus, loadDemoPages, removeDemoPages } from '../app/demoPages';
import { findOrgContext } from '../app/orgContext';
import { createEightD, existingEightD, prepareEightD, safeSiteUrl, type EightDPorts } from '../app/eightD';
import { buildIssueContext, findHistory, ownInvestigationRecurrence, queryForSignal, type AtlassianPort } from '../app/historySearch';
import { decodeFileData, FieldSignalService, type AppConfig, type ReviewState } from '../app/service';
import { createInvestigation, linkInvestigation, buildInvestigationDraft, matchingProjectComponent, type InvestigationPort } from '../app/investigations';
import { getRecurrenceCheck } from '../app/recurrence';
import {
  closeIssueAsUser,
  confluencePagePort,
  createIssueAsUser,
  deleteIssueAsUser,
  forgeAtlassianPort,
  forgeGraphPort,
  issueExistsAsUser,
  listProjectsAsUser,
  listSpacesAsUser,
  projectComponentsAsUser,
  projectIssueTypesAsUser,
} from '../atlassian/client';
import type { AliasMap } from '../domain/normalize';
import { DEMO_ALIASES } from '../demo/demoAliases';
import { DEMO_COMPLAINTS_CSV, DEMO_FILE_NAME } from '../demo/demoComplaints';
import { DEMO_B_COMPLAINTS_CSV, DEMO_B_FILE_NAME } from '../demo/demoComplaintsB';
import { forgeKeyValue } from '../storage/forgeKv';

/**
 * Backend resolvers called from the UI through @forge/bridge `invoke`.
 * They are thin: validation and logic live in FieldSignalService and src/domain.
 * Complaint narratives are never written to logs.
 */

const resolver = new Resolver();
const service = () => new FieldSignalService(forgeKeyValue);

/** Account id of the user who triggered the call; "unknown" only if the platform did not supply it. */
const actor = (req: { context?: { accountId?: string } }) => req.context?.accountId ?? 'unknown';

/** Largest file text we accept from the UI before parsing (the domain enforces its own limits too). */
const MAX_UPLOAD_CHARS = 3_000_000;

resolver.define('getConfig', async () => service().getConfig());

resolver.define('saveConfig', async (req) => {
  const input = (req.payload ?? {}) as Partial<AppConfig>;
  return service().saveConfig({
    projectKey: String(input.projectKey ?? ''),
    investigationIssueTypes: toStringArray(input.investigationIssueTypes),
    confluenceSpaceKeys: toStringArray(input.confluenceSpaceKeys),
    recurrenceCommentEnabled: input.recurrenceCommentEnabled === true,
  });
});

/**
 * Choices for the Settings pickers: projects, the chosen project's issue types, and Confluence spaces.
 * All read as the viewing user. A list that cannot be read comes back as null and the screen lets the
 * person type the key instead.
 */
resolver.define('getSettingsOptions', async (req) => {
  const { projectKey } = (req.payload ?? {}) as { projectKey?: unknown };
  const key = typeof projectKey === 'string' && /^[A-Z][A-Z0-9_]{1,9}$/.test(projectKey) ? projectKey : null;
  const [projects, issueTypes, spaces] = await Promise.all([listProjectsAsUser(), key ? projectIssueTypesAsUser(key) : Promise.resolve(null), listSpacesAsUser()]);
  return { projects, issueTypes, spaces };
});

resolver.define('importCsv', async (req) => {
  const { data, fileName } = (req.payload ?? {}) as { data?: unknown; fileName?: unknown };
  if (typeof data !== 'string' || data.length === 0) {
    return { summary: null, fileError: 'No file content was received.', rejected: [], duplicates: [] };
  }
  if (data.length > MAX_UPLOAD_CHARS) {
    return { summary: null, fileError: 'File is too large to import.', rejected: [], duplicates: [] };
  }
  const name = typeof fileName === 'string' ? fileName : 'upload.csv';
  let text: string;
  try {
    text = decodeFileData(data);
  } catch {
    return { summary: null, fileError: 'File content could not be decoded as UTF-8 text.', rejected: [], duplicates: [] };
  }
  return service().importComplaints(text, name, actor(req));
});

/**
 * Explicit, user-triggered action: loads a synthetic complaint dataset through the real import path.
 * Set "a" (default) is steering, brakes and a battery module; set "b" is climate, infotainment, doors,
 * charging and windows.
 */
resolver.define('loadDemoComplaints', async (req) => {
  const svc = service();
  const { set } = (req.payload ?? {}) as { set?: unknown };
  if (set === 'b') return svc.importComplaints(DEMO_B_COMPLAINTS_CSV, DEMO_B_FILE_NAME, actor(req));
  // The demo dataset uses the alias "EPS unit"; seed it so the demo groups as documented.
  await svc.mergeAliases(DEMO_ALIASES);
  return svc.importComplaints(DEMO_COMPLAINTS_CSV, DEMO_FILE_NAME, actor(req));
});

/** Explicit, user-triggered action: removes all imported records and derived signals. */
resolver.define('clearData', async () => {
  await service().clearData();
  return { ok: true };
});

resolver.define('listSignals', async () => service().listSignals());

resolver.define('getOverview', async () => service().overview());

resolver.define('getSignal', async (req) => {
  const { id } = (req.payload ?? {}) as { id?: unknown };
  return typeof id === 'string' ? service().getSignal(id) : null;
});

resolver.define('reviewSignal', async (req) => {
  const { id, state, reason } = (req.payload ?? {}) as { id?: unknown; state?: unknown; reason?: unknown };
  if (typeof id !== 'string' || typeof state !== 'string') return { ok: false, problem: 'Missing signal or state.' };
  return service().reviewSignal(id, state as ReviewState, typeof reason === 'string' ? reason : '', actor(req));
});

resolver.define('listIncompleteRecords', async () => service().listIncompleteRecords(50));

resolver.define('listImports', async () => service().listImports());

// ---- history search (always as the viewing user) ----------------------------

const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{1,9}$/;

/** "Find previous investigations" for one suggested signal. */
resolver.define('getSignalHistory', async (req) => {
  const { id, projectKey } = (req.payload ?? {}) as { id?: unknown; projectKey?: unknown };
  if (typeof id !== 'string') return null;
  const svc = service();
  const [detail, config] = await Promise.all([svc.getSignal(id), svc.getConfig()]);
  if (!detail) return null;
  const history = await findHistory(forgeAtlassianPort, config, {
    query: queryForSignal(detail.group, detail.records, config.aliases as AliasMap, config),
    // The signal's own investigations are not "previous" work; they are shown separately.
    excludeIssueKeys: detail.investigations.map((l) => l.issueKey),
    // The signal's own 8D draft is not earlier knowledge either.
    excludePageIds: [(await svc.eightDPage(id))?.pageId ?? ''].filter((p) => p !== ''),
    fallbackProjectKey: typeof projectKey === 'string' && PROJECT_KEY.test(projectKey) ? projectKey : null,
    datedItems: { dates: detail.records.map((r) => r.observedAt), subject: 'records' },
  });
  // Remember only the count for the signal list. A search that did not complete changes nothing.
  if (history.jira.state === 'ok') await svc.noteReportedAgain(id, 'earlier', Math.max(0, ...history.reportedAgain.map((r) => r.after)));
  return history;
});

/** Complaint records dated after one of the signal's own investigations was closed. Read as the viewing user. */
resolver.define('getOwnRecurrence', async (req) => {
  const { id } = (req.payload ?? {}) as { id?: unknown };
  if (typeof id !== 'string') return [];
  const svc = service();
  const detail = await svc.getSignal(id);
  if (!detail) return [];
  const found = await ownInvestigationRecurrence(
    forgeAtlassianPort,
    detail.investigations.map((l) => l.issueKey),
    detail.records.map((r) => r.observedAt),
    detail.group.concepts,
  );
  await svc.noteReportedAgain(id, 'own', Math.max(0, ...found.map((r) => r.after)));
  return found;
});

/**
 * Wraps the Atlassian port to record how long each kind of call took. Only durations and counts
 * are kept; no issue key, text or query is ever logged.
 */
function timedPort(port: AtlassianPort) {
  const ms = { issue: 0, jira: 0, confluence: 0 };
  const calls = { issue: 0, jira: 0, confluence: 0 };
  const time = async <T,>(kind: keyof typeof ms, run: () => Promise<T>): Promise<T> => {
    const started = Date.now();
    try {
      return await run();
    } finally {
      ms[kind] += Date.now() - started;
      calls[kind] += 1;
    }
  };
  const timed: AtlassianPort = {
    getIssue: (key) => time('issue', () => port.getIssue(key)),
    searchIssues: (jql, max) => time('jira', () => port.searchIssues(jql, max)),
    searchPages: (cql, limit) => time('confluence', () => port.searchPages(cql, limit)),
  };
  return { timed, ms, calls };
}

/** Starts reading one issue straight away and hands that same read to whoever asks for it. */
function prefetchIssue(port: AtlassianPort, issueKey: string): AtlassianPort {
  const first = port.getIssue(issueKey);
  return { ...port, getIssue: (key) => (key === issueKey ? first : port.getIssue(key)) };
}

/**
 * The quick first answer for the issue panel: related candidate signals only, with no Jira or
 * Confluence search. The panel shows it while getIssueContext is still searching.
 */
resolver.define('getIssueSignals', async (req) => {
  const { issueKey } = (req.payload ?? {}) as { issueKey?: unknown };
  if (typeof issueKey !== 'string' || !ISSUE_KEY.test(issueKey)) return null;
  const svc = service();
  const port = prefetchIssue(forgeAtlassianPort, issueKey);
  const [config, data, linkedSignals] = await Promise.all([svc.getConfig(), svc.signalsAndRecords(), svc.signalsForIssue(issueKey)]);
  const ctx = await buildIssueContext(port, config, issueKey, data.groups, data.records, 'signals_only');
  return { ...ctx, linkedSignals, backgroundCheckedAt: null };
});

/** Everything the issue panel shows: related candidate signals and prior history for one Jira issue. */
resolver.define('getIssueContext', async (req) => {
  const { issueKey } = (req.payload ?? {}) as { issueKey?: unknown };
  if (typeof issueKey !== 'string' || !ISSUE_KEY.test(issueKey)) return null;
  const started = Date.now();
  const svc = service();
  const { timed, ms, calls } = timedPort(forgeAtlassianPort);
  // The issue is read from Jira while storage loads, instead of after it.
  const port = prefetchIssue(timed, issueKey);
  const [config, data, linkedSignals, backgroundCheck] = await Promise.all([
    svc.getConfig(),
    svc.signalsAndRecords(),
    svc.signalsForIssue(issueKey),
    getRecurrenceCheck(forgeKeyValue, issueKey),
  ]);
  const storageMs = Date.now() - started;
  const ctx = await buildIssueContext(port, config, issueKey, data.groups, data.records);
  // Summed call time per kind (searches run in parallel, so the sums can exceed the total).
  console.log('FieldSignal panel timing', { totalMs: Date.now() - started, storageMs, callMs: ms, calls, records: data.records.length, signals: data.groups.length });
  return {
    ...ctx,
    /** Signals this issue was created from or linked to by a person. */
    linkedSignals,
    /** When the background check last ran for this issue. It never carries what was found. */
    backgroundCheckedAt: backgroundCheck?.checkedAt ?? null,
  };
});

// ---- investigations (explicit, user-triggered) --------------------------------

const investigationPort: InvestigationPort = {
  create: createIssueAsUser,
  getIssue: forgeAtlassianPort.getIssue,
  projectComponents: projectComponentsAsUser,
};

/** Exactly what "Create Jira investigation" would write, so the person can read it before confirming. Writes nothing. */
resolver.define('previewInvestigation', async (req) => {
  const { id, projectKey } = (req.payload ?? {}) as { id?: unknown; projectKey?: unknown };
  if (typeof id !== 'string') return null;
  const svc = service();
  const [detail, config] = await Promise.all([svc.getSignal(id), svc.getConfig()]);
  if (!detail) return null;
  const target = config.projectKey || (typeof projectKey === 'string' && PROJECT_KEY.test(projectKey) ? projectKey : '');
  if (target === '') return { ready: false as const, problem: 'Choose a Jira project in FieldSignal Settings first.' };
  const draft = buildInvestigationDraft(detail, config, target);
  const component = matchingProjectComponent(detail.group.component, config.aliases, await projectComponentsAsUser(target));
  return { ready: true as const, draft, component };
});

/** Creates one Jira issue as the person who confirmed. Idempotent per signal. */
resolver.define('createInvestigation', async (req) => {
  const { id, projectKey, confirmed } = (req.payload ?? {}) as { id?: unknown; projectKey?: unknown; confirmed?: unknown };
  if (typeof id !== 'string') return { ok: false, problem: 'Missing signal.' };
  if (confirmed !== true) return { ok: false, problem: 'Creation was not confirmed.' };
  return createInvestigation(service(), investigationPort, {
    signalId: id,
    actorAccountId: actor(req),
    fallbackProjectKey: typeof projectKey === 'string' && PROJECT_KEY.test(projectKey) ? projectKey : null,
  });
});

/** Records that an existing issue covers a signal. Stored in FieldSignal only; Jira is not changed. */
resolver.define('linkInvestigation', async (req) => {
  const { id, issueKey } = (req.payload ?? {}) as { id?: unknown; issueKey?: unknown };
  if (typeof id !== 'string' || typeof issueKey !== 'string') return { ok: false, problem: 'Missing signal or issue key.' };
  return linkInvestigation(service(), investigationPort, { signalId: id, issueKey, actorAccountId: actor(req) });
});

/** Forgets a link. The Jira issue is not touched. */
resolver.define('unlinkInvestigation', async (req) => {
  const { id, issueKey } = (req.payload ?? {}) as { id?: unknown; issueKey?: unknown };
  if (typeof id !== 'string' || typeof issueKey !== 'string' || !ISSUE_KEY.test(issueKey)) return { ok: false };
  return { ok: await service().removeInvestigationLink(id, issueKey) };
});

// ---- 8D draft in Confluence (explicit, user-triggered write) ---------------------

const eightDPorts: EightDPorts = {
  atlassian: forgeAtlassianPort,
  orgContext: (request) => findOrgContext(forgeGraphPort, request),
  pages: confluencePagePort,
};

const eightDRequest = (req: { payload?: unknown; context?: unknown }) => {
  const { id, projectKey, siteUrl } = (req.payload ?? {}) as { id?: unknown; projectKey?: unknown; siteUrl?: unknown };
  return {
    signalId: typeof id === 'string' ? id : '',
    fallbackProjectKey: typeof projectKey === 'string' && PROJECT_KEY.test(projectKey) ? projectKey : null,
    cloudId: (req.context as { cloudId?: string } | undefined)?.cloudId ?? '',
    siteUrl: safeSiteUrl(siteUrl),
    today: new Date().toISOString().slice(0, 10),
  };
};

/** The 8D draft page already created for a signal, if it still exists. Wrapped, because a bare null does not reach the UI as null. */
resolver.define('getEightDStatus', async (req) => {
  const { id } = (req.payload ?? {}) as { id?: unknown };
  if (typeof id !== 'string') return { page: null };
  return { page: await existingEightD(service(), confluencePagePort, id) };
});

/** Exactly what "Draft 8D report" would write, gathered as the viewing user. Writes nothing. */
resolver.define('previewEightD', async (req) => {
  const request = eightDRequest(req);
  if (request.signalId === '') return { ready: false, problem: 'Missing signal.' };
  return prepareEightD(service(), eightDPorts, request);
});

/** Creates one Confluence page as the person who confirmed. Idempotent per signal. */
resolver.define('createEightD', async (req) => {
  const request = eightDRequest(req);
  const { confirmed } = (req.payload ?? {}) as { confirmed?: unknown };
  if (request.signalId === '') return { ok: false, problem: 'Missing signal.' };
  if (confirmed !== true) return { ok: false, problem: 'Creation was not confirmed.' };
  return createEightD(service(), eightDPorts, { ...request, actorAccountId: actor(req) });
});

// ---- demo history (explicit, user-triggered writes to Jira) ------------------

const demoPort: DemoIssuePort = { create: createIssueAsUser, exists: issueExistsAsUser, remove: deleteIssueAsUser, close: closeIssueAsUser };

resolver.define('getDemoHistoryStatus', async () => demoHistoryStatus(forgeKeyValue));

/** Creates the synthetic prior investigations in the chosen project. Idempotent. */
resolver.define('loadDemoHistory', async (req) => {
  const { projectKey } = (req.payload ?? {}) as { projectKey?: unknown };
  const config = await service().getConfig();
  const target = config.projectKey || (typeof projectKey === 'string' ? projectKey : '');
  if (!PROJECT_KEY.test(target)) {
    return { created: [], alreadyPresent: [], failed: [{ ref: '(setup)', message: 'Choose a Jira project in Settings first.' }] };
  }
  const issueType = config.investigationIssueTypes[0] ?? 'Task';
  return loadDemoHistory(forgeKeyValue, demoPort, target, issueType);
});

/** Deletes only the Jira issues that loadDemoHistory created. */
resolver.define('removeDemoHistory', async () => removeDemoHistory(forgeKeyValue, demoPort));

// ---- demo Confluence pages (explicit, user-triggered writes to Confluence) ------

resolver.define('getDemoPagesStatus', async () => demoPagesStatus(forgeKeyValue));

/** Creates the synthetic knowledge pages in the first approved Confluence space. Idempotent. */
resolver.define('loadDemoPages', async () => {
  const config = await service().getConfig();
  const spaceKey = config.confluenceSpaceKeys[0];
  if (!spaceKey) return { created: [], alreadyPresent: [], failed: [{ ref: '(setup)', message: 'Add an approved Confluence space in Settings first.' }] };
  return loadDemoPages(forgeKeyValue, confluencePagePort, spaceKey);
});

/** Deletes only the Confluence pages that loadDemoPages created. */
resolver.define('removeDemoPages', async () => removeDemoPages(forgeKeyValue, confluencePagePort));

// ---- organisational context from Teamwork Graph (as the viewing user) -----------

/** People, teams and linked work connected to the related items the user is looking at. */
resolver.define('getOrgContext', async (req) => {
  const { issues, pages } = (req.payload ?? {}) as { issues?: unknown; pages?: unknown };
  const cloudId = (req.context as { cloudId?: string } | undefined)?.cloudId ?? '';
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  return findOrgContext(forgeGraphPort, {
    cloudId,
    issues: (Array.isArray(issues) ? issues : []).slice(0, 10).map((i) => ({ key: text((i as { key?: unknown })?.key), id: text((i as { id?: unknown })?.id) })),
    pages: (Array.isArray(pages) ? pages : []).slice(0, 10).map((p) => ({ id: text((p as { id?: unknown })?.id), title: text((p as { title?: unknown })?.title).slice(0, 200) })),
  });
});

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') return value.split(',');
  return [];
}

export const handler = resolver.getDefinitions();
