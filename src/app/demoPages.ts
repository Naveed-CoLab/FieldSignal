import { DEMO_HISTORY } from '../demo/demoHistory';
import type { KeyValue } from '../storage/keyValue';

/**
 * Synthetic Confluence knowledge pages for the demo workspace (docs/06A section 5, docs/10).
 * No Forge imports. Created only by an explicit button, as the person who clicked it, in a space
 * the admin approved. Every title carries the synthetic prefix and every page opens with the banner.
 * Removal deletes exactly the pages this loader created, tracked by page id, and nothing else.
 */

export interface DemoPagePort {
  /** Numeric id of a space, or null when it does not exist or the user cannot see it. */
  spaceId(spaceKey: string): Promise<string | null>;
  create(input: { spaceId: string; title: string; html: string }): Promise<{ ok: true; id: string } | { ok: false; status: number; message: string }>;
  exists(pageId: string): Promise<boolean>;
  /** status is the HTTP status from Confluence; 403 means the user may not delete pages in the space. */
  remove(pageId: string): Promise<{ ok: boolean; status: number }>;
}

const KEY = 'demo:confluencePages';

/** ref -> page id and title, for the pages this loader created. */
type Created = Record<string, { id: string; title: string; spaceKey: string }>;

export interface DemoPagesStatus {
  pages: { id: string; title: string }[];
  spaceKey: string | null;
  total: number;
}

export interface LoadDemoPagesResult {
  created: string[];
  alreadyPresent: string[];
  failed: { ref: string; message: string }[];
}

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const demoPageTitle = (title: string) => `${DEMO_HISTORY.titlePrefix}: ${title}`;

/** Page body in Confluence storage format: banner first, then the invented text. */
export function demoPageHtml(page: { body: string; documentType: string }): string {
  return [
    `<p><strong>${escapeHtml(DEMO_HISTORY.banner)}</strong></p>`,
    `<p>${escapeHtml(page.body)}</p>`,
    `<p>Document type: ${escapeHtml(page.documentType)}. Created by FieldSignal as demonstration content; remove it from FieldSignal, Data Import.</p>`,
  ].join('');
}

export async function demoPagesStatus(kv: KeyValue): Promise<DemoPagesStatus> {
  const created = (await kv.get<Created>(KEY)) ?? {};
  const list = Object.values(created);
  return { pages: list.map((p) => ({ id: p.id, title: p.title })), spaceKey: list[0]?.spaceKey ?? null, total: DEMO_HISTORY.confluencePages.length };
}

/** Idempotent: a page that still exists is left alone; running twice creates nothing new. */
export async function loadDemoPages(kv: KeyValue, port: DemoPagePort, spaceKey: string): Promise<LoadDemoPagesResult> {
  const result: LoadDemoPagesResult = { created: [], alreadyPresent: [], failed: [] };
  const spaceId = await port.spaceId(spaceKey);
  if (!spaceId) {
    result.failed.push({ ref: '(space)', message: `Space ${spaceKey} was not found, or you do not have permission to see it.` });
    return result;
  }
  const created: Created = { ...((await kv.get<Created>(KEY)) ?? {}) };

  for (const page of DEMO_HISTORY.confluencePages) {
    const title = demoPageTitle(page.title);
    const existing = created[page.ref];
    if (existing && (await port.exists(existing.id))) {
      result.alreadyPresent.push(title);
      continue;
    }
    const outcome = await port.create({ spaceId, title, html: demoPageHtml(page) });
    if (outcome.ok) {
      created[page.ref] = { id: outcome.id, title, spaceKey };
      result.created.push(title);
      // Save after each page so a later failure never loses track of what was created.
      await kv.set(KEY, created);
    } else if (outcome.status === 400 && /title/i.test(outcome.message) && existing) {
      // Confluence refuses a second page with the same title in a space: the page is still there.
      result.alreadyPresent.push(title);
    } else {
      const why =
        outcome.status === 401 || outcome.status === 403
          ? `you do not have permission to create pages in space ${spaceKey}`
          : outcome.status === 400 && /title/i.test(outcome.message)
            ? 'a page with this title already exists in the space and was not created by this button'
            : `Confluence returned ${outcome.status}`;
      result.failed.push({ ref: page.ref, message: `"${page.title}": ${why}.` });
    }
  }
  return result;
}

export interface RemoveDemoPagesResult {
  removed: string[];
  failed: string[];
  /** True when Confluence refused because the user may not delete pages in the space. */
  permissionDenied: boolean;
}

/** Deletes (moves to the space trash) only the pages recorded by loadDemoPages. */
export async function removeDemoPages(kv: KeyValue, port: DemoPagePort): Promise<RemoveDemoPagesResult> {
  const created: Created = { ...((await kv.get<Created>(KEY)) ?? {}) };
  const removed: string[] = [];
  const failed: string[] = [];
  let permissionDenied = false;
  for (const [ref, page] of Object.entries(created)) {
    const result = await port.remove(page.id);
    if (result.ok) {
      removed.push(page.title);
      delete created[ref];
    } else {
      failed.push(page.title);
      if (result.status === 401 || result.status === 403) permissionDenied = true;
    }
  }
  if (Object.keys(created).length === 0) await kv.delete(KEY);
  else await kv.set(KEY, created);
  return { removed, failed, permissionDenied };
}
