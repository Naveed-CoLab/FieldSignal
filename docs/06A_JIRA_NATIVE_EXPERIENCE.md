# 6A. Jira-Native Experience (new in V2.3)

## Why this document exists
V2.2 started every journey with a CSV import and showed results on FieldSignal's own pages. The 2025 Specialized Industries winners did the opposite: they started from an event in Jira, put the result inside the work item, and let the agent act without being asked. V2.3 adopts that pattern without weakening the V2.2 rules on evidence, permissions and honesty.

## Principle
Value appears where the engineer already works. FieldSignal must be useful to someone who never opens a FieldSignal page.

## Two entry points, one evidence view
- **A. Import-led:** complaint CSV → candidate signal → related history → investigation (unchanged from V2.2).
- **B. Issue-led (new):** someone creates an investigation issue in Jira → FieldSignal checks for related history and related candidate signals → the result is waiting in the issue.

Both lead to the same evidence view: the FieldSignal issue panel.

## 1. FieldSignal issue panel
Module: `jira:issuePanel` (works in the new issue view only).
Shown on issues in admin-configured projects and issue types.

Contents, in this order:
1. Related candidate signal(s), with record count, date window and triage rule, linking to signal detail.
2. Related prior Jira investigations, ranked and explained per `05_ATLASSIAN_MATCHING_SPEC.md`.
3. Related Confluence knowledge (8D, FMEA, control plan, test report) from admin-selected spaces.
4. Record-volume trend for the linked signal (section 6).
5. Missing-information prompts (section 3).
6. Actions: link this issue to a signal, prepare investigation plan, create draft brief (section 4). Every write needs explicit confirmation.

Rules:
- The panel retrieves Jira and Confluence content **as the viewing user, at view time**. It never shows precomputed titles or excerpts the viewer could not open themselves.
- The panel computes on open. It must not depend on the background check in section 2 having finished.
- States: loading, no accessible match, partial results, permission denied, rate limited, not configured.
- Every result carries “Retrieval match — not confirmation of the same failure mode.”

## 2. Recurrence check when an issue is created
Trigger: Forge `trigger` module on `avi:jira:created:issue`, with `filter.ignoreSelf` set. Work is pushed to a queue (`@forge/events` `Queue` + `consumer` module) so the trigger returns quickly.

Flow:
1. Ignore the event unless the issue is in a configured project and issue type.
2. Skip issues that already carry a FieldSignal signal marker (they were created from a signal and already have context).
3. Build the query from the issue's summary, description, `components` field and approved labels, using the same symptom dictionary and query-variant rules as signal matching.
4. Search configured Jira projects and Confluence spaces, and match against existing candidate signals.
5. Record that the check ran (issue entity property or Forge storage) with timestamp, algorithm/dictionary version and whether any candidate was found. Do not store titles or excerpts in a place every issue viewer can read.
6. If admin has enabled comments and at least one candidate was found, post **one** comment.

### The comment is permission-safe by design
A trigger has no user session, so the check runs as the app and cannot know what each future reader may see. Therefore the comment never contains titles, issue keys, page names, excerpts or counts. Default text:

> **FieldSignal recurrence check:** possible related history was found for this issue. Open the FieldSignal panel on this issue (Apps button, then FieldSignal) to review what you have access to. This is a retrieval suggestion, not confirmation of the same failure mode.

- One comment per issue. Re-runs update the stored check, not the comment thread.
- If nothing is found, post nothing. Never comment “no prior investigation exists.”
- If the check fails, post nothing; the panel shows the error state and a retry.
- Admin setting, off until enabled in setup. The setup checklist recommends enabling it and explains what is posted.
- The comment is informational only: no field changes, transitions, assignments or mentions.

### Latency
Atlassian documents that trigger events “may take up to 3 minutes” to reach the app. The comment is therefore asynchronous. The panel is the immediate experience; the comment is the nudge for people who have not opened it. Record this in the demo plan.

## 3. Asking for missing information
FieldSignal asks; it never guesses.
- **Issue without a component:** the panel shows “No component is set on this issue. Add one to improve matching.” The recurrence check still runs on text, with component marked unavailable.
- **Imported records without a component:** Data Import shows “N records are ungrouped because component is missing” with a review list. A user may assign a component from the approved alias list; the assignment is audited and the record keeps its original value.
- **Rovo agent:** when a question cannot be answered because a field is missing, the agent says which field and asks the user for it. It does not infer the value from the narrative.

## 4. Draft investigation brief in Confluence (stretch)
When a user confirms an investigation (created or linked), they may tick “Also create a draft brief in Confluence.”
- Created in an admin-configured space, as the confirming user where the API allows it.
- Title: `DRAFT — Investigation brief — <signal ID> — <component>`.
- Persistent banner: “Draft generated by FieldSignal from retrieved evidence. Not a controlled QMS record. Not a root-cause statement.”
- Structure follows 8D headings so it is familiar: D1 Team, D2 Problem description, D3 Containment, D4 Root cause, D5 Corrective action, D6 Implementation, D7 Prevention, D8 Closure.
- **Only D2 is pre-filled**, with: observed records and date window, original wording samples, grouping explanation, triage rule that fired, record-volume trend, related history with links, and known unknowns. D1 and D3–D8 contain “To be completed by the investigation team.”
- The page links to the Jira issue and the signal; the Jira issue links to the page.
- Idempotent: one brief per signal-and-issue pair.
- Feature is off unless admin enables it, because it needs a Confluence write scope.

## 5. Demo workspace
Judges and first-time admins must see a working product within a minute of installing.

Setup offers **Load demo workspace** (one click, explicit). It creates, in the configured project and space:
- a synthetic complaint dataset imported through the real import path;
- synthetic prior Jira investigations;
- synthetic Confluence 8D and FMEA pages;
- the starter symptom dictionary and component aliases.

Rules:
- Everything follows `10_DEMO_DATA_POLICY.md`: `SYNTHETIC DEMO — NOT REAL CUSTOMER HISTORY` in every title, a persistent banner, and a `fieldsignal-demo` label.
- Idempotent: running it twice creates nothing new.
- **Remove demo data** deletes exactly what was created and nothing else.
- It is an explicit action, not an automatic install step. Reasons: Atlassian documents that the installed event “may be sent before the app is granted the permissions needed”, and creating issues and pages nobody asked for conflicts with the human-approval rule. The installed event may only be used to initialise configuration and show the setup prompt.

## 6. Record-volume trend
- Weekly record counts for a signal or component over the configured window.
- Shown in signal detail and in the issue panel.
- Labelled “Record volume — not a failure rate.” No rate is shown without a valid denominator (V2.2 rule, unchanged).
- The Rovo agent returns the same series as a compact table and a link; render a chart in the agent only if the current Rovo documentation supports it.

## 7. Suggested prompts for the agent
Set `conversationStarters` on the `rovo:agent` module. See `07_ROVO_AGENT.md` for the list.

## Entry cut for this document
- **Must-have:** issue panel (1), recurrence check with permission-safe comment (2), missing-information prompts (3), demo workspace (5), suggested prompts (7).
- **Stretch, in this order:** record-volume trend (6), draft brief in Confluence (4).

## Platform facts
Checked against Atlassian developer documentation on 11 December 2026; re-check before release.
- Confirmed: `avi:jira:created:issue`; trigger `filter.ignoreSelf`; up-to-3-minute trigger delay; `avi:forge:installed:app` and its permission-timing caveat; `jira:issuePanel` (new issue view only); `jira:projectPage`; `rovo:agent` `conversationStarters` and `actions`; `@forge/events` `Queue` and `consumer`; async consumers default to 55 seconds and can be extended with `timeoutSeconds`.
- Not confirmed (pages would not load): the exact path and scope for creating a Confluence page, adding a Jira comment and setting a Jira issue property. Verify before implementing sections 2 and 4.
- `api.asUser()` is documented as available only in modules that support the UI; treat it as unavailable inside a trigger.
