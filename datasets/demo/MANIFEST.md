# Demo dataset manifest

| Field | Value |
|---|---|
| Dataset | FieldSignal synthetic complaints |
| Version | demo-0.1.0 |
| File | `complaints.csv` |
| Classification | **Synthetic.** Every record was invented for demonstration. |
| Source / publisher | None. Not derived from any manufacturer, supplier or public complaint database. |
| Created | 2026-12-11 |
| Rows in file | 32 data rows (and 32 more in `complaints-b.csv`, described below) |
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

## Second file: `complaints-b.csv` (added 14 December 2026)

32 data rows, also synthetic, on parts the first file does not touch, so the app shows more than steering and brakes.

- **Groups:** A/C not cooling (DEMOB-001 to 006), infotainment screen freezing or going blank (DEMOB-009 to 013), rear door not latching (DEMOB-015 to 018), charging faults (DEMOB-020 to 023), window not moving (DEMOB-024 to 026).
- **Wording-only group:** DEMOB-027 and 028 describe a slow seat heater, a symptom the dictionary does not contain. They are grouped on wording alone and the app says so.
- **Same-part hard negatives:** DEMOB-007 (compressor noise), DEMOB-008 (negated: "no loss of cooling found"), DEMOB-014 (Bluetooth), DEMOB-019 (door trim rattle).
- **Missing component:** DEMOB-029 and 030. **Duplicate:** the second DEMOB-009 row. **Invalid row:** DEMOB-031 has a non-ISO date.
- Fictional identifiers only: `Platform-D/E`, `MODEL-R/S/V`.

## Known limitations
- The wording was written by the same people who wrote the symptom dictionary, so grouping results on these files are a regression test, not evidence of accuracy on real complaints. For a measurement on text nobody here wrote, see `datasets/benchmark/PUBLIC_COMPLAINTS_EVAL.md`.
- There is no population or denominator data, so no failure rate can be computed from this file.
- Fictional identifiers only: `Platform-A/B/C`, `MODEL-X/Y/K/E`.

## Part numbers (15 December 2026)

`complaints.csv` has an optional `part_number` column. Five of the nine steering-assist records carry the invented part number `EPS-TS-0411`, and the synthetic past investigation on that symptom (`history.json`, demo-history-0.3.0) mentions it. The other records leave it empty, as real files often do. The steering group is unchanged: the same nine records.
