# Tools

## public-complaint-eval.ts

Measures the symptom dictionary and the grouping engine on public NHTSA complaint text and prints numbers only. Results and method: `datasets/benchmark/PUBLIC_COMPLAINTS_EVAL.md`.

1. Download one or more vehicles into a folder **outside the repository**, for example:

   ```
   curl "https://api.nhtsa.gov/complaints/complaintsByVehicle?make=<make>&model=<model>&modelYear=<year>" -o <folder>/<make>_<model>_<year>.json
   ```

2. Bundle and run:

   ```
   npx esbuild tools/public-complaint-eval.ts --bundle --platform=node --format=cjs --outfile=<folder>/eval.cjs
   node <folder>/eval.cjs <folder> --cap 300
   ```

Options:

- `--cap N`: complaints per vehicle (default 300), chosen deterministically.
- `--sample N`: also print N matched phrases with a few words of context, for a person to review. Printed to the terminal only.
- `--unmatched "<NHTSA CATEGORY>"`: print the start of unmatched complaints in one category. Use it on a tuning set only, never on the held-out set.

Do not commit complaint text. Keep a held-out set that is run once, after the dictionary is frozen.

## recall-retrospective.ts

Asks whether complaints of the same symptom were already groupable before each recall of a vehicle was filed. Result and method: `datasets/benchmark/RECALL_RETROSPECTIVE.md` (the answer is mostly no).

1. Put the complaint files in set folders and the recall files in a `recalls` folder with the same file names, all **outside the repository**:

   ```
   curl "https://api.nhtsa.gov/complaints/complaintsByVehicle?make=<make>&model=<model>&modelYear=<year>" -o <folder>/held/<make>_<model>_<year>.json
   curl "https://api.nhtsa.gov/recalls/recallsByVehicle?make=<make>&model=<model>&modelYear=<year>" -o <folder>/recalls/<make>_<model>_<year>.json
   ```

2. Bundle and run:

   ```
   npx esbuild tools/recall-retrospective.ts --bundle --platform=node --format=cjs --outfile=<folder>/retro.cjs
   node <folder>/retro.cjs <folder>
   ```

It prints one line per recall and a summary per set. The method is written at the top of the script; do not change it after looking at results.

## engine-timing.ts

Times the grouping engine on public NHTSA complaint text and prints numbers only. It builds the same records as `public-complaint-eval.ts` (same deterministic sample), groups them in one batch, and reports the median and fastest of several runs after a warm-up, for the sample and for every complaint in the folder.

```
npx esbuild tools/engine-timing.ts --bundle --platform=node --format=cjs --outfile=<folder>/timing.cjs
node <folder>/timing.cjs <folder> --cap 300 --runs 7
```

Results on 16 December 2026 (Intel Core i5-8365U, 1.6 GHz, Node 26) are in `docs/SOURCES_AND_DECISIONS.md`, D80.
