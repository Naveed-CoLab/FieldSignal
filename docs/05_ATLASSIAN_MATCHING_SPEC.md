# 5. Prior Jira and Confluence Matching Specification

## Purpose
Answer “Have we investigated something like this before?” using broad permission-aware retrieval followed by explainable ranking. Search is responsible for recall; ranking orders candidates. A result is a retrieval candidate, not confirmation of the same failure mode.

## Two query sources (V2.3)
Matching runs from either of two starting points and uses the same dictionary, query variants and ranking:
- **A candidate signal** (import-led): the query is built from member complaints, as below.
- **A Jira issue** (issue-led): the query is built from the issue's summary, description, `components` field and approved labels. The issue is also matched against existing candidate signals, so the panel can say “this issue may relate to candidate signal FS-012.” The issue itself and any issue already linked to the same signal are excluded from its own results.

## Who the search runs as (V2.3)
- **Issue panel and agent actions:** as the viewing user, at view time. Only results that user can open are shown.
- **Recurrence check in the issue-created trigger:** as the app, limited to admin-configured projects and spaces. Its result is stored only as “candidates found: yes/no” with versions and timestamp. Titles, keys and excerpts from an app-level search are never written where every issue viewer can read them. See `06A_JIRA_NATIVE_EXPERIENCE.md`.

## Query construction
For each signal, build several bounded query variants rather than relying on one exact phrase:
1. Canonical component name and approved aliases.
2. Canonical symptom concepts and curated phrase variants from the versioned symptom dictionary.
3. Top 5–10 discriminative words/phrases from member complaints.
4. Product family/model identifiers only when explicitly supplied, approved and available to the current user.
5. Relevant configured document/issue labels or types (e.g. 8D, FMEA, control plan, test report).

Use multiple smaller queries where API syntax/length limits require it; deduplicate by stable Jira issue/page ID. Do not guess supplier, part number, product or root cause. Preserve the query variants used for an auditable explanation.

## Where Jira component and product evidence comes from
Configure field mappings per Jira site/project; do not assume custom fields have universal IDs or meanings.
- **Component:** Jira issue `components` field (primary), configured component custom field (secondary), approved component labels (secondary), then explicit component mentions in summary/description (weak evidence). Exact structured field outranks text extraction. Do not treat a generic word in narrative as a confirmed component.
- **Product:** configured product-family/model custom field (primary), approved product labels (secondary), then explicit product identifiers in summary/description (weak evidence). Only accept identifiers from an admin-approved vocabulary/regex list; never infer from a customer/manufacturer name or external complaint URL.
- **Document type:** Jira issue type and configured labels; Confluence content type, space and configured labels. Admin maps local values to canonical types such as `8D`, `FMEA`, `CONTROL_PLAN`, `TEST_REPORT`, `INVESTIGATION`.
- Each extracted value stores provenance (`structured_field`, `label`, `summary`, `description`), confidence tier and matched source text. Weak text evidence must be shown as “mentioned in text,” not as structured metadata.

## Retrieval scope and permissions
Jira searches only admin-selected projects and configured issue types, using the invoking user's permissions. Confluence searches only admin-selected spaces and permission-visible content. No all-space crawling. Show partial-results/rate-limit/permission states; do not imply that inaccessible content does not exist. Verify current Jira/Confluence API syntax and Forge scopes before implementation.

## Ranking with missing-feature renormalisation
Features, each in [0,1]:
- `text_relevance`: combined evidence from lexical overlap and canonical symptom/phrase matches;
- `component_match`: exact structured canonical match = 1; approved alias = 0.7; weak narrative mention = 0.4; otherwise unavailable/0 only when explicitly checked and mismatched;
- `product_match`: exact configured product identifier = 1; family-only match = 0.5; weak text mention = 0.3; otherwise unavailable/0 only when explicitly checked and mismatched;
- `date_context`: within signal window = 1; within one year = 0.5; outside = 0.2 where older history remains useful; missing date = unavailable;
- `document_type_relevance`: configured relevant type = 1; related configured type = 0.5; unrelated known type = 0; unknown type = unavailable.

Compute the weighted mean over **available** features only:
`ranking_score = sum(weight_i * feature_i for available features) / sum(weight_i for available features)`.
Starting weights for evaluation: text 0.40, component 0.25, product 0.15, date 0.10, document type 0.10. These are initial ranking weights to validate, not universal truth. A missing field is excluded from numerator and denominator, not treated as zero. A known mismatch may score zero. If no meaningful feature is available, return the retrieved item as “unranked—insufficient metadata” rather than manufacturing a score.

**Show feature coverage beside every score (V2.3).** Renormalisation means a result backed by two features can score as high as one backed by five. Display coverage as “based on N of 5 features” and list which were unavailable. When two results have similar scores, order the one with higher coverage first. Never present a low-coverage score without its coverage.

## Display bands and calibration
Do not assume fixed `0.75`/`0.55` bands are meaningful across projects. Calibrate display labels against reviewer-labelled retrieved results. Until sufficient evaluation exists, use neutral labels (“Retrieved result”, “Review relevance”) and sort by ranking score without implying validated relevance. After calibration, publish the benchmark, precision@k, reviewer ratings and band operating points. Never call a ranking score a probability or “percent likely same defect.”

## Result explanation
For each candidate show source type, clickable Jira/Confluence reference, matched canonical symptom/phrases, component/product value and provenance tier, date relationship, issue/document type, unavailable features, ranking score or unranked state, query variants and why the result may be useful. Include: “Retrieval match—not confirmation of the same failure mode.”

## Failure and fallback
If search is denied, rate-limited or unavailable, show partial results and retry. If no visible results: “No accessible match found in the configured Jira projects/Confluence spaces.” Never say “no prior investigation exists.” Teamwork Graph may enrich recall only as an optional bonus; direct Jira and Confluence retrieval remains core.

## Validation
Create labelled signal-to-history pairs including customer-language complaints matched to engineering-language 8D/FMEA summaries, hard negatives from the same component, and cases with missing Jira metadata. Evaluate retrieval recall@k, precision@k, MRR and reviewer relevance. Include tests proving missing-feature renormalisation and structured-field precedence. Use two reviewers where possible and disclose benchmark size/limitations.
