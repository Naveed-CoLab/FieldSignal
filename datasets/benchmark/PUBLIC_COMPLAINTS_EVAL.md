# Evaluation on public complaint text

Run on 14 December 2026 with dictionary `dict-0.2.0` (34 symptom concepts), engine threshold 0.4 (still the uncalibrated starting value).

## Why

The demo dataset, the dictionary and the tests were written by the same people, so results on the demo file are a regression test and say nothing about real complaints. This evaluation measures the dictionary and the grouping on text that nobody on the project wrote.

## Data

Public consumer complaints from the US National Highway Traffic Safety Administration (NHTSA), fetched from its complaints API (`https://api.nhtsa.gov/complaints/complaintsByVehicle`, listed at https://www.nhtsa.gov/nhtsa-datasets-and-apis). Ten vehicle model-years from ten different makes, model years 2016 to 2019. Up to 300 complaints per vehicle, chosen deterministically (sorted by complaint number, every k-th). The median narrative is about 85 words, roughly ten times longer than a demo record.

NHTSA complaints are consumer reports. They are not warranty claims, verified defects or root causes.

**Numbers only.** Complaint text is not in this repository, is not shown in the app and is not used as demo data (`docs/10_DEMO_DATA_POLICY.md`). The makes and models are not named here.

## Method

| Set | Vehicles | Complaints | Used for |
|---|---|---|---|
| Tuning set 1 | 2 | 600 | Reading unmatched complaints and adjusting the dictionary |
| Tuning set 2 | 4 | 1,200 | First held-out run; its errors were then used for one more adjustment (the "might happen" guard), so it counts as tuning data |
| **Held-out set** | 4 | 1,128 | Run once after the dictionary was frozen. Nothing was tuned on it |

Three measures:

1. **Coverage:** share of complaints in which the dictionary finds at least one symptom concept.
2. **Category agreement:** share of concept matches that fall in an NHTSA component category where that symptom is expected (for example a steering concept on a complaint filed under STEERING). The mapping is in `tools/public-complaint-eval.ts`. This is an automatic proxy for precision, and a loose one.
3. **Reviewed sample:** 50 matches spread evenly over the held-out set, each read with about 14 words of context on both sides and judged right or wrong. **One reviewer, and that reviewer was the AI assistant that also wrote the dictionary.** Treat it as a sanity check, not as an independent precision measurement.

## Results

| Measure | Tuning set 1 | Tuning set 2 | **Held-out set** |
|---|---|---|---|
| Complaints | 600 | 1,200 | **1,128** |
| Coverage | 61.3% | 36.3% | **43.3%** |
| Concept matches | 582 | 559 | **648** |
| Category agreement | 84.4% | 87.1% | **89.7%** |
| Reviewed sample correct | not sampled | 42 of 50 (before the guard was added) | **49 of 50** |

Coverage on the held-out set by NHTSA category (categories with at least 40 complaints): electrical system 65%, fuel/propulsion 64%, engine 56%, power train 53%, vehicle speed control 46%, structure 44%, forward collision avoidance 37%, service brakes 34%, steering 28%, visibility/wiper 7%.

The one wrong match in the held-out sample was a brake-vibration match triggered by the word "discovering" (the context pattern `disc\w*`). It was fixed afterwards as `dict-0.2.1`; re-running the held-out set then gave 43.2% coverage and 89.8% category agreement. This is the only change made after the held-out run.

### Grouping on real text

Each vehicle's complaints were grouped by the engine, using the first NHTSA category as the component and the incident date as the observed date.

| Held-out vehicle | Records | Suggested groups | Records in groups | Largest group | Wording-only groups |
|---|---|---|---|---|---|
| A | 300 | 12 | 33 | 8 | 0 |
| B | 235 | 8 | 20 | 5 | 0 |
| C | 300 | 11 | 88 | 52 | 1 |
| D | 293 | 8 | 33 | 15 | 2 |

Vehicle C's largest group is 52 complaints sharing the battery-drain concept, 17% of that vehicle's sample. The groups were not labelled, so this table shows that the engine produces groups on real text; it does not measure whether each group is right.

## What this does and does not show

- The dictionary is not limited to the demo path: on text it has never seen, it finds a symptom in about four complaints in ten, and the matches it makes are mostly of the expected kind.
- More than half of real complaints get no concept. Those records can still be grouped by wording alone, but that path is much weaker on long narratives. Coverage is uneven: wipers, suspension, airbags and seat belts are barely covered.
- Known error types seen in review: a consequence stated as a fear rather than an event ("could overheat"), which the guard added after tuning set 2 now skips; a part word matched inside another word; and a symptom phrase that belongs to a neighbouring part.
- There is no labelled set of "same problem / different problem" pairs from real data, so the grouping threshold is still uncalibrated and the app still says so.
- A supplier's own complaint or warranty text may read differently from consumer complaints. This evaluation does not replace a pilot on customer data.

## How to repeat it

See `tools/README.md`.
