# Demo dataset manifest

| Field | Value |
|---|---|
| Dataset | FieldSignal synthetic complaints |
| Version | demo-0.1.0 |
| File | `complaints.csv` |
| Classification | **Synthetic.** Every record was invented for demonstration. |
| Source / publisher | None. Not derived from any manufacturer, supplier or public complaint database. |
| Created | 2026-12-11 |
| Rows in file | 32 data rows |
| Record-level source links | None exist |
| Personal data | None |
| Licence / terms | Project-internal demo data |

## What the file is designed to show
- **Main signal:** records DEMO-001 to DEMO-009 describe steering-assist interruption in different words. DEMO-004 uses the component alias `EPS unit`.
- **Same-component hard negatives:** DEMO-010 and DEMO-011 (constantly heavy steering), DEMO-012 (vibration), DEMO-013 (negated: “no loss of assist observed”).
- **Other small groups:** brake noise (DEMO-014 to 017), soft brake pedal (DEMO-018 to 020), module overheating (DEMO-021 to 023).
- **Singletons:** DEMO-024, 025, 026.
- **Missing component:** DEMO-027, 028, 029 are accepted but left ungrouped until a person assigns a component.
- **Duplicate:** the second DEMO-002 row repeats an earlier ID and must not be double-counted.
- **Invalid rows:** DEMO-030 has a non-ISO date; DEMO-031 has complaint text that is too short.

## Known limitations
- The wording was written by the same people who wrote the symptom dictionary, so grouping results on this file are a regression test, not evidence of accuracy on real complaints.
- There is no population or denominator data, so no failure rate can be computed from this file.
- Fictional identifiers only: `Platform-A/B/C`, `MODEL-X/Y/K/E`.
