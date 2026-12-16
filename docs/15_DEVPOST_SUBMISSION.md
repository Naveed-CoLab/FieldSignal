# Devpost submission text

Text for the Codegeist 2026 submission form, in the order of the form's pages. The official rules (https://codegeist2026.devpost.com/rules) were read in full on 14 December 2026.

Rules that shape this page: the video must be public on YouTube and under five minutes, with no third-party trademarks or music without permission; one submission can win at most one grand prize and one bonus prize, and the form accepts **one** bonus prize.

Every source quoted in the project story was opened on 14 December 2026 and the quoted words were checked on the page.

---

## Page 1: Project overview

**Project name**

FieldSignal | Automotive quality signals for Jira

**Elevator pitch** (200 characters at most)

Groups scattered customer complaints into one signal, finds the earlier investigation, flags if the problem came back after it was closed, and shows who worked on it. For automotive quality teams.

---

## Page 2: Project details (public)

### About the project

```markdown
**In short:** car-parts suppliers hear about a field problem as scattered complaints in different words, and the team that solved it last time is hard to find. FieldSignal, a Forge app for Jira and Confluence, groups those complaints into one signal, finds the earlier investigation, flags when complaints continued after it was closed, shows who worked on it through Teamwork Graph, and drafts the next 8D in Confluence.

## The problem

A field problem at a car-parts supplier almost never arrives as one clear report. It arrives as complaints spread over weeks, from different dealers, each in its own words: "assist cuts out when parking", "EPS dropout at full lock", "steering went heavy for a second". Each one looks minor. The pattern only shows when somebody reads them side by side, and nobody has the time.

The second half of the problem is memory. When an engineer does open an investigation, the team has often seen something like it before. That knowledge sits in an old Jira work item and an 8D report in Confluence, written by people who have since moved teams.

This is a recognised weakness in the industry, not just our impression:

- Problem solving is the most common major finding in IATF 16949 audits. Clause 10.2.3 accounts for 12.16% of all major nonconformities, more than twice the next clause ([IATF, top ten major nonconformities, 12 months to October 2026](https://www.iatfglobaloversight.org/wp/wp-content/uploads/2026/11/2026-10_TopTenMajorNC-12MonthMD-EN.pdf)).
- When the IATF tightened that clause, it gave its reason in one sentence: "Corrective actions are often observed to miss the important step of prevention of recurrence." ([IATF 16949 Sanctioned Interpretations, clause 10.2.3](https://www.iatfglobaloversight.org/wp/wp-content/uploads/2025/11/IATF-16949-SIs-Nov-2025.pdf))
- In the AIAG and Deloitte Quality 2020 survey, carmakers and suppliers both ranked problem solving among the two issues that hurt quality most, and almost two-thirds said their organisation was at best moderately capable at it ([AIAG, 2015](https://blog.aiag.org/inadequate-problem-solving-tops-the-list-of-automakers-quality-concerns)). The survey is old; the audit figures above suggest the problem is not.
- Even the US safety regulator missed a pattern in complaint text. The Department of Transportation's Inspector General found that NHTSA held early-warning data and consumer complaints about the GM ignition switch "for more than a decade" before the 2014 recall, and that some "consumer complaints were miscategorized or lacked sufficient detail to link them to the ignition switch defect" ([DOT OIG, report ST-2015-063](https://www.oig.dot.gov/library-item/32523)).
- A study at one automotive battery plant found that reuse of earlier problem-solving work "rarely happens, mainly because of the difficulties in finding and analyzing information" ([Camarillo, Ríos and Althoff, 2017](https://link.springer.com/chapter/10.1007/978-3-319-72905-3_11)).

The cost is not small. US-based auto parts suppliers that report warranty costs paid $2.18 billion in claims in 2025 ([Warranty Week](https://www.warrantyweek.com/archive/ww20260604.html)).

Quality teams already run investigations in Jira and keep 8D reports, FMEAs and control plans in Confluence. What is missing is the step before the investigation: noticing that there is something to investigate, and starting from what the organisation already knows.

## What it does

FieldSignal is a Forge app for Jira and Confluence.

1. **Finds candidate signals in complaint records.** Import a CSV of complaints. FieldSignal checks every row, then suggests groups of records on the same component that describe the same symptom in different wording. Each group shows the original text, the phrase that matched, the score of every pair, the weekly record volume and the rule that set its review priority. When the file has part numbers, two complaints that name the same part get a small, stated boost, and the history search looks for that part number too. An Overview tab shows the records by component and by symptom, per week, and the largest signals.
2. **Answers "have we seen this before?"** For a signal or a Jira work item, it searches the chosen Jira project and the approved Confluence spaces as the person looking, ranks what it finds and says why each result may be relevant. Results with nothing in common are hidden and counted.
3. **Flags a problem that came back after it was closed.** This is the IATF point above, turned into a check. If an earlier work item on the same symptom was closed, and complaints in the signal are dated after that day, the signal says so. In the demo, it shows that the earlier steering investigation was closed on 20 August and that all nine complaints in the signal are dated after that day. The same note appears on a new work item raised after the closure, as a tag in the signal list, and in the agent's answers. It compares dates and nothing else. It does not say why the reports continued, and it never says the earlier fix failed; that judgement stays with the engineer.
4. **Answers "who has context?" with Teamwork Graph.** For the related earlier work, it asks Teamwork Graph who reported, was assigned to or commented on those work items, who owns or contributed to those pages, and which teams those people are in.
5. **Turns a signal into an investigation and an 8D draft.** One click shows exactly what will be written. A second click creates the Jira work item, as that person, with the evidence, the unknowns and a checklist. An existing work item can be linked instead. **Draft 8D report** writes one Confluence page that starts the 8D: D0 and D2 filled from the records, the earlier work and its closure days for D4, the "reported again after closure" finding for D7, and the people Teamwork Graph connects to that work as candidates for D1. Containment, root cause and actions stay marked *To do*, and people are named without being mentioned, so nobody is notified.
6. **Watches new work items.** When a work item is created in the project, FieldSignal checks it against the signals and the history. If an admin has switched the option on, it leaves one comment saying related history may exist. The comment names nothing. The panel on the work item then shows the details with the reader's own permissions.
7. **Rovo agent and MCP tools.** The FieldSignal Quality Assistant lists and explains signals, finds earlier investigations, checks a work item for recurrence, lists records with missing data, finds who has context and prepares an investigation draft. The same seven read-only actions are exposed as MCP tools, with a `SKILL.md` in the repository for third-party agents.

## Try it in three minutes

1. Install FieldSignal for Jira and Confluence from the installation link on this page.
2. Open a Jira project, then the **FieldSignal** tab. In **Settings**, choose one Confluence space and save.
3. On **Quality Signals**, click **Set up demo workspace**. It loads synthetic complaints, past investigations and knowledge pages, all labelled and removable.
4. Open the **Electric steering assist** signal and click **Find previous investigations**: the earlier investigation, closed on 20 August, and the note that all nine complaints came after it.
5. Click **Ask Teamwork Graph** for the people behind that work, then **Draft 8D report** and **Create page** for the 8D starting page in Confluence.

The full steps, including the work item panel and the Rovo agent, are in the testing instructions.

## How we built it

- **Forge, running entirely on Atlassian.** A Jira project page with four tabs, a work item panel, a trigger on work item creation, a Rovo agent, an MCP server and seven actions. UI Kit only. All data is in the Forge Key-Value Store. Nothing leaves the site and no external model is called.
- **A deterministic engine.** Plain TypeScript with no Forge imports: a curated dictionary of 34 symptoms, each with context and negation rules, word and character TF-IDF, a combined pair score, and rule-based review priority. The same file always gives the same groups, and every suggestion can be traced back to its inputs.
- **Permissions first.** Every Jira, Confluence and Teamwork Graph call made for a person runs as that person, so the app cannot show anyone something they could not open themselves.
- **Teamwork Graph.** Read-only queries for the people, teams and linked work around earlier investigations, batched so one request covers all related items.
- **Closure dates you can check.** The closure day comes from Jira's resolution date, or from a `closed-YYYY-MM-DD` label when a team migrated its history and the resolution date is really the migration day. A date is never read from free text.
- **Tests.** 209 automated tests cover the engine, the closure check, part numbers, the overview, the 8D draft, the services, the agent actions and the graph queries: 97% of the lines in the engine and app logic. The Forge wrappers and the UI are checked on live sites.
- **Measured speed.** Grouping the 1,128 held-out public complaints takes 1.4 seconds, and 4,641 complaints 9.6 seconds, on a 2019 laptop processor. A rewrite of the pair scoring made large imports up to three times faster with byte-for-byte identical results, which keeps large imports well inside Forge's 25-second limit.

## Does it work on text we did not write?

The demo data and the dictionary were written by the same people, so a clean demo proves very little. We measured the engine on public consumer complaints from NHTSA instead: ten vehicle model-years from ten makes, with the dictionary tuned on six of them and then run once on the other four.

On those four held-out vehicles (1,128 complaints, about 85 words each):

- the dictionary found a symptom in 43% of complaints;
- 90% of its matches fell in an NHTSA category where that symptom is expected;
- 49 of 50 sampled matches were right when read in context (one reviewer, so treat it as a sanity check);
- on one vehicle the engine grouped 52 of 300 complaints under a single battery-drain symptom.

More than half of real complaints still get no symptom, and coverage is uneven: wipers, suspension and airbags are barely covered. The method and all the numbers are in the repository. The complaint text is not, and the app's demo data is synthetic and labelled as such.

We also asked a harder question and got a mostly negative answer. For 72 public recalls of the same ten vehicles, was a complaint group on the same symptom already there before the recall? Only once in 72 had a group reached three reports beforehand. Most recall notices are not written in symptom words, and many come before the complaints do. So we do not call FieldSignal an early-warning system for recalls. It helps a team see a pattern in its own complaints and connect it to its own history, and that is what we claim.

## Challenges

- **A background check has no user.** The trigger runs as the app, so it cannot know what a later reader may see. It stores only whether something was found, never what, and its comment contains no key, title or count. The panel runs the real search again as the reader.
- **Real complaints are long.** A 90-word complaint mentions many parts. Our first dictionary matched "lost" and "assist" forty words apart. Context now has to sit close to the symptom phrase, and "the engine could stall" is no longer read as "the engine stalled".
- **Recall against honesty.** A real Confluence space returned unrelated pages that ranked low but were still listed. A result is now shown only when a shared symptom, real wording overlap or a component match connects it to the query.
- **A closure date is not always the closure date.** Our own synthetic history was closed on the day we loaded it, so every complaint looked "earlier". Real teams have the same problem when they migrate old investigations into Jira. We added an explicit closure label and made the app say which source each date came from.
- **An empty graph answer is ambiguous.** Teamwork Graph returns empty rows, not an error, when a permission is missing. The app says "nothing you can see, or the permission was not granted", never "nobody has context".

## What we are proud of

- Every number on screen can be traced to its inputs, and every claim is scoped. A candidate signal is not a confirmed defect. Similar wording is not the same cause. Record volume is not a failure rate. A ranking score is not a probability.
- The agent will not state a root cause, a supplier fault or a prediction, and it cannot write anything.
- "Reported again after closure" shows dates, not blame. It tells the engineer where to look, and leaves the conclusion to them.
- Missing data is never guessed. A complaint with no component is listed for a person to complete.

## What we learned

Organisational context is two things: the documents and the people. Text search finds the first. Teamwork Graph supplies the second, and it is the second that gets a new engineer to the right conversation on day one.

## What is next

- A labelled set of "same problem / different problem" pairs from real data, so the grouping threshold can be calibrated. Today it is a starting value and the app says so.
- Trying the closure check on a real team's closed investigations, to see how often it points at something they had missed.
- Wider symptom coverage, guided by the complaints that currently match nothing.
- Assigning a missing component from an approved list, with an audit trail.
- Moving very large imports to a background job. The engine compares records in pairs, so time grows quickly within one component.
```

### Built with

forge, atlassian-ui-kit, jira, confluence, teamwork-graph, rovo, mcp, typescript, vitest, forge-key-value-store, jql, cql, jira-rest-api, confluence-rest-api, react, node.js, nhtsa-api

### "Try it out" links

- https://github.com/Naveed-CoLab/FieldSignal

### Image gallery

Eleven images, uploaded by the team; order and captions set on 16 December 2026 (each caption under Devpost's 140-character limit):

1. FieldSignal finds the pattern, the history and the people, for automotive quality teams in Jira and Confluence.
2. Problem solving is the top major finding in IATF 16949 audits: 12.16% of major nonconformities, over twice the next clause.
3. The IATF's reason for tightening clause 10.2.3: corrective actions often miss prevention of recurrence.
4. The evidence usually exists, but it is scattered across complaints, Jira, Confluence and people.
5. 59 complaint records become 11 candidate signals, grouped by symptom rather than by wording. Synthetic demo data.
6. Reported again after closure: the earlier investigation closed on 20 August, and all nine complaints came after it.
7. Teamwork Graph shows who worked on the earlier investigation, their teams, and who owns the 8D and FMEA pages.
8. On a new work item, the panel shows the related signal, earlier work and the closure note, with the reader's own permissions.
9. The Rovo agent answers from the same evidence and declines to guess a root cause.
10. Tested on 1,128 public NHTSA complaints it had never seen: a symptom found in 43%, and 49 of 50 sampled matches right.
11. Built to be checked: 209 automated tests today (189 when this was recorded), seven read-only agent actions, no outside services.
12. Draft 8D report: one Confluence page with D0 and D2 filled from the records, earlier work for D4 and D7, the rest left To do.

### Demo video URL

https://youtu.be/jzeiOKgWF7g (public, 2:33, two-voice narration; added to Devpost on 16 December 2026, replacing the 2:09 cut at https://youtu.be/7zgDblDFKA0)

---

## Page 3: Additional info (judges and organisers only)

**Submitter Type:** Team. **Country of Residence:** Pakistan. **Canadian province:** N/A. **Organization Name:** N/A. **Start date:** December 11, 2026 (the first build day on record; change it if the team started earlier).

**Is your project new, or did it exist before October 27, 2026?**

New

**Installation link**

Paste the link saved in `INSTALL_LINK.txt` (kept out of the repository). It covers Jira and Confluence.

**Testing instructions**

```
All demo content is synthetic and labelled as such. Setup takes about three minutes.

1. Open the installation link, click "Get app", choose your site, leave Jira and Confluence both ticked and click "Install". If one of the two shows "Installation failed", click "Install" again; the dialog retries only the one that failed.
2. In Jira, open any project. In a team-managed project the FieldSignal tab is already there. In a company-managed project, add it from the "+" at the end of the project's tab bar.
3. Settings tab: the project is already filled in. Under "Approved Confluence spaces", choose one space from the list. Switch on "Post one comment when possible related history is found", and save.
4. Quality Signals tab: click "Set up demo workspace". One click loads two synthetic complaint files (about 60 records), creates 4 synthetic past investigations in this project (three of them closed, with their closure dates) and 3 synthetic knowledge pages in the space. Wait about two minutes so Confluence can index the pages. The Overview tab then shows the records by component, by symptom and per week, and the largest signals.
5. Back on Quality Signals: open the signal on "Electric steering assist" with "View evidence".
   - Five of its records carry the synthetic part number EPS-TS-0411; "Show weekly counts and pair scores" marks the pairs that share it.
   - "Find previous investigations" lists the synthetic earlier investigation first and the 8D page under Confluence knowledge.
   - A "Reported again after closure" note then appears at the top of the signal: the earlier investigation was closed on 20 August 2026, and all nine complaints are dated after that day. It compares dates only; it does not say the earlier fix failed.
   - "Ask Teamwork Graph" lists the people connected to that earlier work and their teams. On a fresh site that is you, because you created the demo history in step 4; on a real site it is the colleagues who reported, worked on and commented on the earlier investigations.
   - "Create Jira investigation" shows a preview; "Confirm and create" creates the work item.
   - "Draft 8D report" shows what the page will hold; "Create page in <space>" creates one Confluence page that starts the 8D (D0 and D2 filled in, the earlier work and its closure day for D4 and D7, the Teamwork Graph people as candidates for D1, the rest marked To do). Running it again opens the same page instead of making a second one.
6. On the board, create a work item with the summary: Power steering assist cuts out when turning at low speed
   Within a minute FieldSignal adds one comment. Open the work item, click the Apps button under the title and choose FieldSignal to see the panel: the related signal, the earlier work, and a note that this work item was created after the earlier investigation was closed. (A Jira admin can choose "Show for all work items" in the panel menu.)
7. Open Rovo chat, choose the agent "FieldSignal Quality Assistant", and try:
   - Show me new candidate signals
   - Check this issue for related history (on the work item from step 6)
   - Who has context on this signal?
   - Prepare an investigation plan for <signal id>
   - What is the root cause?
8. Optional: on the Data Import tab, upload your own CSV. The required columns are listed there.
9. To remove everything: Data Import tab, "Remove them" under both demo sections, then "Remove imported data".

Notes:
- Jira may ask you to "Allow access" the first time. FieldSignal acts with your own permissions.
- Step 7 needs Rovo on the site. Without Rovo the rest of the app works; only the agent is missing.
- "Who has context?" needs the Teamwork Graph permissions granted for FieldSignal (Atlassian Administration > Connected apps > FieldSignal). If they are off, the answer is empty rather than an error.
- External MCP clients are off by default; a site admin enables the tools under Connected apps. Custom agents in Rovo Studio can use the tools without that step.
```

**App ID**

d1499105-9a79-40c4-8825-cec02e4b6b0f

**Explain how your project meets the main technology requirement**

```
FieldSignal is a Forge app. It uses only Forge modules and UI Kit and runs entirely on Atlassian: no external service, no egress, and the Forge Key-Value Store for all data.

Jira: a project page for the signals and an overview, a work item panel, a trigger on work item creation, search with JQL, and creating work items and one comment through the Jira REST API.
Confluence: search in approved spaces with CQL, and creating the 8D draft page and the demo knowledge pages through the Confluence REST API.
Teamwork Graph: read-only queries through the Forge Teamwork Graph API for the people, teams and linked work around earlier investigations. They run as the person looking.
Rovo: an agent (rovo:agent) with seven actions for listing and explaining signals, finding earlier work, checking a work item, finding who has context and preparing a draft.
Atlassian MCP: the same seven actions exposed as tools through rovo:mcp, with app.rovo metadata so agents can find them.
```

**Which Category are you submitting your project into?**

Apps for Specialized Industries

**Please explain why you chose the above track**

```
FieldSignal is built for quality and engineering teams at automotive suppliers. Its vocabulary and its rules come from that work: complaint verbatims, part numbers, 8D reports, FMEAs and control plans, component names and aliases, and the line between a candidate signal and a confirmed defect. It answers a requirement specific to the industry: IATF 16949 clause 10.2.3, the most common major audit finding, expects suppliers to prevent recurrence, and FieldSignal flags complaints that came back after an investigation was closed. The symptom dictionary covers steering, brakes, powertrain and vehicle electronics, and it was tested on public NHTSA vehicle complaints. A general software or business team would have no use for it; an automotive quality engineer should recognise their week in it.
```

**Which Bonus Prize are you submitting your project into?**

Selected: **Best apps with Teamwork Graph integration**. Checked again on 16 December 2026 against public GitHub repositories that call themselves Codegeist 2026 entries (1,551 found by repository search; mentions, not confirmed submissions): Rovo 1,284, MCP 941, Teamwork Graph 522, Marketplace 256. Teamwork Graph is the least crowded bonus FieldSignal qualifies for and the one the video shows. Category mentions: Software Teams 516, Specialized Industries 209, Business Teams 158; Specialized Industries is both the right fit and less crowded than Software Teams. The form takes one. The project qualifies for three: Best Agents - Rovo/Assignable agents (`rovo:agent` with seven actions), Best apps with Teamwork Graph integration ("Who has context?" consumes the Teamwork Graph API), and Best app with Atlassian MCP (`rovo:mcp`, not yet called by an MCP client in testing).

**Experience building with Forge**

```
What worked well: UI Kit let us build four tabs, a work item panel, tables and charts without writing any CSS, and it looks like Jira because it is Jira's own components. Running every search with api.asUser() did most of our permission work for us, so we never had to build our own access checks. The Key-Value Store was enough for a few thousand records once we split the lists into chunks. Rovo actions and the MCP module share the same functions, so exposing the agent's tools over MCP took a few lines of manifest.

What we struggled with: small limits that only show up at deploy time, such as 23 characters for a function key and 255 for an action description. The work item panel does not appear on a work item until someone adds it from the Apps button, which surprised us and will surprise users. Teamwork Graph returns empty rows instead of an error when a permission is missing, so we spent a while debugging a query that was fine. The installation link refuses a site that already has the development copy, so we had to uninstall it to test what judges would get, and Confluence needed a second click on Install.

What we would improve: a manifest option to show a work item panel by default, a clear error from Teamwork Graph when a permission is missing, the deploy-time limits listed in one place, and a way to install development and production side by side from the installation link.
```

**Which AI tools have you leveraged while working on this project?**

```
Claude (Anthropic), through Claude Code, wrote most of the code, tests and documentation under our direction and review, and helped us draft this submission. We also used an AI assistant to iterate on the product specification before building. The product itself calls no external model: grouping and ranking are deterministic TypeScript, and the only AI in it is Atlassian's Rovo agent calling the app's read-only actions.
```

**Survey questions:** saved as "A lot" and "Likely"; change them to your own view. **The three eligibility checkboxes** and the terms box on the Submit page are left for the team's representative to tick.

---

## Before submitting

1. Production must be on the same build as these instructions (the one-click demo setup and the 34-symptom dictionary). Redeploy production after the last change.
2. Replace every `<...>` placeholder.
3. Remove any feature whose live check in `README.md` is not marked as passed.
4. Watch the video once against `docs/14_DEMO_VIDEO_SCRIPT.md`: no real manufacturer names, no third-party logos or music.
