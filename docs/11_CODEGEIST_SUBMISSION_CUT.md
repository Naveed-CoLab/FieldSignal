# 11. Codegeist Submission Cut

## Rules as read on 11 December 2026
Source: Codegeist 2026 overview page on Devpost. The separate rules page was not read; verify both before submitting.
- Build on Forge and integrate at least one Atlassian product or platform capability (Jira, Confluence, Jira Service Management, Bitbucket, Teamwork Graph, Rovo).
- Category: **Apps for Specialized Industries** (the page names healthcare, finance, manufacturing and automotive).
- Challenge theme: use organizational context to help teams ship with confidence, for example “surfacing the right knowledge at the right moment”.
- Submit: an installation link with instructions for judges; a public YouTube demo video under 5 minutes; the chosen category and bonus prizes; an explanation of how the project meets the technology requirement.
- Deadline reported by Atlassian: 22 December 2026, 12:00 PM PT.
- Judging, 20% each: Technological Implementation; Design; Potential Impact; Innovation/Idea; Presentation.

## Required entry slice (must work end to end)
1. Forge installation, admin setup and **one-click demo workspace**.
2. Fixed-schema CSV import with provenance.
3. Symptom dictionary and suggest-and-confirm grouping, with a small labelled benchmark run as a regression test.
4. Signal list and evidence detail.
5. Permission-aware Jira investigation search and Confluence knowledge search (if configured).
6. **FieldSignal issue panel** on investigation issues.
7. **Recurrence check on issue creation** with one permission-safe comment.
8. **Missing-component prompts** in the panel, Data Import and the agent.
9. Rovo agent with suggested prompts: explain, retrieve context, check an issue, prepare draft.
10. User-confirmed Jira issue creation or linking.
11. Reliable judge setup and demo documentation.

These are one coherent vertical slice, not independent modules. FieldSignal has three pages only: Quality Signals, Data Import, Settings.

## Stretch (only after the slice works)
1. Record-volume trend.
2. Draft investigation brief written to Confluence.

## Bonus only (after stretch)
1. Teamwork Graph enrichment — attempt first; the challenge text is built around it.
2. MCP tools via `rovo:mcp`.
3. Marketplace listing submission — eligibility needs only a listing link or the Marketplace review ticket link, so submit as soon as the app installs cleanly.
4. Live external connectors; advanced analytics.

Bonus prizes as listed: six winners of $1,500 each for Best Agents (Rovo/Assignable agents), Best app with Atlassian MCP, Best apps with Teamwork Graph integration, and Best Marketplace published app. If a bonus feature fails, hide or disable it cleanly; the core workflow must remain complete. Never claim a bonus that is only a slide or mockup.

## How each criterion is earned
- **Technological Implementation** (“genuine, working, non-trivial … not just a shallow wrapper or a single hardcoded demo path”): two real entry points, real Jira and Confluence API calls, a trigger and queue, permission-aware retrieval, and a demo workspace a judge can change and re-run.
- **Design** (“a complete, coherent product experience”): the value sits in the issue panel; setup, empty, error and permission states exist.
- **Potential Impact** (“a credible, specific case … for a real audience”): one named persona, one task timed with and without FieldSignal, no invented ROI.
- **Innovation/Idea**: recurrence found unprompted — a new investigation is connected to what the organization already learned, with evidence and caveats.
- **Presentation** (“clearly demonstrate the project working end-to-end”): one person, one story, the real app.

## Demo sequence (target 4:50; hard limit 5:00)
Open with a person and a situation, not a slide. Record the real app on the demo workspace.

| Time | What is shown |
|---|---|
| 0:00–0:30 | Monday morning. A quality engineer at a Tier-2 steering supplier opens a new investigation in Jira for a customer complaint: assist cuts out while parking. She has not asked FieldSignal anything. |
| 0:30–1:15 | The FieldSignal panel on that issue already shows a related candidate signal, a prior investigation and an 8D page, each with a reason and the synthetic-demo label. The single FieldSignal comment is on the issue. |
| 1:15–2:00 | She opens the signal: seven complaints in different words, why they were grouped, the dictionary mappings, the triage rule, and a same-component complaint that was correctly kept out. |
| 2:00–2:35 | Where the data came from: CSV import, validation, and the prompt asking for the component on ungrouped records. |
| 2:35–3:25 | Rovo, from a suggested prompt: “Check this issue for related history”, then “Prepare an investigation plan” — cited, with unknowns listed. |
| 3:25–4:05 | She confirms. The issue is linked to the signal. If built: the draft brief appears in Confluence with only the problem description filled in. |
| 4:05–4:35 | Only if working: Teamwork Graph context or an MCP client calling a FieldSignal tool. Otherwise: the labelled-benchmark result and the QMS boundary. |
| 4:35–4:50 | One sentence: what FieldSignal does, who it is for, and what in the demo was synthetic. |

Demo cautions:
- The recurrence comment can take up to 3 minutes to arrive. Create the issue before recording that scene, or cut between creation and the comment. Do not fake the timing in a way that misrepresents the product; say “a moment later”.
- State on screen and in voice which content is synthetic.
- Do not show a feature that the judge's installation cannot reproduce.

## Devpost write-up checklist
Past winners' pages were specific and candid. Include:
- a one-sentence pitch and the persona;
- what it does, as a short numbered flow;
- how it was built: Forge modules, storage choice, the trigger-and-queue design, who the app acts as and why;
- the permission-safe comment design and why it exists;
- test coverage and the benchmark result, described as a regression test;
- challenges and platform limits actually hit;
- what is synthetic, and what was not validated with customers;
- an installation and configuration guide, starting with “Load demo workspace”;
- six to ten screenshots covering panel, signal detail, import, agent and setup;
- what is next, using the maturity levels.

## Submission hygiene
Verify current official rules, category, bonus eligibility, install link on a clean site, permissions, video length and visibility, and disclosure. Test the judge path from install to first result with a user who is not the developer.
