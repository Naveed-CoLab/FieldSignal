# FieldSignal V2.3 — Jira-Native Specification Pack
**Date:** 11 December 2026 | **Version:** 2.3

V2.3 supersedes V2.2. It keeps the V2.2 matching design and adds the patterns that the 2025 Specialized Industries winners had in common: start from a Jira event, show value inside the work item, let the agent ask for what is missing, and make the product work the moment it is installed.

## What changed from V2.2
1. **Issue-led entry point.** Creating an investigation in Jira triggers a recurrence check. (`06A`, `05`, `08`)
2. **FieldSignal issue panel** is the primary surface. (`06A`, `06`)
3. **One permission-safe comment** tells readers that related history may exist. (`06A`, `09`)
4. **Missing-information prompts.** FieldSignal asks for a missing component instead of guessing. (`06A`, `04`, `07`)
5. **One-click demo workspace**, synthetic, idempotent and removable. (`06A`, `10`)
6. **Draft investigation brief in Confluence** — stretch. (`06A`, `09`)
7. **Record-volume trend and suggested agent prompts.** (`06A`, `04`, `07`)
8. **Story-led demo and a write-up checklist**, with the rules and criteria as read on the Devpost page. (`11`)
9. **Scope paid for:** the entry has three pages instead of six; grouping defaults to suggest-and-confirm. (`02`, `06`)
10. **Carried-over fixes:** feature coverage shown beside ranking scores; the submission cut no longer conflicts with the demo data policy; benchmark numbers are described as a regression test. (`05`, `11`, `04`)

## Read in order
00 README; 01 product strategy; 02 PRD; 03 CSV data contract; 04 signal engine; 05 Atlassian matching; 06 UX; **06A Jira-native experience**; 07 Rovo; 08 architecture; 09 governance/QMS; 10 demo data; 11 submission cut; 12 validation; 13 Claude build instructions; sources and decisions.

## Non-negotiable truthfulness
A candidate signal is not a confirmed defect, root cause, supplier fault, safety issue, recall trigger, or prediction. Similarity is not causality. NHTSA complaints are consumer-submitted reports, not verified warranty claims. Synthetic investigation history must never be presented as real manufacturer history. A relevance score is not a probability. Record volume is not a failure rate. A recurrence suggestion is not proof of recurrence, and the absence of one is not proof that nothing happened before.

## Matching design principle
Do not hard-code universal similarity thresholds before evaluating labelled examples. Build and version the labelled pair set first, calibrate on training data, test on a held-out set, and publish the resulting operating point and error examples. If there is insufficient labelled data, show candidate suggestions for human review rather than claiming reliable automatic grouping. For the entry, suggest-and-confirm is the default.

## Automation principle
FieldSignal acts on its own in exactly one way: an admin-enabled, informational comment on a newly created investigation, which reveals no titles, keys, excerpts or counts. Everything else is an explicit user action.

## Status and source-of-truth
This is a product and implementation specification. It does not mean the app has been built, tested, deployed, or approved for a Codegeist submission. Platform and competition facts were checked on 11 December 2026; `SOURCES_AND_DECISIONS.md` lists what was confirmed and what was not. Verify again at implementation and submission time:
- https://codegeist2026.devpost.com/ and https://codegeist2026.devpost.com/rules
- https://developer.atlassian.com/platform/forge/
