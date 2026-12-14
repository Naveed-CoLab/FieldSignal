# Recall retrospective on public data

Run on 14 December 2026 with dictionary `dict-0.2.1` and the engine's default, uncalibrated threshold (0.4).

## Question

For each safety recall of a vehicle, were consumer complaints of the same symptom already groupable by the engine before the recall was filed, and how long before?

The answer is mostly **no**. This file records the test and the result as it came out.

## Data

The ten vehicle model-years of `PUBLIC_COMPLAINTS_EVAL.md`: six whose complaint text was used to tune the dictionary and four held out. For this test every complaint with a filing date was used (11,285 complaints, no sampling), together with all 72 recalls that the NHTSA recalls API (`https://api.nhtsa.gov/recalls/recallsByVehicle`) lists for those vehicles. Recall text had not been read by anyone on the project before the run.

Numbers only. No complaint or recall text is in this repository, and the vehicles are not named.

## Method

Written into `tools/recall-retrospective.ts` before the first run and not changed afterwards.

1. A recall's symptom concepts are whatever the dictionary finds in the recall's own summary and consequence text. No person assigns them.
2. A recall's component family is the first part of its NHTSA component, mapped to a coarse family by keyword. Complaint categories go through the same mapping.
3. Only complaints filed with NHTSA strictly before the recall's report date are used. Each becomes a record: component is its first NHTSA category, date is the day it was filed.
4. The complaints in the recall's component family are grouped by the engine. A group is a match when it shares at least one symptom concept with the recall.
5. For the largest matching group, "third report" is the filing day of its third member, and "P2" is the first day the app's P2 triage rule held (5 records within 90 days, on at least 2 days). Lead time is the recall date minus that day.
6. Every recall is reported, including those with no concept and those with no match.

The script ran once. No criterion was adjusted after the results were seen.

## Result

| | Tuning vehicles (6) | Held-out vehicles (4) | All (10) |
|---|---|---|---|
| Recalls | 43 | 29 | 72 |
| Recall text contains no symptom concept from the dictionary | 34 | 22 | 56 |
| Recall text contains a concept | 9 | 7 | 16 |
| ...and at least 3 complaints in the same component family were filed before it | 3 | 6 | 9 |
| A matching group existed before the recall | 1 | 1 | 2 |
| The matching group had reached its third report before the recall | 0 | 1 | 1 |

The one case that reached a third report is a fuel-system recall on a held-out vehicle. 179 complaints in that component family had been filed before it; the engine grouped 7 of them on the shared concept, the largest of 3 groups in that family. The third of those reports was filed 302 days before the recall, and the P2 rule held 251 days before it.

## Why it mostly fails

- **Recall notices are not written in symptom language.** 56 of 72 describe a defect and its consequence (a part may be mis-welded, a label is wrong, software may not display an image) with no wording that a customer would use, so the dictionary finds nothing to match on.
- **Many recalls come before the complaints.** For 41 of 72 recalls, fewer than 3 complaints in the same component family had been filed before the recall date; for 19, fewer than 20 complaints of any kind existed for the vehicle. These recalls came from the manufacturer's own findings early in the model's life. No complaint-based method can precede them.
- **Where the test could be answered, the match rate was low.** Of the 9 recalls with a concept and at least 3 earlier complaints in the family, 2 had a matching group.

## What this does and does not show

- FieldSignal is not a recall predictor, and nothing in the app, the video or the submission says it is.
- The test does not measure what the app is for. The app groups complaints that describe the same symptom and finds earlier work on that symptom. A recall notice is a different kind of text, and "did a recall follow" is a different question from "do these complaints describe one problem".
- One case in 72 proves nothing about lead time. It is reported because every recall is reported.
- The matching rule is coarse in both directions: a shared concept such as loss of power can link a group to a recall it has nothing to do with, and a recall described without symptom words cannot be linked at all.
- NHTSA complaints are consumer reports. A complaint filed before a recall does not mean the manufacturer was unaware; warranty and plant data are not public.

## Reproduce

See `tools/README.md`. The complaint and recall files are fetched from the public NHTSA API into a folder outside the repository.
