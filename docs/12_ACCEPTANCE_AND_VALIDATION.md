# 12. Acceptance Tests and Validation

## CSV and provenance
- Required headers and row validation work; invalid rows have explicit reasons.
- Duplicate `(tenant, source, source_record_id)` imports are idempotent.
- Original narrative is preserved separately from normalised fields.
- Missing component is accepted but not auto-clustered.
- Unknown columns are reported and ignored.
- Public demo screens/exports do not expose raw NHTSA record URLs or source-link mappings.
- Dataset-level attribution and synthetic/public labels are visible and accurate.

## Symptom dictionary and signal engine
- The two fictional CSV contract example rows are labelled as a positive pair and must be grouped or surfaced as a high-priority possible match under the benchmark policy.
- A paraphrase of the same failure using engineering/customer vocabulary is included as a positive pair.
- Same-component hard negatives (e.g. steering effort vs intermittent assist interruption) must not be silently merged.
- Negation/context tests prevent “no loss of assist” from matching a positive loss-of-assist complaint as equivalent.
- Dictionary mappings are versioned, explainable and require approved context; broad phrase mappings are rejected in tests.
- Calibration uses a training set and untouched held-out set; threshold selection never uses held-out labels.
- Report precision, recall, F1, false positives and false negatives. If minimum precision target cannot be met or sample is inadequate, auto-merge is disabled and suggestions go to human review.
- Cluster chaining/cohesion safeguards and human split/merge persistence are tested.
- Triage priority rule is shown exactly; no safety severity is inferred.

## Historical matching
- Query generation includes canonical symptom terms, curated phrase variants, component aliases and discriminative complaint terms.
- Search respects configured projects/spaces and user permissions.
- Jira component extraction precedence is tested: structured `components` field, configured custom field, approved labels, then weak summary/description mention.
- Product extraction uses configured fields/approved labels/explicit approved identifiers only; no guessed product identity.
- Every extracted metadata value exposes provenance and confidence tier.
- Missing ranking features are excluded from both numerator and denominator; known mismatches remain zero; no-feature results are unranked.
- Consumer-language complaint to engineering-language 8D/FMEA positive examples are in the labelled history benchmark.
- Until ranking bands are calibrated, UI uses neutral “Retrieved result” wording.
- Search errors, partial results and “no accessible match found” state are accurate.
- Evaluate recall@k, precision@k, MRR and reviewer relevance; disclose sample size.

## Jira-native experience (V2.3)
Issue panel
- Panel appears on issues of the configured type in the configured project, and not elsewhere.
- Panel content is retrieved as the viewing user: a user without access to a page or issue never sees its title or excerpt.
- Panel works when the background recurrence check has not run or has failed.
- Loading, no accessible match, partial results, permission denied, rate limited and not configured states are present.

Recurrence check
- Creating an issue in a configured project and type enqueues exactly one check; other projects and types are ignored.
- Issues created by FieldSignal, and FieldSignal's own comment events, do not trigger a check (no loops).
- At most one comment per issue, even if the event is delivered twice.
- The comment contains no titles, issue keys, page names, excerpts or counts.
- No comment is posted when nothing is found, when the check fails, or when the admin setting is off.
- The check never states or implies that no prior investigation exists.
- A test covers late delivery: the panel is correct before the trigger event arrives.

Missing information
- An issue with no component shows the prompt and still returns text-based matches with component marked unavailable.
- Records without a component are listed as ungrouped; assigning a component is audited, reversible and preserves the original value.
- The agent names the missing field and asks for it; it does not infer it.

Demo workspace
- One click creates the synthetic dataset, issues and pages; every item carries the synthetic title prefix, banner and label.
- Running it twice creates nothing new; removal deletes only what it created.
- The seeded history contains a clear match, a same-component hard negative and an engineering-language 8D page.

Draft brief (stretch)
- Created only after explicit confirmation and only when admin has enabled it.
- Carries the draft banner; only D2 is pre-filled; D1 and D3–D8 are left for the team.
- One brief per signal-and-issue pair; issue and page link to each other.

Record-volume trend (stretch)
- Weekly counts match the member records; the label says record volume, not failure rate.

## Rovo
- Suggested prompts are present and each one produces a grounded answer on the demo workspace.
- `check_issue_recurrence` returns only what the asking user can access.
- Linking an existing issue to a signal requires explicit confirmation and is idempotent.
- Read actions cite accessible evidence and distinguish source facts from hypotheses.
- Draft action does not write.
- Create action requires explicit user confirmation and duplicate prevention.
- Agent does not infer root cause, supplier blame or safety significance.

## Credibility and validation
- Synthetic history persistently labelled.
- Public dataset attribution is at dataset level; raw record links are not exposed in anonymised demo.
- No personal identifiers in demo assets.
- Interview and task-study results are reported only if actually conducted; otherwise clearly described as planned validation, not findings.
