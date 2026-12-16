# FieldSignal

**Your customers have already told you about your next quality problem.**

FieldSignal finds that problem in scattered complaint records, shows whether your team has investigated it before (and whether it came back after that investigation was closed), and tells you who worked on it. It is a Forge app for automotive quality teams, inside Jira and Confluence.

Codegeist 2026 · Apps for Specialized Industries · Bonus: Teamwork Graph

**Demo video (2½ min):** https://youtu.be/jzeiOKgWF7g

![Suggested signals from 59 synthetic complaint records](docs/images/signals.jpg)

## Why we built it

- Problem solving is the most common major finding in IATF 16949 automotive quality audits: clause 10.2.3 accounts for 12.16% of all major nonconformities, more than twice the next clause ([IATF, 12 months to October 2026](https://www.iatfglobaloversight.org/wp/wp-content/uploads/2026/11/2026-10_TopTenMajorNC-12MonthMD-EN.pdf)).
- The IATF's own reason for tightening that clause: corrective actions are often observed to miss "prevention of recurrence" ([IATF 16949 Sanctioned Interpretations](https://www.iatfglobaloversight.org/wp/wp-content/uploads/2025/11/IATF-16949-SIs-Nov-2025.pdf)).
- The evidence usually exists, but it is scattered: complaints in a spreadsheet, earlier investigations in Jira, 8D reports and FMEAs in Confluence, and the people who solved it last time in nobody's list.

FieldSignal works one step before the 8D: it turns raw dealer and field complaints into a candidate signal, then connects that signal to what the organisation already knows.

## What it does

| | |
|---|---|
| **1. Spot the pattern.** Import a complaint CSV. FieldSignal groups records on the same component that describe the same symptom in different words, and shows the original text, the phrase that matched, every pair score and the triage rule. An optional part number column adds a small, explained boost when two complaints name the same part. An Overview tab shows records by component and symptom, and per week. | ![Evidence for one signal](docs/images/evidence.jpg) |
| **2. Find the history, and whether it came back.** One click searches the chosen Jira project and approved Confluence spaces as the person looking. If an earlier investigation on the same symptom was closed and complaints are dated after that day, FieldSignal says so. It compares dates only and never says the earlier fix failed. | ![Reported again after closure](docs/images/reported-again.jpg) |
| **3. Find the people.** The Teamwork Graph API returns who reported, worked on or commented on the earlier work items, who owns the related pages, and which teams they are in. | ![Who has context, from Teamwork Graph](docs/images/teamwork-graph.jpg) |
| **4. Start the investigation and the 8D.** A preview shows exactly what will be written; a second click creates the Jira work item as that person, with the evidence, the unknowns and a checklist. **Draft 8D report** writes one Confluence page that starts the 8D: D0 and D2 filled from the records, the earlier work and its closure days for D4 and D7, and the people Teamwork Graph connects to that work as candidates for D1. Containment, root cause and actions stay marked *To do*; nobody is mentioned or notified. | ![8D draft created in Confluence](docs/images/eightd.jpg) |
| **5. Catch the recurrence.** A trigger checks every new work item in the project. One optional comment says related history may exist and names nothing; the panel shows the details with the reader's own permissions. | ![Work item panel](docs/images/work-item-panel.jpg) |
| **6. Ask the agent.** The Rovo agent *FieldSignal Quality Assistant* has seven read-only actions, also exposed as MCP tools. It keeps observed facts apart from retrieval matches and will not guess a root cause. | ![Rovo agent declining to guess a root cause](docs/images/rovo-agent.jpg) |

The **Overview** tab shows where the complaint records sit and how they move: records by component and by symptom, records per week, and the largest signals.

![Overview tab](docs/images/overview.jpg)

All screenshots use synthetic demo data, labelled as such in the app.

## Try it

The installation link is on the Devpost submission page; the demo video is at https://youtu.be/jzeiOKgWF7g.

1. Install for Jira and Confluence from the link.
2. Open a project, then the **FieldSignal** tab. In **Settings**, choose one Confluence space and save.
3. On **Quality Signals**, click **Set up demo workspace**. It loads two synthetic complaint files and creates synthetic past investigations and knowledge pages, all labelled and removable.
4. Open the **Electric steering assist** signal, click **Find previous investigations**, then **Ask Teamwork Graph**, then **Draft 8D report** and **Create page**.
5. Create a work item titled *Power steering assist cuts out when turning at low speed*, then open the FieldSignal panel from its **Apps** button.

The full testing steps, with notes on Rovo and Teamwork Graph permissions, are in [docs/15_DEVPOST_SUBMISSION.md](docs/15_DEVPOST_SUBMISSION.md).

## How it is built

| Forge module or API | Used for |
|---|---|
| `jira:projectPage` | Signals, overview, evidence, data import and settings (UI Kit) |
| `jira:issuePanel` | Related signals, earlier work and the closure note on a work item |
| `trigger` on `avi:jira:created:issue` | The recurrence check on new work items |
| `rovo:agent` and seven `action` modules | The read-only quality assistant |
| `rovo:mcp` | The same seven actions as MCP tools ([SKILL.md](skills/fieldsignal-quality-investigation/SKILL.md)) |
| Teamwork Graph API | People, teams and page owners around earlier work |
| Jira and Confluence REST, JQL and CQL | Search, create investigations and 8D draft pages, demo data |
| Forge Key-Value Store | All app data |

- **Runs on Atlassian.** No egress, no external service and no external model. Grouping and ranking are deterministic TypeScript.
- **Permissions first.** Every call made for a person runs as that person (`api.asUser()`), so nobody sees anything they could not already open. The background trigger stores only whether something was found, never what.
- **Tested.** 209 automated tests: the engine, the dictionary, the closure check, part numbers, the overview, the 8D draft, the services, the agent actions and the graph queries. They cover 97% of the lines in the engine and app logic (`npm run coverage`); the thin Forge wrappers and the UI are checked on live sites instead.
- **Fast enough to stay inside Forge's limits.** Grouping the 1,128 held-out public complaints takes 1.4 seconds and 4,641 complaints 9.6 seconds on a 2019 laptop processor, measured with [tools/engine-timing.ts](tools/engine-timing.ts). A speed-up on 16 December made large imports up to three times faster without changing a single result.

## Does it work on text we did not write?

The demo data is synthetic, so a clean demo proves little. We measured the engine on public NHTSA consumer complaints, tuning on six vehicles and running once on four held out:

- 1,128 held-out complaints; a symptom found in 43%;
- 90% of matches in an NHTSA category where that symptom is expected;
- 49 of 50 sampled matches right when read in context (one reviewer).

More than half of real complaints still get no symptom. We also tested whether complaint groups appeared before 72 public recalls, and mostly they did not, so FieldSignal is not presented as a recall predictor. Method and numbers: [PUBLIC_COMPLAINTS_EVAL.md](datasets/benchmark/PUBLIC_COMPLAINTS_EVAL.md) and [RECALL_RETROSPECTIVE.md](datasets/benchmark/RECALL_RETROSPECTIVE.md). No complaint text is in this repository.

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

## Repository

| Path | Contents |
|---|---|
| `src/domain` | The engine: pure TypeScript, no Forge imports |
| `src/app` | Services: history search, investigations, recurrence check, agent actions, Teamwork Graph |
| `src/atlassian`, `src/storage` | Jira, Confluence and Teamwork Graph calls; Key-Value Store |
| `src/frontend` | UI Kit screens |
| `tests` | Vitest suites |
| `tools` | Evaluation scripts for public data |
| `datasets` | Synthetic demo data and evaluation write-ups |
| `docs` | Specification, [decisions and sources](docs/SOURCES_AND_DECISIONS.md), [build status](docs/STATUS.md) |

## Run the tests

```
npm install
npm test
npm run typecheck
```

Deploying needs the Forge CLI (`npm install -g @forge/cli`) and Node.js 22 or 24.

## Honesty rules that apply to the code

A candidate signal is not a confirmed defect or root cause. Similar wording is not the same cause. Record volume is not a failure rate. A ranking score is not a probability. Missing values are unknown, never guessed. All demo data is synthetic.

## Licence

MIT. See [LICENSE](LICENSE).
