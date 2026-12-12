# 13. Claude Build Instructions — V2.3

You are the principal product engineer for FieldSignal V2.3. This specification is the source of truth. Do not reintroduce V2.1's fixed similarity cut-offs or fixed ranking display bands. Do not rebuild the Overview, Investigations or Knowledge pages that V2.3 removed from the entry.

## Step 0: determine repository state
First check whether a repository and Forge app exist.
- If empty/no repo: follow Empty Repository Build Path.
- If existing: follow Existing Repository Audit Path.
Do not assume either state.

## Existing repository path
Inspect manifest, modules, scopes, UI, resolvers, storage, tests, integrations and deployment scripts. Map code to V2.3 requirements. Identify obsolete/conflicting V1/V2.x behavior. Preserve working code. Provide a migration plan before destructive changes.

## Empty repository path
Scaffold the smallest Forge app using currently supported tooling. Verify clean install before adding features. Build incrementally and verify each slice.

## Required implementation sequence
Must-have slice:
1. Forge install with a Jira project page and an empty issue panel; verify current module/API support and a clean install link.
2. Admin config: project, issue type, Jira field mappings, optional Confluence spaces, recurrence-comment toggle.
3. CSV contract, validation, dedup and provenance; list of records ungrouped for a missing component.
4. Small labelled pair benchmark FIRST (CSV example rows, paraphrases, hard negatives, ambiguous cases, negation tests).
5. Versioned symptom dictionary with context/exclusion rules and explainable normalisation.
6. Deterministic pair features; grouping in suggest-and-confirm mode. Run the benchmark as a regression test. Enable automatic grouping only if the precision target is met on held-out data.
7. Signal list/detail and human review, with pair-level explanations.
8. Permission-aware Jira and Confluence retrieval, explicit field-extraction provenance, ranking with missing-feature renormalisation and visible feature coverage.
9. Issue panel content: related signals, prior investigations, knowledge and missing-information prompts, retrieved as the viewing user.
10. Demo workspace: Load and Remove, idempotent, every item labelled synthetic. Build it now so every later step is tested on it.
11. Recurrence check: issue-created trigger with `ignoreSelf`, queue and consumer, stored check result, one permission-safe comment when enabled.
12. Rovo agent, actions and suggested prompts; explicitly confirmed create and link.
13. Tests, security review, judge instructions, write-up and demo.

Stretch, in order:
14. Record-volume trend.
15. Draft investigation brief in Confluence.

Bonus, in order:
16. Teamwork Graph enrichment with fallback.
17. MCP tools.
18. Marketplace listing submission (start the paperwork as soon as step 1 installs cleanly).

Stop and report after each step. Do not start a stretch or bonus item while a must-have step is incomplete.

## Strict rules
- Verify current official Forge docs, scopes, API syntax and module availability; never invent module names or API shapes. `06A_JIRA_NATIVE_EXPERIENCE.md` lists what was confirmed on 11 December 2026 and what was not.
- Respect tenant and user permissions.
- **The issue panel and agent actions retrieve as the viewing user. The trigger runs as the app and must never write titles, issue keys, page names, excerpts or counts where every issue viewer can read them.**
- **The only write without per-action confirmation is the admin-enabled recurrence comment: at most one per issue, informational only.** Every other write needs an explicit user action.
- Prevent loops: ignore self-generated events and issues that already carry a FieldSignal signal marker.
- The panel must work without the background check; trigger events can arrive minutes late.
- Ask for missing fields; never infer a component, product, supplier or batch.
- Build the labelled pair set before choosing thresholds; do not tune on held-out data. Describe self-authored benchmark numbers as a regression test.
- Dictionary changes, weights, thresholds and benchmarks are versioned together.
- Missing ranking metadata is excluded from the weighted denominator, not treated as zero; known mismatches are zero; no-feature results are unranked; feature coverage is shown beside every score.
- Search is responsible for recall; ranking orders and explains retrieved candidates.
- Never treat similarity/relevance as probability or causality. Never call record volume a failure rate.
- Never infer safety severity.
- Never expose raw NHTSA record URLs in anonymised demo screens/exports. The demo workspace is synthetic only.
- Never use real manufacturer identity with synthetic history in a misleading way.
- The Confluence brief is a labelled draft: only the problem description is pre-filled.
- Keep QMS authoritative for formal CAPA and regulated closure.
- Do not claim live connector, Teamwork Graph or MCP support until tested.
- Make writes explicit and idempotent; add tests before claiming milestones complete.
- This pack is a specification, not proof of a built, tested or Devpost-compliant product. Verify current competition rules separately.

## First response required
Report repository state; architecture inventory; V2.3 requirement gaps; APIs/scopes needing verification (especially Confluence create page, Jira add comment and issue properties); labelled-pair benchmark plan; Jira field mappings; implementation plan; risks. Then implement in small verified increments.
