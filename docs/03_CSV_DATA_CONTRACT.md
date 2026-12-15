# 3. CSV Data Contract

## File format
UTF-8 CSV with header row, comma delimiter and quoted fields supported. Enforce file-size and row-count limits based on tested Forge/runtime limits; display those limits before import.

## Canonical columns
| Column | Type | Rule |
|---|---|---|
| source_record_id | string | Required, non-empty, stable within source |
| source_system | string | Required; e.g. `NHTSA_PUBLIC_COMPLAINTS` or `CUSTOMER_EXPORT` |
| observed_date | ISO date/timestamp | Required and parseable |
| complaint_text | string | Required, 10–5000 chars after trim |
| component_name | string | Required for automatic grouping; missing value accepted but left ungrouped |
| product_family | string | Optional; prefer customer-approved anonymised/internal value |
| model_code | string | Optional; use anonymised/internal code in demo |
| part_number | string | Optional, at most 60 characters. Two records with the same part number get +0.1 on their pair score (engine-0.2.0); earlier work that mentions it ranks higher and says why |
| model_year | integer | Optional; validate plausible range without assuming meaning |
| source_category | string | Optional; preserved as supplied |
| source_status | string | Optional; preserved as supplied |

**Do not import or retain a clickable public `source_url` in the default demo dataset.** A raw NHTSA record URL can reveal make/model or other identifying context even after narrative fields are anonymised. Store source attribution at dataset/manifest level (dataset name, publisher, landing-page URL, retrieval date, terms) and use a local opaque `source_record_id` in the demo UI. If a customer production deployment needs per-record source links, make this an explicit opt-in field, access-controlled and excluded from anonymised/demo exports. Never claim that hiding a URL anonymises the underlying text.

## Fictional example rows
```csv
source_record_id,source_system,observed_date,complaint_text,component_name,product_family,model_code,model_year
DEMO-001,SYNTHETIC_DEMO,2026-09-02,"Intermittent loss of steering assist during a low speed turn",Electric steering assist,Platform-A,MODEL-X,2025
DEMO-002,SYNTHETIC_DEMO,2026-09-11,"Steering assistance cuts out during parking manoeuvre",Electric steering assist,Platform-A,MODEL-X,2025
```
These rows are synthetic and intentionally demonstrate different wording for a related symptom. They are not sourced from a real manufacturer.

## Validation and provenance
- Reject file if required headers are missing.
- Reject invalid `source_record_id`, `source_system`, date or complaint text rows; report row-level reasons.
- Accept missing component but set `unclustered_reason=missing_component`.
- Deduplicate on `(tenant_id, source_system, source_record_id)`.
- Same ID with changed content follows an explicit re-import policy; retain version/history.
- Preserve original text and raw values. Store normalized text, symptom concepts and aliases as separate derived fields with dictionary/version metadata.
- Store normalized UTC date plus original timezone/offset where present.
- Ignore and report unknown columns; never silently map them.
- Protect against spreadsheet formula injection on exports.
- Never infer supplier, batch, VIN, population denominator or safety class.

## NHTSA data
If public consumer complaint data is used, attribute the dataset in the manifest and label it “public consumer complaint data.” Do not expose raw record links in the anonymised demo. NHTSA complaints are not warranty claims, verified defects, verified root causes or supplier findings. Review current dataset terms and privacy considerations before use.
