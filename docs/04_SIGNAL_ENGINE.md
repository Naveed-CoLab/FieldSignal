# 4. Signal Grouping, Triage and Explainability

## Objective and guardrail
Find plausible repeated symptom patterns expressed in different language. The engine is deterministic and explainable; it does not establish causality, root cause, defect confirmation or safety severity. Do not freeze numeric cut-offs before testing the labelled pair set.

## Step 1 — Build the labelled pair set first
Before selecting an operating threshold, create a versioned benchmark containing:
- positive pairs: same underlying symptom despite wording differences;
- hard negatives: same component/system but genuinely different symptoms;
- ambiguous pairs: insufficient context or reviewer disagreement;
- near-duplicate pairs and unrelated-component negatives.

Include the CSV contract's two example rows as a required positive pair. Add paraphrases and engineering/customer language pairs (e.g. “steering assist cuts out”, “loss of electric assist”, “assist dropout”, “intermittent assist interruption”). Have two reviewers label independently where possible, adjudicate disagreements, and record rationale. Split by source case/group—not random individual pairs—into train/calibration and held-out test sets to reduce leakage. Keep the benchmark and labels out of runtime customer data.

## Step 2 — Normalise without destroying meaning
1. Preserve `complaint_text_original` unchanged.
2. Unicode-normalise, lowercase a derived copy, collapse whitespace and standardise punctuation.
3. Tokenise; retain negation and meaningful domain terms.
4. Apply a versioned, curated symptom dictionary that maps approved phrases to canonical concepts. Example starter entries:
   - `cuts out`, `cuts off`, `dropout`, `drops out`, `intermittent loss of`, `loss of` + `assist` → `STEERING_ASSIST_INTERRUPTION` only when steering-assist context is present.
   - `hard to turn`, `heavy steering`, `increased steering effort` → `STEERING_EFFORT_HIGH` (not automatically the same concept as assist interruption).
   - `rattle`, `knock`, `clunk` remain distinct concepts unless reviewers approve a mapping for a specific context.
5. Dictionary entries must include canonical concept, phrase/pattern, required context, exclusions/negation rules, owner, rationale, version and test examples. Avoid broad mappings such as mapping “loss of” by itself to one symptom.
6. Apply approved component aliases separately. Never infer a component solely from a symptom phrase unless the mapping is explicit and reviewable.

## Step 3 — Candidate pair generation and scoring
Only compare records that share the same canonical component or an approved component alias, fall within the configured rolling date window (90-day demo default), and have usable text. Missing component records remain unclustered.

For eligible pairs, compute interpretable features:
- `symptom_concept_match`: overlap/compatibility of curated canonical symptom concepts;
- `word_similarity`: TF-IDF word n-gram cosine (1,2);
- `char_similarity`: TF-IDF character n-gram cosine (3,5);
- `context_compatibility`: compatibility of polarity, negation and required context.

A starting composite for calibration experiments may be `0.50 * symptom_concept_match + 0.30 * word_similarity + 0.20 * char_similarity`, multiplied by a context-compatibility gate. This is a candidate model to evaluate, not a validated final weight set. If no curated concept applies, use a separately evaluated lexical fallback and label the explanation accordingly. Do not treat a zero TF-IDF score as proof of unrelatedness.

Use the labelled training/calibration set to choose an operating point. Recommended policy: choose the highest-recall threshold that meets a predeclared minimum precision target (initial target 0.85 for the demo benchmark), then report the actual precision/recall and confidence limits on the untouched test set. If the benchmark is too small or target cannot be met, do not auto-merge: show “possible related records” for human review. Never tune on the held-out test set. Version the dictionary, feature weights, model implementation, benchmark and selected threshold together.

## Step 4 — Cluster policy
- A signal requires at least two eligible records with a qualifying pair under the calibrated operating point.
- Use deterministic clustering with safeguards against transitive chaining. A record may not join a cluster solely through a long chain of weak pair links; inspect minimum pair support and flag low-cohesion clusters for review.
- Keep ambiguous pairs separate as review suggestions.
- Human-confirmed split/merge decisions take precedence and are retained across recomputation; changes are auditable.
- Store member record IDs, pair-level feature values, canonical concepts, dictionary/model versions, calibration benchmark version and explanation.

## Triage priority (not safety severity)
- P1 Review soon: >=10 valid records in 30 days AND >=2 distinct source dates AND component identifier present.
- P2 Review: >=5 valid records in 90 days AND >=2 distinct source dates.
- P3 Watch: 2–4 valid records in 90 days.
- Insufficient evidence: fewer than 2 records, missing usable dates or no valid grouping evidence.
These are review-priority defaults, not industry safety thresholds. Show the exact rule that fired. Do not call this severity or risk.

## Explainability UI
Show original phrases, canonical symptom concept(s), dictionary mappings, shared component, date window, pair-level feature breakdown, strongest/weakest supporting pairs, cluster cohesion warning, algorithm/dictionary/calibration versions, and human review controls. If a dictionary mapping was not used, say so. Never show a single opaque score without its evidence.

## Entry default: suggest-and-confirm (V2.3)
For the Codegeist entry, grouping runs in suggest-and-confirm mode: the engine proposes groups with their evidence and a human confirms, splits, merges or dismisses. Automatic grouping is switched on only when the benchmark meets the declared precision target on held-out data. This keeps the entry honest when the benchmark is small.

## Missing component (V2.3)
Records without a component stay ungrouped. Data Import lists them as “ungrouped because component is missing” and lets a user assign a component from the approved alias list. The assignment is audited, versioned and reversible; the original value is preserved. The engine never infers a component from the narrative.

## Record-volume trend (V2.3, stretch)
For each signal, compute weekly record counts across the configured window from member record dates. Show the series in signal detail and the issue panel, labelled “Record volume — not a failure rate.” Do not fit a trend line, forecast or compute a rate without a valid denominator. Store the series with the algorithm version used.

## Benchmark honesty (V2.3)
When the demo data, the dictionary and the labelled pairs are written by the same people, the reported precision and recall are a regression test, not evidence of field accuracy. Say so wherever the numbers are shown. If anonymised public complaints are used, keep them as a held-out benchmark reported as numbers only; do not show their text in the demo UI.

## Evaluation and monitoring
Report precision, recall, F1, false-positive examples, false-negative examples and performance by language/source subgroup where sample size permits. Re-label a sample after dictionary changes. Monitor reviewer split/merge/dismiss rates. Any change to dictionary, features, weights or threshold requires a new version and regression run.
