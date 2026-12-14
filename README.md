# FieldSignal

Automotive Quality Investigation Intelligence for Jira — an Atlassian Forge app for Codegeist 2026 (Apps for Specialized Industries).

The specification is in [`docs/`](docs/00_README.md) (V2.3). This repository implements it.

## Status (14 December 2026)

"Checked live" means exercised in the real app on the Codegeist development site `one-atlas-isio.atlassian.net` (project AUTO), in the development environment. The production row below says what was checked in production.

| Part | State |
|---|---|
| Domain engine (`src/domain`) | Built and tested. Symptom dictionary `dict-0.2.1` with 34 concepts (6 before 14 December); context must sit within ten words of the symptom phrase; "might happen" wording is skipped |
| Recall retrospective (`datasets/benchmark/RECALL_RETROSPECTIVE.md`) | For 72 recalls of the same ten vehicles: was a complaint group on the same symptom there before the recall? Mostly no (one of 72 reached a third report, 302 days before). FieldSignal is not described as a recall predictor |
| "Reported again after closure" (`src/domain/closure.ts`) | Checked live on the development site (4.6.0): on the signal page (9 of 9 records dated after AUTO-1 was closed on 2026-08-20), as a tag on the signal list, and in the work item panel of AUTO-11. Dates only, with a fixed caveat; the agent actions return it as an observed fact |
| Evaluation on public complaint text (`datasets/benchmark/PUBLIC_COMPLAINTS_EVAL.md`) | On 1,128 held-out NHTSA complaints from four vehicles: a symptom found in 43%, 90% of matches in an expected category, 49 of 50 sampled matches right (one reviewer, the AI assistant). Numbers only; no complaint text in the repository |
| Demo data (`datasets/demo`) | Two synthetic files: `complaints.csv` (steering, brakes, battery module) and `complaints-b.csv` (climate, infotainment, doors, charging, windows, one wording-only group) |
| One-click demo workspace (`src/frontend/DemoSetup.tsx`) | Checked live on the development site (4.3.0; 4.4.0 only renames one symptom label and was not rechecked): loads both files, creates the synthetic issues and pages, creates nothing twice. Checked in production 2.2.0 on `fieldsignal.atlassian.net`: 30 records imported, 4 synthetic issues created, the 3 existing pages recognised, 11 signals from 59 records |
| Application service and storage (`src/app`, `src/storage`) | Built and tested (Forge Key-Value Store, chunked) |
| CSV import, signals, evidence view, review, settings | Checked live, including a real file upload and bad files. Settings uses pickers for project, work types and spaces (4.6.0); the evidence page opens with a summary row and keeps pair scores one click away |
| History search in Jira and Confluence (`src/app/historySearch.ts`) | Checked live. Runs as the viewing user; results with no matching evidence are hidden and counted |
| Issue panel (`src/frontend/issuePanel.tsx`) | Checked live: related signal, link button, prior investigations, background-check note, "reported again" note. Loads in two steps (signals first, then the searches); the app's own server work is about 1.7 s, the rest is Jira starting the panel |
| Create or link a Jira investigation from a signal (`src/app/investigations.ts`) | Checked live: preview, cancel, create (AUTO-6), link, unlink, unknown-key error |
| Recurrence check on new work items (`src/app/recurrence.ts`, `src/triggers`) | Checked live: fired about four seconds after creation; one comment on a matching issue, none on an unrelated one, none while switched off |
| Rovo agent (`src/rovo`, `src/app/agentActions.ts`) | All seven actions checked live in Rovo chat, including `who-has-context`. All read-only; `prepare-investigation` returns a draft and writes nothing |
| Teamwork Graph "Who has context?" (`src/app/orgContext.ts`) | Checked live in the signal view and through the Rovo agent: person, recorded connections and teams returned from the graph as the viewing user. Not checked in the issue panel (same component) or with a second user |
| MCP server (`rovo:mcp`, seven read-only tools) | Deployed and registered: Atlassian Administration shows the app's tools, with external exposure off (the default). **Not yet called by an MCP client or a Rovo Studio agent** |
| Synthetic Confluence demo pages (`src/app/demoPages.ts`) | Checked live in space ENGS: create (3 pages), second click creates none, remove (only those 3), re-create. The history search then lists the 8D and FMEA pages and hides the unrelated control plan |
| Deployment | **Development** environment, version 4.6.0 (closure finding, faster panel, pickers, app icon), installed in Jira and Confluence on the development site. **Production** environment, version 2.3.0, deployed on 14 December 2026 from the same code as development 4.6.0 (commit e9b9ac1). Checked there after the deploy: app icon on the project tab, demo setup closing the synthetic past investigations (KAN-5 to KAN-7), "reported again after closure" on the steering signal (9 of 9 records after 2026-08-20), Settings pickers listing project KAN and space MFS. Sharing is on ("Sharing with anyone") and the installation link for Jira and Confluence is in `INSTALL_LINK.txt`, which is not committed |
| Production install test (14 December 2026) | Installed from the link on the earlier trial site `fieldsignal.atlassian.net` (team-managed project KAN, space MFS) as version 2.0.0; 2.1.0 adds only the Settings refresh fix, which was checked there after the redeploy. Checked there on 2.0.0: link page, install for both products, project tab, Settings, synthetic dataset, synthetic Confluence pages, signal list and evidence, history search in Jira and Confluence, "Who has context?", issue panel. Confluence needed a second click on Install. **Not checked in production:** Rovo agent (no Rovo on that site), MCP, CSV upload, creating an investigation, recurrence comment. The link refuses a site that already has the development copy, so the two cannot share a site through the link |
| Labelled pair benchmark and calibration run | Not started; the engine runs with an uncalibrated threshold, labelled as such |

Scopes: `storage:app`, `read:jira-work`, `write:jira-work`, `search:confluence`, `read:graph:issue:jira`, `read:graph:issue-comment:jira`, `read:graph:page:confluence`, `read:graph:user:atlassian`, `read:graph:team:atlassian`, `read:space:confluence`, `write:page:confluence`, `delete:page:confluence`.

189 automated tests pass. They cover the engine, the dictionary, both demo files, the services, the closure check, the agent actions, the Teamwork Graph queries and the demo loaders; the UI has no automated tests.

## What the domain engine does

All of it is plain TypeScript with no Forge imports, so it runs and is tested without a tenant.

| Module | Purpose | Spec |
|---|---|---|
| `csv.ts` | Parse and validate the fixed-schema CSV; row-level errors; idempotent duplicates; formula-safe export | `docs/03` |
| `normalize.ts` | Text normalisation, n-grams, component aliases | `docs/04` |
| `dictionary.ts` | Curated, versioned symptom dictionary with context and negation rules | `docs/04` |
| `similarity.ts` | Deterministic pair features: concept match, word and character TF-IDF | `docs/04` |
| `grouping.ts` | Suggest-and-confirm groups, cohesion flag, stable ids, explanations | `docs/04` |
| `triage.ts` | P1/P2/P3 review priority, with the rule that fired | `docs/02` |
| `calibrate.ts` | Threshold selection against a labelled benchmark | `docs/04` |
| `query.ts`, `atlassianQueries.ts` | Query variants, bounded JQL/CQL, the permission-safe comment | `docs/05`, `docs/06A` |
| `ranking.ts` | History ranking with missing-feature renormalisation and coverage | `docs/05` |
| `trend.ts` | Weekly record volume (not a failure rate) | `docs/06A` |
| `closure.ts` | When earlier work was closed, and which records are dated after it | `docs/SOURCES_AND_DECISIONS.md` D65 to D67 |

## Run the tests

```
npm install
npm test
npm run typecheck
```

## Tooling

- Node.js: the Forge CLI supports 22.x or 24.x. It runs on 26 with a warning; switch to 24 if deploys misbehave.
- Forge CLI: `npm install -g @forge/cli` (16.1.0 at the time of writing).
- UI: Forge UI Kit (`@forge/react`), which renders Atlassian Design System components natively. It includes the file picker, dynamic table, tabs, lozenges, section messages and charts this app needs.

## Next steps

1. Call the MCP tools from a client (a custom agent in Rovo Studio, or an external client after a site admin enables the tools).
2. Check the Rovo agent in production on a site that has Rovo (the production test site has none).
3. Finish the Devpost draft: the personal fields, the bonus prize choice, screenshots and the video link (`docs/15_DEVPOST_SUBMISSION.md`).
4. Record the demo video (`docs/14_DEMO_VIDEO_SCRIPT.md`) and submit.

The FieldSignal panel appears on a work item after it is added from the Apps button; a Jira admin can choose "Show for all work items" in the panel menu.

In company-managed Jira projects the FieldSignal tab is not shown by default: add it from the "+" at the end of the project's tab bar.

Run every `forge` command from your own terminal. Deploys take a few minutes.

Build order and rules: `docs/13_CLAUDE_BUILD_INSTRUCTIONS.md`.

## Honesty rules that apply to the code

A candidate signal is not a confirmed defect or root cause. Similarity is not causality. Record volume is not a failure rate. A ranking score is not a probability. Missing values are unknown, never guessed. All demo data is synthetic.
