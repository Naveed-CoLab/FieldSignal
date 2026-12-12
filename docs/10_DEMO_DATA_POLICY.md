# 10. Demo Data and Anonymisation Policy

## Safe demo strategy
Keep public real-world complaint narratives and synthetic Atlassian history separate. Prefer a fully synthetic complaint dataset for the primary demo because public complaint narratives and record-level URLs can retain identifying context even after obvious names are removed.

If public consumer complaint data is used:
- Attribute the dataset in a dataset manifest using its publisher/landing page, dataset name/version, access date and terms review.
- Do not expose raw per-record NHTSA URLs or clickable record links in the anonymised demo. Such links may reveal original make/model or other context.
- Use local opaque demo record IDs in the UI. Preserve a restricted provenance mapping only if there is a justified, approved need; exclude it from screenshots, exports and public demo artifacts.
- Do not claim that URL removal alone anonymises narrative text. Review text for names, models, locations, VINs and other identifying details.

## Synthetic history
- Use fictional maker/platform/component identifiers.
- Synthetic Jira issues and Confluence pages carry `SYNTHETIC DEMO — NOT REAL CUSTOMER HISTORY` in title and a persistent visible banner.
- Keep synthetic history visually separate from public complaint data.
- Do not pair a real named manufacturer/model complaint with invented 8D/FMEA history in a way that implies that manufacturer actually authored or experienced it.
- Do not use third-party logos or imply endorsement.

## Demo narrative
“The complaint sample is synthetic [or, if applicable, public consumer complaint data anonymised for this demonstration]. The prior Jira investigations and Confluence 8D examples are synthetic demonstration content created to show how a customer could connect its own approved history. They are not real investigations by a named manufacturer.” Choose the bracketed statement accurately; never blur the two datasets.

## Demo workspace (V2.3)
The setup checklist offers **Load demo workspace**, so a judge or new admin sees a working product within a minute of installing. See `06A_JIRA_NATIVE_EXPERIENCE.md`.
- It is an explicit one-click action, never an automatic install step.
- It creates only synthetic content: a complaint dataset imported through the real import path, prior Jira investigations, Confluence 8D/FMEA pages, the starter symptom dictionary and component aliases.
- Every created issue and page carries `SYNTHETIC DEMO — NOT REAL CUSTOMER HISTORY` in its title, the persistent banner and the `fieldsignal-demo` label.
- The synthetic history must include at least: one prior investigation that clearly relates to the main demo signal, one same-component investigation about a different symptom (a hard negative), and one 8D page written in engineering vocabulary that differs from the complaint wording.
- Running it twice creates nothing new. **Remove demo data** deletes exactly what it created and nothing else.
- The demo workspace never uses public complaint text. If anonymised public complaints are used at all, they are a held-out benchmark reported as numbers only.

## Dataset manifest
Include dataset name/version, source/publisher landing page, retrieval date, record count, real/public vs synthetic classification, anonymisation transformations, known limitations, license/terms review status, and whether record-level source links have been removed. Never ship a raw source-link mapping in public demo assets.
