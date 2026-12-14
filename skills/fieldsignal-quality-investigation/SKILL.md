---
name: fieldsignal-quality-investigation
description: Use the FieldSignal MCP tools to look into a possible recurring quality problem in an automotive or manufacturing team's Jira site. Covers listing candidate signals built from complaint records, explaining why records were grouped, finding earlier investigations and knowledge pages, checking a new work item for recurrence, finding the people connected to earlier work, and preparing an investigation draft. Use it when someone asks "have we seen this before?", "is this a known issue?", "who worked on this last time?" or "what should the investigation cover?".
---

# FieldSignal quality investigation

FieldSignal is a Forge app for Jira and Confluence. It groups complaint records that describe the same symptom in different words, and connects each group to earlier investigations and to the people who worked on them. Its seven tools are read-only. This skill tells an agent how to use them well.

## Before you start

The tools are available when FieldSignal is installed on the site and a site admin has allowed its tools for MCP clients (Atlassian Administration > Connected apps > FieldSignal). Every call runs with the asking person's own Jira and Confluence permissions, so two people can get different answers. That is intended.

## Tools

| Tool | Use it to | Needs |
|---|---|---|
| `list-quality-signals` | See the candidate signals: component, shared symptom, record count, dates, review priority, review state | Optional `status`, `component`, `limit` |
| `explain-quality-signal` | Read the records in one signal, why they were grouped, the rule behind its priority, and what is unknown | `signalId` |
| `find-related-investigations` | Find earlier Jira work items and Confluence pages for one signal, ranked, each with reasons | `signalId` |
| `check-issue-recurrence` | For one Jira work item, find related signals and earlier work | `issueKey` |
| `list-incomplete-records` | List records left out of grouping because the component is missing | Optional `limit` |
| `who-has-context` | From Teamwork Graph: who reported, was assigned to, commented on or contributed to the earlier work, and their teams | `signalId` or `issueKey` |
| `prepare-investigation` | Get a draft investigation: summary, evidence, earlier work, unknowns, checklist | `signalId` |

Signal ids look like `FS-0W4J7GR`. Get them from `list-quality-signals`; never make one up.

## How to work

1. **Start from what the person has.** A work item key: call `check-issue-recurrence`. A symptom or part name: call `list-quality-signals` with `component`, then `explain-quality-signal` on the closest signal.
2. **Show the evidence before the conclusion.** Quote record ids, work item keys and page titles from the tool results.
3. **Then look back.** `find-related-investigations` for earlier work, `who-has-context` for the people around it.
4. **Offer a draft only when asked.** `prepare-investigation` returns text. It creates nothing. A person creates the work item in FieldSignal after reading the draft.

## Rules that keep the answer honest

- A candidate signal is a suggestion for review. Do not call it a defect, a confirmed problem or a trend.
- Similar wording is not proof of the same failure. Do not state or hint at a root cause, a supplier fault, a safety or recall conclusion, or a forecast.
- Record counts are record volume. There is no denominator, so there is no failure rate.
- A ranking score orders results. It is not a probability.
- Review priority (P1, P2, P3) says how soon to look. It is not severity.
- If a tool returns nothing, say "No accessible match found". Do not say it never happened: the person may lack access, or the history may live elsewhere.
- Never guess a missing component, product or supplier from complaint text. Say which field is missing and ask.
- People returned by `who-has-context` have a recorded connection to earlier work. Do not call them responsible, the owner, or the expert.
- When a result is marked as synthetic demo content, say so.

## A good answer

Lead with the most relevant finding. Follow with the evidence (ids, keys, titles). End with what is not known. Keep observed facts, retrieval matches and anything a person has confirmed in separate sentences, so the reader can tell them apart.

## Example

Request: "AUTO-12 says the steering assist cuts out when parking. Known issue?"

1. `check-issue-recurrence` with `issueKey: AUTO-12`. It returns a related signal and one earlier work item.
2. `explain-quality-signal` on that signal for the records and the grouping reason.
3. `who-has-context` with `issueKey: AUTO-12` for the people around the earlier work.

Answer shape: "Nine complaint records on the same component describe a similar symptom (signal FS-…, records …). One earlier investigation looks related: AUTO-1, because …. A. Person reported it and is in team …. This is a retrieval match, not confirmation that it is the same failure. Not known: whether the affected parts share a batch."
