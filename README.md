# FieldSignal

Automotive Quality Investigation Intelligence for Jira — an Atlassian Forge app for Codegeist 2026 (Apps for Specialized Industries).

The specification is in [`docs/`](docs/00_README.md) (V2.3). This repository implements it.

## Status (11 December 2026)

| Part | State |
|---|---|
| Domain engine (`src/domain`) | Built and tested |
| Application service and storage (`src/app`, `src/storage`) | Built and tested (Forge Key-Value Store, chunked) |
| Synthetic demo dataset (`datasets/demo`) | Built |
| Forge app (`manifest.yml`, `src/resolvers`, `src/frontend`) | Generated from the official `jira-project-page-ui-kit` template; project page with Quality Signals, Data Import and Settings tabs, plus an issue panel |
| Deployment | Deployed to the **development** environment, version 3.0.0 (`forge lint` clean; reported eligible for Runs on Atlassian) |
| Installation | Installed in Jira and Confluence on the developer site with scopes `storage:app`, `read:jira-work`, `write:jira-work`, `search:confluence` |
| History search (`src/app/historySearch.ts`, `src/atlassian/client.ts`) | Built and tested; checked in Jira against four synthetic past investigations. Runs as the viewing user |
| Issue panel (`src/frontend/issuePanel.tsx`) | Built; checked on one issue in Jira: related signal, missing-component prompt, prior investigations excluding the issue itself |
| Confluence search | Built and unit-tested; **not exercised against real pages** (no spaces configured, no demo pages created yet) |
| CSV upload through the file picker | **Not yet tried with a real file** — only the "Load synthetic demo dataset" path has been exercised in Jira |
| Recurrence trigger and comment, Rovo agent, create/link investigation, synthetic Confluence demo pages | Not started |
| Labelled pair benchmark and calibration run | Not started; the engine runs with an uncalibrated threshold, labelled as such |

104 automated tests pass. They cover the engine, service and storage; the UI has no automated tests.

## What the domain engine does

All of it is plain TypeScript with no Forge imports, so it runs and is tested without a tenant.

| Module | Purpose | Spec |
|---|---|---|
| `csv.ts` | Parse and validate the fixed-schema CSV; row-level errors; idempotent duplicates; formula-safe export | `docs/03` |
| `normalize.ts` | Text normalisation, n-grams, component aliases | `docs/04` |
| `dictionary.ts` | Curated, versioned symptom dictionary with context and negation rules | `docs/04` |
| `similarity.ts` | Deterministic pair features: concept match, word and character TF-IDF | `docs/04` |
| `grouping.ts` | Suggest-and-confirm groups, cohesion flag, stable ids, explanations | `docs/04` |
| `triage.ts` | P1/P2/P3 review priority, with the rule that fired | `docs/02` |
| `calibrate.ts` | Threshold selection against a labelled benchmark | `docs/04` |
| `query.ts`, `atlassianQueries.ts` | Query variants, bounded JQL/CQL, the permission-safe comment | `docs/05`, `docs/06A` |
| `ranking.ts` | History ranking with missing-feature renormalisation and coverage | `docs/05` |
| `trend.ts` | Weekly record volume (not a failure rate) | `docs/06A` |

## Run the tests

```
npm install
npm test
npm run typecheck
```

## Tooling

- Node.js: the Forge CLI supports 22.x or 24.x. It runs on 26 with a warning; switch to 24 if deploys misbehave.
- Forge CLI: `npm install -g @forge/cli` (16.1.0 at the time of writing).
- UI: Forge UI Kit (`@forge/react`), which renders Atlassian Design System components natively. It includes the file picker, dynamic table, tabs, lozenges, section messages and charts this app needs.

## Next steps

1. Upload a real CSV through the file picker and confirm the decoded content imports correctly.
2. Synthetic Confluence demo pages, then check Confluence search against them.
3. Create or link an investigation from a signal, with explicit confirmation.
4. Recurrence trigger and its permission-safe comment; Rovo agent; then stretch and bonus items.

Run every `forge` command from your own terminal. Deploys take a few minutes.

Build order and rules: `docs/13_CLAUDE_BUILD_INSTRUCTIONS.md`.

## Honesty rules that apply to the code

A candidate signal is not a confirmed defect or root cause. Similarity is not causality. Record volume is not a failure rate. A ranking score is not a probability. Missing values are unknown, never guessed. All demo data is synthetic.
