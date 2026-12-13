# Demo video script

Target length 4:20. Hard limit 5:00. Judges may stop watching at 3:00, so everything that scores is shown before 3:00 and the last 80 seconds only add depth.

Record on the Codegeist development site at 1440 x 900, browser zoom 110%. Use the synthetic demo workspace only. Keep the "Synthetic demo data" banner visible in at least one shot. No music with a licence you do not hold, and no third-party logos.

## Before recording
1. FieldSignal tab > Data Import > **Remove imported data**, then **Load synthetic demo dataset**.
2. Data Import > **Create synthetic past investigations** and **Create synthetic knowledge pages**. Wait two minutes so Confluence indexes the pages.
3. Settings: project `AUTO`, approved space set, **recurrence comment on**. Save.
4. On any work item, add the FieldSignal panel from the Apps button, then use the panel menu > **Show for all work items**.
5. Have a second browser tab ready on the board, to create the new issue in scene 6.

## Script

| Time | On screen | Say |
|---|---|---|
| 0:00 | Title card: "FieldSignal - quality investigation intelligence for Jira" | "A quality engineer at a car-parts supplier gets complaints one at a time. Nine of them, over ten weeks, describe the same steering fault in different words. Nobody sees the pattern, and nobody remembers that the team investigated it two years ago." |
| 0:18 | FieldSignal tab, Quality Signals list | "FieldSignal reads the complaint records and suggests candidate signals. This one groups nine records on electric steering assist that share one symptom, in different wording." |
| 0:35 | Open the signal: records table, "Why these records were grouped", pair scores | "Every suggestion is explainable. These are the original words, the phrase the dictionary matched, and the score for each pair. It is deterministic: the same file always gives the same groups. It is a suggestion for review, not a confirmed defect." |
| 0:55 | Click **Find previous investigations** | "Have we seen this before? FieldSignal searches Jira and the approved Confluence spaces with my own permissions. It finds the earlier investigation and its 8D report, and says why each one may be relevant. Results with no matching evidence are hidden and counted." |
| 1:20 | Click **Ask Teamwork Graph** under "Who has context?" | "Finding the document is half the answer. Teamwork Graph gives the other half: who reported and worked on that earlier investigation, who contributed to the 8D page, and which teams they are in. These are recorded connections, shown only for work I can already open." |
| 1:45 | Click **Create Jira investigation**, pause on the preview, **Confirm and create** | "One click prepares a Jira investigation. I see exactly what will be written before I confirm. It carries the evidence, the unknowns and a checklist, and it is created as me." |
| 2:05 | Second tab: create a new bug on the board, "Power steering assist cuts out when turning at low speed" | "Now the other direction. A support engineer who has never heard of this signal raises a new bug." |
| 2:15 | Open the new issue: the comment, then the FieldSignal panel | "Seconds later FieldSignal has left one comment: possible related history was found. The comment names nothing, because it cannot know who will read it. The panel then searches again as me, and shows the signal, the earlier investigation and the people with context." |
| 2:40 | Rovo chat, FieldSignal Quality Assistant: "Who has context on this issue?" then "Prepare an investigation plan" | "The same knowledge is available in Rovo. The agent answers from FieldSignal's actions, separates observed facts from retrieval matches, and when I ask it to create the issue it returns a draft and tells me a person creates it." |
| 3:00 | Rovo: "What is the root cause?" | "It will not guess a root cause, a supplier fault or a failure rate. Record volume is not a failure rate, and similar wording is not proof of the same failure." |
| 3:20 | Atlassian Administration > Connected apps > FieldSignal > MCP tools (or a custom agent in Rovo Studio using the tools) | "The seven read-only actions are also an MCP server, so a custom agent in Rovo Studio or an external MCP client can ask for signals, history and context." |
| 3:40 | Data Import: upload a CSV with a bad row; the rejected-row table | "Real data is messy. Imports are validated row by row, duplicates are skipped, and a record with no component is never guessed into a group." |
| 4:00 | Settings and the synthetic banner | "Everything runs on Atlassian. No data leaves the site, no external model is called, and every search uses the viewer's own permissions. Formal CAPA stays in the QMS." |
| 4:12 | Closing card with the install link | "FieldSignal: from scattered complaints to one investigation, with the history and the people already attached." |

## Lines that must not be said
- "FieldSignal found the root cause" or "detects defects". It suggests candidate signals.
- "Failure rate", unless next to "is not shown".
- "AI predicts". Grouping is deterministic; the Rovo agent explains and retrieves.
- Any real manufacturer, supplier or vehicle name.
