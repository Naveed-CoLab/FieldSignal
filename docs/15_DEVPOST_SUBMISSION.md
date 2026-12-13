# Devpost submission text

Draft text for the Codegeist 2026 submission form. Paste section by section. Check the official rules page before submitting; it could not be read by an automated client, so the requirements below come from the overview page and secondary sources.

**Before pasting:** replace every `<...>` placeholder, and remove any feature whose live check in `README.md` is not marked as passed.

## Name
FieldSignal

## Tagline
From scattered complaints to one investigation, with the history and the people already attached.

## Category
Apps for Specialized Industries (automotive and manufacturing quality).

## Bonus prizes claimed
- Best Rovo agent: FieldSignal Quality Assistant (`rovo:agent`, seven actions).
- Best app with Atlassian MCP: `rovo:mcp` server exposing the same seven read-only tools.
- Best Teamwork Graph integration: "Who has context?" reads Teamwork Graph through the Forge Teamwork Graph API.

## Inspiration
In automotive supply, a field problem rarely arrives as one clear report. It arrives as complaints, weeks apart, from different dealers, each in its own words: "assist cuts out when parking", "EPS dropout at full lock", "steering went heavy for a second". Each one looks minor. The pattern is only visible when someone reads all of them together, and the fact that the team already investigated something similar two years ago lives in an old Jira issue and an 8D report that the new engineer has never seen.

Quality teams already run their investigations in Jira and keep their 8D reports, FMEAs and control plans in Confluence. The missing piece is the step before the investigation: noticing that there is something to investigate, and starting with the organisation's memory instead of a blank page.

## What it does
FieldSignal is a Forge app for Jira and Confluence.

1. **Finds candidate signals in complaint records.** Import a CSV of complaints. FieldSignal validates every row, then suggests groups of records on the same component that describe the same symptom in different wording. Each group shows the original text, the phrase that was matched, the score of every pair, the weekly record volume and the triage rule that fired.
2. **Answers "have we seen this before?"** For a signal or a Jira work item, it searches the chosen Jira project and the approved Confluence spaces as the viewing user, ranks what it finds, and states why each result may be relevant. Results with no matching evidence are hidden and counted.
3. **Answers "who has context?" with Teamwork Graph.** For the related prior work, it asks Teamwork Graph who reported, was assigned to or commented on those work items, who owns or contributed to those pages, which teams those people are in, and what other work is linked.
4. **Turns a signal into an investigation.** One click shows exactly what will be written; a second click creates the Jira work item, as that person, with the evidence, the unknowns and a checklist. An existing work item can be linked instead.
5. **Watches new work items.** When a work item is created in the project, FieldSignal checks it against the signals and the history. If an admin has switched the option on, it leaves one comment that says related history may exist and names nothing. The panel on the work item then shows the details using the reader's own permissions.
6. **Rovo agent and MCP server.** The FieldSignal Quality Assistant lists and explains signals, finds prior investigations, checks a work item for recurrence, lists records with missing data, finds who has context and prepares an investigation draft. The same seven read-only actions are exposed as MCP tools.

## How we built it
- **Forge, Runs on Atlassian.** `jira:projectPage`, `jira:issuePanel`, `trigger` on `avi:jira:created:issue`, `rovo:agent`, `rovo:mcp`, `action` and `function` modules. UI Kit only. Forge Key-Value Store for records, signals, decisions and links. No external service, no egress, no external model.
- **A deterministic engine.** Plain TypeScript with no Forge imports: a curated symptom dictionary with context and negation rules, word and character TF-IDF, a composite pair score, suggest-and-confirm grouping and rule-based triage. The same file always produces the same signals, and every suggestion can be explained from its inputs.
- **Permission-first retrieval.** Every Jira, Confluence and Teamwork Graph call made for a person runs as that person (`api.asUser()`), so nothing can be shown that they could not open themselves.
- **Teamwork Graph API.** Curated queries only (`objects`, `jiraWorkItemComments`, `jiraWorkItemHierarchy`, `confluencePageOwners`, `confluencePageContributors`, `atlassianUserInTeams`), batched with field aliases so one request covers all related items.
- **Tests.** 153 automated tests cover the engine, the services, the agent actions, the Teamwork Graph queries and the demo loaders, against in-memory fakes of Jira, Confluence and the graph.

## Challenges
- **A background check has no user.** The work-item-created trigger runs as the app, so it cannot know what each later reader may see. We store only whether something was found, never what, and the comment contains no key, title, excerpt or count. The panel does the real search again as the reader.
- **Search recall versus honesty.** A real Confluence space returned unrelated pages that ranked low but were still listed. A result is now shown only when a shared symptom, real wording overlap or a component match connects it to the query.
- **Negation and near-misses.** "Steering heavy all the time" is not "assist cuts out", and "unrelated to assist loss" is not a match. The dictionary carries context and negation rules, with hard negatives in the test data.
- **An empty graph answer is ambiguous.** Teamwork Graph returns empty rows, not an error, when a scope has not been granted. The app says "nothing you can see, or the permission was not granted", never "nobody has context".

## What we are proud of
- Every number on screen can be traced to its inputs, and every claim is scoped: a candidate signal is not a confirmed defect, similarity is not causality, record volume is not a failure rate, a ranking score is not a probability.
- The agent refuses to state a root cause, a supplier fault or a prediction, and cannot write anything.
- Missing data is never guessed. A complaint with no component is listed for a person to complete, not forced into a group.

## What we learned
Organisational context is two things: the documents and the people. Text search finds the first. Teamwork Graph supplies the second, and it is the second that gets a new engineer to the right conversation on day one.

## What is next
- A labelled benchmark and a calibrated grouping threshold (the current threshold is an uncalibrated starting value, and the UI says so).
- Assigning a missing component from the approved list, with an audit trail.
- A draft 8D brief in Confluence created from a confirmed signal.
- A Teamwork Graph connector so candidate signals become graph objects that Rovo Search can find.

## Built with
Forge, UI Kit, Forge Key-Value Store, Jira REST API v3, Confluence REST API, Teamwork Graph API, Rovo agent, Rovo MCP, TypeScript, Vitest.

## Installation link
Paste the link saved in `INSTALL_LINK.txt` (kept out of the repository). It covers Jira and Confluence.

## Demo video
`<paste the public YouTube link>`

## Setup and testing instructions for judges
All demo content is synthetic and labelled as such. Setup takes about five minutes.

1. Open the installation link and install FieldSignal in **Jira**. Open it again and install it in **Confluence** on the same site.
2. In Jira, open a project (company-managed or team-managed). In a company-managed project, add the **FieldSignal** tab from the **+** at the end of the project's tab bar.
3. **Settings** tab: enter the project key, optionally the issue type names used for investigations (for example `Task, Bug`), and one Confluence space key. Switch on **Post one comment when possible related history is found**. Save.
4. **Data Import** tab: click **Load synthetic demo dataset**, then **Create synthetic past investigations** and **Create synthetic knowledge pages**. Wait about two minutes for Confluence to index the pages.
5. **Quality Signals** tab: open the signal on *Electric steering assist* with **View evidence**.
   - **Find previous investigations** lists the synthetic earlier investigation first and the 8D page under Confluence knowledge.
   - **Ask Teamwork Graph** lists the people connected to that prior work and their teams.
   - **Create Jira investigation** shows a preview; **Confirm and create** creates the work item.
6. On the board, create a work item with the summary `Power steering assist cuts out when turning at low speed`. Within a minute FieldSignal adds one comment. Open the work item, click the **Apps** button under the title and choose **FieldSignal** to see the panel. (A Jira admin can choose **Show for all work items** in the panel menu.)
7. Open **Rovo chat**, choose the agent **FieldSignal Quality Assistant**, and try: `Show me new candidate signals`, `Who has context on this signal?`, `Prepare an investigation plan for <signal id>`, `What is the root cause?`
8. To remove everything: Data Import > **Remove them** under both demo sections, then **Remove imported data**.

Notes for judges:
- Jira may ask you to **Allow access** the first time; FieldSignal acts with your own permissions.
- "Who has context?" needs the Teamwork Graph permissions granted for FieldSignal (Atlassian Administration > Connected apps > FieldSignal > Permissions). If they are off, the answer is empty rather than an error.
- External MCP clients are off by default; a site admin enables the tools under Connected apps. Custom agents in Rovo Studio can use the tools without that step.
