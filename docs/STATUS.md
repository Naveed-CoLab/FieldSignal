# Build status

What has been checked, where, and on which version. Moved here from the README on 15 December 2026.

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

209 automated tests pass (16 December 2026). They cover the engine, the dictionary, both demo files, the services, the closure check, part numbers, the overview, the 8D draft, the agent actions, the Teamwork Graph queries and the demo loaders: 97% of lines in `src/domain`, `src/app` and `src/storage` (`npm run coverage`). The UI and the Forge wrappers have no automated tests.

## Next steps

1. Call the MCP tools from a client (a custom agent in Rovo Studio, or an external client after a site admin enables the tools).
2. Check the Rovo agent in production on a site that has Rovo (the production test site has none).
3. Finish the Devpost draft: the personal fields, the bonus prize choice, screenshots and the video link (`docs/15_DEVPOST_SUBMISSION.md`).
4. Record the demo video (`docs/14_DEMO_VIDEO_SCRIPT.md`) and submit.

The FieldSignal panel appears on a work item after it is added from the Apps button; a Jira admin can choose "Show for all work items" in the panel menu.

In company-managed Jira projects the FieldSignal tab is not shown by default: add it from the "+" at the end of the project's tab bar.

Run every `forge` command from your own terminal. Deploys take a few minutes.

Build order and rules: `docs/13_CLAUDE_BUILD_INSTRUCTIONS.md`.

## 15 December 2026

- Overview tab (development 4.8.0 and 4.9.0): checked live on the development site. Summary figures (11 signals, 46 of 59 records grouped, 3 at P1 or P2, 1 with a Jira investigation, 1 reported again, 5 missing a component), records by component, records in signals by symptom, records per week, and the largest signals. The horizontal charts needed the category in `xAccessor` and the rows reversed to put the largest on top; both found on the live site and fixed in 4.9.0.
- Part numbers (engine-0.2.0): covered by tests; not yet seen live, because the development site's demo records were imported before the column existed and are not imported twice. A fresh install, as judges get, loads them with the part numbers.
- Production deployed as 2.4.0 (same code as development 4.9.0, commit a9f481b) with the team's go-ahead, and checked on `fieldsignal.atlassian.net`: the Overview tab shows 11 signals, 46 of 59 records grouped, 3 at P1 or P2, 1 reported again, 5 missing a component, and the charts with the largest component on top.

## 16 December 2026

- "Draft 8D report" (development 4.10.0 to 4.13.0): checked live on the development site; preview 2.7 s, page created in 3.4 s, rendered correctly in Confluence. Four wording and display problems found live and fixed (D82). Production deployed as 2.5.0 (commit 8f065ec) with the team's go-ahead and checked on `fieldsignal.atlassian.net`: preview 2.9 s, page created in MFS in 3.8 s, all sections present (D83).
- Engine speed-up with identical output on 2,719, 3,909 and 4,641 public complaints (fingerprints compared before and after); 1,128 held-out complaints group in 1.4 s on a 2019 laptop processor (D80).
- Coverage measured: 97.4% of lines in the engine and app logic (D81).
- Demo video rebuilt with the 8D beats and a two-voice narration (2:33), uploaded as https://youtu.be/jzeiOKgWF7g and set as the Devpost video. The project is submitted on Devpost (5 of 5 steps); it can be edited until the deadline.
