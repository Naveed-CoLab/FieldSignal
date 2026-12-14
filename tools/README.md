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
