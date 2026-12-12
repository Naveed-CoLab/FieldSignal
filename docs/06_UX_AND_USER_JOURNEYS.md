# 6. UX and User Journeys

## Surfaces
1. **FieldSignal issue panel** on investigation issues (primary surface; see `06A_JIRA_NATIVE_EXPERIENCE.md`).
2. **FieldSignal project page** with three tabs: Quality Signals; Data Import; Settings (admin only).
3. **Rovo agent** with suggested prompts.

The Overview, Investigations and Knowledge pages from V2.2 are not part of the entry. Jira lists investigations; knowledge appears in signal detail and the issue panel.

## First-use setup
Admin selects one Jira project, maps the investigation issue type and Jira component/product fields, chooses permitted Confluence spaces (optional), reviews aliases, decides whether to enable the recurrence comment and the Confluence draft brief, and reviews privacy/retention settings. The setup checklist offers **Load demo workspace**.

## Journey A — Issue-led (new, the default story)
1. An engineer creates an investigation issue in Jira as they normally would.
2. They open the issue. The FieldSignal panel already shows related candidate signals, prior investigations and Confluence knowledge they have access to, each with a reason and caveat.
3. Shortly afterwards a single FieldSignal comment appears on the issue, pointing other readers to the panel.
4. If the issue has no component, the panel asks for one.
5. The engineer opens a related signal, inspects the records and grouping evidence.
6. They ask Rovo to prepare an investigation plan, review it, and confirm linking the issue to the signal.
7. Work continues in Jira in the customer's own process.

## Journey B — Import-led
1. Import complaint CSV.
2. Review validation, duplicates and the list of records that are ungrouped because a component is missing.
3. View suggested groups; confirm, split, merge or dismiss.
4. Open a candidate signal; inspect source records and grouping evidence.
5. Select “Find previous investigations.”
6. Review ranked Jira/Confluence matches with reasons and caveats.
7. Ask Rovo to prepare an investigation draft.
8. Review and explicitly confirm Jira issue creation.
9. Open the Jira issue; the FieldSignal panel there shows the same evidence.

## UX wording
Use “candidate signal”, “suggested group”, “possible match”, “triage priority”, “investigation draft”, “record volume”.
Avoid “confirmed defect”, “root cause detected”, “predicted failure”, “supplier at fault”, “failure rate” (unless a valid denominator exists).
Always show source, import time, algorithm and dictionary version, and permissions/partial-results warnings.

## Empty/error states
Include no data, not configured, no accessible match, insufficient permissions, API rate limit, partial search, invalid CSV, duplicate rows, missing component, recurrence check pending, recurrence check failed, failed issue creation and retry states.
