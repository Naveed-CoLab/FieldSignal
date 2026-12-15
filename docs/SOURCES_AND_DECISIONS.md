# Sources and Decision Register

## Official sources to verify at build/submission time
- Codegeist 2026 overview: https://codegeist2026.devpost.com/
- Codegeist 2026 rules: https://codegeist2026.devpost.com/rules
- Forge docs: https://developer.atlassian.com/platform/forge/
- Trigger module: https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/
- Jira events: https://developer.atlassian.com/platform/forge/events-reference/jira/
- Lifecycle events: https://developer.atlassian.com/platform/forge/events-reference/life-cycle/
- Jira issue panel: https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-panel/
- Jira project page: https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-page/
- Async events: https://developer.atlassian.com/platform/forge/runtime-reference/async-events-api/
- Invocation limits: https://developer.atlassian.com/platform/forge/limits-invocation/
- Rovo agent module: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/
- Rovo action module: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/
- Rovo MCP module: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/
- Teamwork Graph API: https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/
- Confluence REST v2 pages: https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/
- Jira REST v3 issue comments: https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-comments/
- Jira REST v3 issue properties: https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-properties/
- NHTSA datasets: https://www.nhtsa.gov/nhtsa-datasets-and-apis

## Verification log (11 December 2026)
Confirmed by reading the page:
- Codegeist overview: Forge requirement; category wording naming automotive and manufacturing; five criteria at 20% each; four bonus prizes with six winners of $1,500 each; installation link and public YouTube video under 5 minutes.
- `avi:jira:created:issue`, `avi:jira:updated:issue`, `avi:jira:commented:issue`; trigger `filter.ignoreSelf`; trigger events may take up to 3 minutes.
- `avi:forge:installed:app` (may arrive before permissions are granted); `avi:forge:upgraded:app`.
- `jira:issuePanel` (new issue view only), `jira:issueContext`, `jira:projectPage`.
- `rovo:agent` properties `actions` and `conversationStarters`.
- `@forge/events` `Queue` and `consumer`; UI invocations about 25 seconds; async consumers default 55 seconds, extendable with `timeoutSeconds`.
- `rovo:mcp` is Preview; external MCP clients are disabled until a site admin enables them; from 5 January 2027 apps defining `rovo:mcp` must define `app.rovo` metadata.
- Teamwork Graph API is available to Forge in Preview; new apps use curated or persisted queries.

Not confirmed (page would not load or was not read):
- Codegeist rules page, including whether one submission may win both a main prize and a bonus.
- Exact path and scope for Confluence create page, Jira add comment and Jira issue properties.
- Whether `api.asUser()` works inside a trigger; the docs describe it as available only in modules that support the UI. Assume it does not.

## Reference entries studied (Codegeist 2025, Specialized Industries)
- FleetOps, 1st place and Best Rovo Apps: https://devpost.com/software/fleetops-smart-incident-reporting-for-fleet-operations
- YardMaster, 2nd place and Best Rovo Apps: https://devpost.com/software/test-6y0chd
Lessons taken: start from a Jira event; show value inside the work item; let the agent ask for missing information; seed demo data; write to Confluence as well as read; open the video with a person; write a specific, candid submission page. FieldSignal applies the patterns, not the products.

## Decisions carried from V2.2
D1 Beachhead remains Jira-using Tier-2 component suppliers with CSV complaint exports and approved Confluence knowledge; validate before pilot.
D2 No universal signal similarity cut-offs. Build labelled positives, hard negatives and ambiguous pairs first; calibrate on training data and report held-out performance.
D3 Use a curated, versioned, context-aware symptom dictionary before lexical TF-IDF; preserve original complaint text and explain mappings.
D4 Starting experimental pair features: symptom concept 0.50, word TF-IDF 0.30, character TF-IDF 0.20, with context/negation safeguards. These weights require benchmark evaluation and may change.
D5 If the labelled benchmark cannot support the declared precision target, disable automatic grouping and show human-review suggestions.
D6 Jira/Confluence search is the recall mechanism; ranking only orders/explains retrieved results.
D7 History ranking starts with weights text .40, component .25, product .15, date .10, document type .10, renormalised over available features. Missing is excluded; known mismatch is zero; no meaningful feature means unranked.
D8 Do not use fixed relevance display bands until calibrated against reviewer-labelled results; neutral labels are default.
D9 Jira component evidence precedence: components field, configured custom field, approved labels, then weak narrative mention. Product evidence: configured product field, approved labels, then explicit approved identifier in text.
D10 Do not expose raw NHTSA record URLs in anonymised demo screens/exports; attribute public data at dataset level and use opaque local IDs.
D11 P1/P2/P3 remain review priority only, not safety severity.
D12 Jira coordinates engineering investigation; customer QMS remains authoritative for formal CAPA/regulated closure.
D13 Teamwork Graph and MCP remain bonuses. (Amended by D24.)
D14 Synthetic Atlassian history must be persistently labelled as synthetic and visually separated from public complaint data.
D15 This pack is a specification only; build, test, deployment and Codegeist rule compliance must be verified independently.

## New decisions in V2.3
D16 Jira-native first: the issue panel is the primary surface; FieldSignal must be useful to someone who never opens a FieldSignal page.
D17 Two entry points: import-led and issue-led. A new Jira investigation triggers a recurrence check.
D18 The recurrence comment is the only write without per-action confirmation. It is admin-enabled, at most one per issue, and contains no titles, keys, excerpts or counts, because the trigger runs as the app.
D19 The panel retrieves as the viewing user at view time and never depends on the background check.
D20 FieldSignal asks for missing fields and never infers them.
D21 Demo workspace is an explicit one-click action, synthetic only, idempotent and removable. It is not an automatic install step.
D22 The Confluence draft brief uses 8D headings, pre-fills only the problem description, carries a draft banner and is not a QMS record. Stretch item.
D23 Entry pages are reduced to Quality Signals, Data Import and Settings. Overview, Investigations and Knowledge pages are out of the entry.
D24 Build order after the must-have slice: record-volume trend, Confluence draft brief, then Teamwork Graph, MCP and Marketplace submission. Teamwork Graph is the first bonus because the 2026 challenge is built around it.
D25 Grouping ships in suggest-and-confirm mode by default; self-authored benchmark numbers are described as a regression test.
D26 Every ranking score is shown with its feature coverage.
D27 The demo video opens with a person and a situation and shows the issue-led journey first.

## Decisions made while building (11 December 2026)
D28 A component or product that is only mentioned in text is weak supporting evidence. It is left out of the ranking mean whenever including it would lower the score, so a weak mention never ranks a result below having no evidence at all. It still counts toward feature coverage.
D29 For history ranking, the concept part of text relevance measures how much of the query's symptom concepts a document covers (containment), not symmetric overlap, because a long report legitimately mentions several symptoms.
D30 Negation also covers a symptom being set aside ("unrelated to", "ruled out", "rather than", "not observed"). A pair is gated only when one side sets aside a concept the other side asserts; a negated mention of some other symptom does not gate it.
D31 Jira search uses `GET /rest/api/3/search/jql` (response `{ issues, isLast }`). The older `/rest/api/3/search` returns 410 on the test site. Confluence search uses `GET /wiki/rest/api/search`. Both were checked against the live site.
D32 Calling Confluence needs the app installed in Confluence as well as Jira (`forge install --product confluence`); the CLI reports this after a scope upgrade.
D33 Team-managed Jira projects may have no usable components field, so the demo history also carries the component as a label, and component evidence falls back from field to label to text mention.

## Decisions made while building (12 December 2026)
D34 Development and testing use the Rovo-enabled Codegeist site created with `forge site provision`, as Devpost instructs; a regular trial site may lack Rovo.
D35 The Rovo agent has six actions and all are read-only (`actionVerb: GET`). `prepare-investigation` returns a draft only. Creating or linking an investigation stays a person's explicit action in the FieldSignal UI, because the Rovo action reference documents no confirmation step.
D36 Agent actions call Jira and Confluence as the asking user; this was confirmed in Rovo chat on the development site. An action result states explicitly when a search did not run, so the agent cannot report an unconfigured search as "nothing found".
D37 Forge function keys are limited to 23 characters; `forge lint` enforces it.
D38 A retrieved Jira issue or Confluence page is listed only when something connects it to the query: a shared symptom concept, wording relevance of at least 0.15, or a component match. Date and document type alone are not evidence. Hidden items are counted and the count is shown. Found in end-to-end testing: a real Confluence space returned unrelated pages that were being listed with scores of 0.05 to 0.11. The 0.15 floor is an engineering default, not calibrated.
D39 Jira and Confluence searches, and the bounded query variants within each, run concurrently to keep the issue panel responsive.
D40 Removing the synthetic demo issues needs Jira's "Delete issues" permission, which a project member may not have. The app reports a 401/403 as a permission refusal and keeps tracking the issues; it does not retry or use app-level access to get around the user's permissions.
D41 A signal becomes a Jira investigation only when a person clicks "Create Jira investigation", reads the preview of exactly what will be written, and confirms. The issue is created as that person. It is idempotent per signal. The component field is set only when a project component exactly matches the signal's component or an approved alias; otherwise it is left empty.
D42 Linking an existing issue to a signal is stored in FieldSignal only; Jira is not changed. Because a signal id changes when an import adds records, a link also stores the member record ids and applies to any current signal that still holds at least half of them.
D43 The recurrence check runs directly in the issue-created trigger, not through a queue: it is one issue read, bounded searches and an in-memory comparison, and it finished in about four seconds on the development site. The queue in docs/06A section 2 is not needed at this size.
D44 The recurrence check is the only code that runs as the app. It stores only whether something was found (never what), and the optional comment names nothing. Issues labelled fieldsignal-signal or fieldsignal-demo are skipped. Verified live on 12 December 2026: comment posted once on a matching issue, nothing on an unrelated issue, nothing while the setting was off.
D45 The issue panel only appears on a work item after someone adds it from the Apps button, unless a Jira admin chooses "Show for all work items" in the panel menu (Atlassian's jira:issuePanel reference). The setup notes and Settings say so, and the comment text tells readers where the panel is.

## Decisions made while building (13 December 2026)
D46 Teamwork Graph is used read-only through `api.asUser().requestTeamworkGraph` with curated queries only (`objects`, `jiraWorkItemComments`, `jiraWorkItemHierarchy`, `confluencePageOwners`, `confluencePageContributors`, `atlassianUserInTeams`). No Cypher is registered. Query shapes were checked against the live schema of the development site (`/gateway/api/graphql/twg/schema`); the documented direct field `jiraWorkItem(id:)` is not in that schema, so `objects(ids:)` is used.
D47 "Who has context?" reports recorded connections (reporter, assignee, commenter, page owner or contributor) and team membership. It never ranks people as responsible or expert. Only names and team names are requested; no email. Apps and deleted accounts (no name) are left out.
D48 A missing Teamwork Graph scope returns empty rows rather than an error (Atlassian's scopes page), so an empty answer is worded as "nothing you can see, or the permission was not granted", never as "nobody has context".
D49 The MCP server (`rovo:mcp`) exposes the same seven read-only actions as the Rovo agent. No MCP tool writes anything.
D50 Synthetic Confluence pages are created with the v2 API as the person who clicked, in the first approved space. They are marked synthetic by title prefix and banner; no label is written, which avoids a label scope. Search results are recognised as synthetic by label or by title prefix.
D51 Verified live on 13 December 2026 (development environment, version 4.1.0): Teamwork Graph "Who has context?" in the signal view, the issue panel and the Rovo agent; synthetic Confluence pages (create, no duplicates, remove, re-create); MCP tools registered in Atlassian Administration with external exposure off. Not verified: an MCP client calling the tools; Teamwork Graph with a second user; the production environment.
D52 In "Who has context?", a person's connections are grouped by kind (assignee, reporter, commenter, page owner, page contributor) and page titles are shortened, with the synthetic-demo prefix dropped from the sentence only; the page itself stays marked.

## Decisions made while building (14 December 2026)
D53 The installation link refuses a site that already has any copy of the app ("App already installed on this site"), including the development copy. The production install test was therefore run on the earlier trial site `fieldsignal.atlassian.net` (team-managed project KAN, space MFS) after uninstalling the development copy there. The Codegeist development site keeps only the development copy.
D54 Verified live on 14 December 2026 (production environment, version 2.0.0, installed from the link): the link page (vendor, privacy and support links, twelve permissions), install for Jira and Confluence in one dialog, the project tab appearing without setup in a team-managed project, Settings, the synthetic dataset (32 rows read, 29 accepted, 1 duplicate, 2 rejected), synthetic Confluence pages (3 created in MFS), the signal list and evidence view, history search in Jira and Confluence, "Who has context?" and the issue panel on KAN-1. During the install, Confluence reported "Installation failed" on the first click and succeeded on the second; the development copy had been uninstalled from Confluence under a minute earlier, which may be the cause. Not verified in production: the Rovo agent (that site has no Rovo), MCP, CSV file upload, creating an investigation, the recurrence comment, synthetic Jira issues.
D56 The official rules page was read in full on 14 December 2026 (it loads in a normal browser). Points that were open before: one submission can win at most one grand prize and one bonus prize; the video must be on YouTube specifically, public, under five minutes, with no third-party trademarks or music without permission; the form asks how the project meets the main technology requirement; the Marketplace bonus only needs the app submitted for listing (a link to the review ticket is enough); the MCP bonus text says tools "can also be combined with open-source skill.md files". Submission period ends Tuesday 22 December 2026, 12:00 pm Pacific; judging runs 5 January to 3 February 2027.
D57 The symptom dictionary grew from 6 to 34 concepts (`dict-0.2.1`). Two matching rules were added because of real complaint text: the required context must be within ten words of the symptom phrase, and a phrase introduced by "may", "could", "risk of" and similar is treated as neither asserted nor negated. Look-alikes near the phrase can be excluded per entry.
D58 The engine was measured on public NHTSA consumer complaints, reported as numbers only (`datasets/benchmark/PUBLIC_COMPLAINTS_EVAL.md`). Ten vehicles were split into six for tuning and four held out and run once. The first held-out set became tuning data after its errors led to the "might happen" rule, and a fresh set was fetched. The reviewed sample had one reviewer, the AI assistant that wrote the dictionary, and the write-up says so. No complaint text is stored in the repository or shown in the app.
D59 The grouping threshold stays at the uncalibrated starting value. There is still no labelled set of same-problem and different-problem pairs from real data, so the app keeps saying "uncalibrated".
D60 A second synthetic file (`complaints-b.csv`) and a one-click "Set up demo workspace" were added. The one-click setup only chains the existing explicit actions in the browser; it sets the investigations project to the current project when none is chosen, and it skips the Confluence pages when no space is approved.
D61 `skills/fieldsignal-quality-investigation/SKILL.md` describes the seven MCP tools and the honesty rules for third-party agents, as the MCP bonus text suggests. The tools have still not been called by an MCP client.
D62 Sources for the problem statement in the submission were each opened on 14 December 2026 and the quoted words checked on the page: IATF top ten major nonconformities (clause 10.2.3 at 12.16%), IATF 16949 Sanctioned Interpretations (rationale for 10.2.3), AIAG blog on the AIAG and Deloitte Quality 2020 survey (2015), US DOT Inspector General report ST-2015-063, Camarillo, Ríos and Althoff (Springer, 2017), Warranty Week 4 June 2026 (supplier warranty claims), Federal Register 91 FR 64217 (NHTSA complaint counts, not used in the final text). Not found: a measured figure for how long suppliers take to detect a field problem, or a recent no-trouble-found rate; the submission makes no claim about either.
D63 The Devpost form accepts one bonus prize. The draft was saved on 14 December 2026 with the project story, tags, repository link, installation link, testing steps, app id, technology explanation, category and Forge feedback. Left for the entrant: submitter type, country, start date, bonus prize, the AI tools answer, the survey answers, the eligibility boxes, screenshots, the video link and the final Submit.
D64 Production was redeployed as 2.2.0 on 14 December 2026 and the one-click setup was run on `fieldsignal.atlassian.net`: 30 records imported from the two files, 4 synthetic issues created (KAN-5 to KAN-8), the 3 pages in MFS recognised as already there, and the signal list showed 11 signals from 59 records with dictionary `dict-0.2.1`. That site also still holds KAN-1 to KAN-4, synthetic issues left by the uninstalled development copy, which the production copy does not track and will not remove. Not rechecked on 2.2.0: history search, "Who has context?", the work item panel, creating an investigation, the recurrence comment, the Rovo agent.
D55 Saving Settings now tells the Data Import tab to re-read the approved Confluence space. Before this, the tab kept saying "Add an approved Confluence space in Settings" until the page was reloaded, because every tab is rendered when the page opens. Found during the production test. Verified on the development site in version 4.2.0 (space cleared and saved, the tab asked for a space without a reload; space restored and saved, the tab named it again). Production was redeployed as 2.1.0 on 14 December 2026 and the same check passed on `fieldsignal.atlassian.net` (space MFS); the installed copy picked the version up without a reinstall. The other production checks in D54 were run on 2.0.0 and not repeated on 2.1.0; the only code difference is this refresh.

D65 "Reported again after closure" was added (`src/domain/closure.ts`). The IATF finding the pitch rests on is that corrective actions miss prevention of recurrence, and until now the app found related history without saying whether the problem had come back after that history was closed. The check compares recorded dates only: complaint records in a signal (or the creation date of the issue being viewed) against the day an earlier work item on the same symptom concept was closed. A work item qualifies only if its closure day is recorded, it shares a curated symptom concept (similar wording alone is not enough), its text does not set the symptom aside, and its component is not a known mismatch. The closure day itself does not count as "after". The same check runs on a signal's own investigations. Every screen and the agent show one fixed caveat: it does not show why the reports continued, and it does not show that the earlier corrective action failed.
D66 Closure day comes from, in order: a label `closed-YYYY-MM-DD` on the work item, Jira's resolution date when the status is in the Done category, or the day the status entered the Done category. The label exists because history migrated from another system carries the migration day as its Jira resolution date; the synthetic demo history has the same problem (Jira stamps "today"), so the demo setup states each synthetic closure day in that label and moves the issue to Done. A date is never read from free text.
D67 The signal list shows a "Reported again after closure" tag from the last check anyone ran on that signal. Only two counts and a timestamp are stored for it, never an issue key, title or closure date, because the list is shown to everyone who can open the project page and must not name a work item they may not be able to open. The work item and dates appear only when the viewer runs the search with their own permissions.
D68 The issue panel resolver now logs how long storage, the issue read and the two searches took. Durations and counts only; no issue key, text or query is logged.
D69 A recall retrospective was run on public NHTSA data (`datasets/benchmark/RECALL_RETROSPECTIVE.md`, `tools/recall-retrospective.ts`): for each of 72 recalls of the ten evaluation vehicles, was a complaint group on the same symptom already there before the recall was filed? The method was written into the script before the first run and not changed. The result is mostly negative: 56 recall notices contain no symptom wording the dictionary knows, 41 were filed before three complaints existed in the same component family, and one of 72 had a matching group that had reached a third report (302 days earlier). The app is therefore not described anywhere as predicting or anticipating recalls, and this result is not used as a selling point.
D70 The issue panel was measured on the development site (4.5.0 and 4.6.0, three loads each). The app's own server work takes about 1.7 seconds (storage 0.4 s, reading the issue 0.2 s, two Jira and two Confluence searches about 1 s in parallel). The rest of the wait is Jira and Forge starting the panel: the app's first code runs 5 to 7 seconds after the page opens on a warm load, and about 13 seconds on the first load after a deploy. Two changes were made: the issue is read while storage loads, and the panel now shows related signals from a quick first call while the full call searches Jira and Confluence. Warm loads showed first content at about 6.6 to 9.8 seconds, with history under a second later. The earlier "15 to 20 seconds" was a first load.
D71 The evidence page now opens with one summary row (symptom, record count, dates, linked investigation), then the records, then the search for earlier work. Pair scores and the weekly chart are behind a "Show weekly counts and pair scores" button. Settings uses pickers for the project, its work types and Confluence spaces, each read with the viewer's own permissions; when a list cannot be read the field falls back to typing the key. The project tab and the panel use the app's own icon (`assets/icons`).
D72 Production was deployed as 2.3.0 on 14 December 2026 (same code as development 4.6.0) with the team's go-ahead, and checked on `fieldsignal.atlassian.net`: icon, demo setup upgrading the synthetic past investigations to Done with closure labels, the "reported again after closure" finding, and the Settings pickers. No new scopes were added, so existing installations need no upgrade step.

## Decisions made while building (15 December 2026)

D73 After studying the Codegeist 2025 winners and public GitHub repositories that describe themselves as 2026 entries, three gaps were closed: a README written for judges (pitch, screenshots, how to try it, modules) with the build log moved to `docs/STATUS.md`; an MIT licence; and the Forge template's `AGENTS.md` (instructions for AI assistants) no longer tracked in the public repository.
D74 An Overview tab was added: summary figures (signals, P1 or P2, with a Jira investigation, reported again after closure, missing a component), complaint records by component, records in signals by symptom, records per week and the largest signals. Every figure is record volume or a count of signals, never a failure rate.
D75 Optional part numbers (engine-0.2.0). A `part_number` CSV column; two records with the same part number get +0.1 on their pair score, never when one text sets the symptom aside; the explanation says how many pairs shared a part number. The history search queries the part number first and gives the reason "Part number ... mentioned in text". Records without part numbers score exactly as before, so the public-complaint evaluation still applies.
D76 A Teamwork Graph connector (`graph:connector`, writing signals into the graph) was considered and not built. It is designed for data from external tools, needs a site admin to click Connect in Atlassian Administration before it works, and restricts regulated data. Atlassian staff stated that querying Teamwork Graph qualifies for the bonus, which FieldSignal already does as the viewing user.
D77 Production was deployed as 2.4.0 on 15 December 2026 (same code as development 4.9.0) with the team's go-ahead and the Overview tab was checked on the trial site. No new scopes, so existing installations need no upgrade step.
