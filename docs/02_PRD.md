# 2. Product Requirements Document

## Product outcome
For a quality engineer, FieldSignal should answer:
1. What records formed this candidate signal?
2. Why were they grouped?
3. Have we investigated something similar before?
4. Which accessible Jira investigations and Confluence documents may be relevant?
5. What investigation draft can I review and create or link in Jira?
6. **When someone opens a new investigation in Jira, is the related history already waiting in the issue, without anyone asking?** (new in V2.3)

## Must-have (Codegeist entry)
M1 Forge app installs and opens in Jira.
M2 Admin configures one Jira project, investigation issue type, Jira field mappings and optional approved Confluence spaces.
M3 Fixed-schema CSV import with row-level validation and provenance.
M4 Deterministic, explainable candidate grouping with curated symptom normalisation. **Entry default is suggest-and-confirm:** FieldSignal proposes groups and a human confirms. Automatic grouping is switched on only if the labelled benchmark meets the declared precision target (see `04_SIGNAL_ENGINE.md`).
M5 Signal list and signal detail with original records and explanation.
M6 Broad, permission-aware Jira/Confluence retrieval and missing-feature-aware ranking with relevance explanations and explicit Jira field provenance.
M7 **FieldSignal issue panel** on investigation issues showing related signals, prior investigations and knowledge, retrieved as the viewing user.
M8 **Recurrence check on issue creation** with one permission-safe comment, enabled by admin.
M9 Rovo agent supports list, explain, retrieve context, check an issue for recurrence and prepare investigation, with suggested prompts.
M10 User explicitly confirms before a Jira issue is created or an existing issue is linked to a signal.
M11 The created or linked Jira issue links back to the signal and source references.
M12 **Missing-information prompts**: FieldSignal asks for a missing component instead of guessing.
M13 **One-click demo workspace** that is honestly labelled, idempotent and removable.
M14 Permission-aware retrieval, useful error states and installation instructions.

M7, M8, M12 and M13 are specified in `06A_JIRA_NATIVE_EXPERIENCE.md`.

## What V2.3 removes from the entry
To pay for M7, M8, M12 and M13, the entry has only three FieldSignal pages: **Quality Signals**, **Data Import** and **Settings**. The separate Overview, Investigations and Knowledge pages are out of the entry: Jira already lists investigations, and knowledge is shown inside signal detail and the issue panel.

## Stretch (after the must-haves work end to end, in this order)
S1 Record-volume trend in signal detail and issue panel.
S2 Draft investigation brief written to Confluence on confirmation.

## Bonus only
B1 Teamwork Graph enrichment (with direct Jira/Confluence fallback). First bonus to attempt, because the 2026 challenge text is built around Teamwork Graph.
B2 Forge MCP tools (only if currently available and tested).
B3 Marketplace listing submission (needs only a submitted listing and the review ticket link; start early because review takes time).
B4 External live connectors.
B5 Advanced trend analytics.
B6 Corrective-action effectiveness analytics.

A submission is complete without any stretch or bonus item.

## Signal states
candidate → reviewed → investigating → resolved
Alternative terminal state: dismissed.
“Confirmed” means a human reviewer confirmed that the records warrant a shared investigation; it does not mean root cause is confirmed.

## Severity / priority
Do not invent a severity score from complaint text. V2.3 uses a **triage priority** with explicit rules:
- P1 Review soon: >=10 valid records in 30 days AND >=2 distinct source dates AND component identifier present.
- P2 Review: >=5 valid records in 90 days AND >=2 distinct source dates.
- P3 Watch: 2–4 valid records in 90 days.
- Insufficient evidence: fewer than 2 records, missing usable dates, or no valid grouping evidence.
These are demo defaults, not industry safety thresholds. Admin may configure count/window values; changes are versioned and displayed. Grouping similarity cut-offs are not fixed in this PRD: they are selected from the labelled benchmark under the calibration policy in `04_SIGNAL_ENGINE.md`. Source-provided safety/criticality flags are displayed separately and never inferred.
Do not call this “severity” or “risk” unless a customer defines and validates that scale.

## Automated actions
FieldSignal takes exactly one action without per-action human confirmation: the informational recurrence comment in M8. It is admin-enabled, posts at most once per issue, and reveals no titles, keys, excerpts or counts. Every other write (create issue, link issue, create Confluence brief, assign component, load or remove demo data) needs an explicit user action. See `09_QMS_SECURITY_GOVERNANCE.md`.

## User roles
Quality engineer (daily user); quality manager (prioritisation); engineering lead (investigation); Jira admin (configuration).

## Success measures
Time to find relevant prior investigation; time to retrieve relevant knowledge; user-rated relevance; candidate acceptance/split/dismiss rate; time to prepare investigation; share of new investigation issues where the panel was opened; share of recurrence suggestions marked useful. No ROI claim without measured baseline.
