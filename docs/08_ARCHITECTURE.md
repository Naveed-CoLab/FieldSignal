# 8. Architecture

## Logical flow
Two entry points share one engine and one evidence view.

```text
A. Import-led
CSV → validation/provenance → canonical records → symptom dictionary + signal engine
    → candidate signals → Jira/Confluence retrieval (as user) → Rovo actions
    → confirmed Jira investigation (create or link)

B. Issue-led (new in V2.3)
Jira issue created → trigger (ignoreSelf) → queue → consumer
    → query built from issue text and fields → retrieval within admin scope (as app)
    → check recorded → one permission-safe comment (if enabled)

Both → FieldSignal issue panel → retrieval as the viewing user, at view time
```

## Forge modules
| Purpose | Module / API | Status of check |
|---|---|---|
| Project page (Signals, Import, Settings) | `jira:projectPage` | Confirmed 11 Dec 2026 |
| Issue panel | `jira:issuePanel` (new issue view only) | Confirmed |
| Recurrence check | `trigger` on `avi:jira:created:issue`, `filter.ignoreSelf` | Confirmed |
| Background work | `@forge/events` `Queue` + `consumer` | Confirmed |
| Setup prompt on install | `trigger` on `avi:forge:installed:app` (configuration only) | Confirmed |
| Agent | `rovo:agent` with `actions` and `conversationStarters`; `action` modules | Confirmed |
| MCP tools (bonus) | `rovo:mcp` | Confirmed, Preview |
| Create Confluence page (stretch) | Confluence REST v2 create page | **Verify path and scope** |
| Add Jira comment, set issue property | Jira REST v3 | **Verify path and scope** |

## Who the app acts as
| Operation | Runs as | Why |
|---|---|---|
| Panel retrieval, agent read actions | Viewing user | Results must match what that user can open |
| Create/link issue, create brief | Confirming user | The write is theirs and is audited to them |
| Recurrence check in the trigger | App | A trigger has no user session |
| Recurrence comment | App | Therefore it carries no titles, keys, excerpts or counts |

## Timing
- UI resolvers are limited to about 25 seconds. Keep panel retrieval bounded and paginated.
- Queue consumers default to 55 seconds and can be extended with `timeoutSeconds`. Import and recurrence checks run there, in bounded chunks with a cursor.
- Trigger events may take up to 3 minutes to arrive. The panel never waits for them.

## Boundaries
- Forge provides Atlassian app runtime, UI, identity/permissions integration and modules.
- Domain records/signals are stored separately from Jira issues.
- Jira tracks investigation work; it is not the complaint warehouse.
- Confluence stores customer-approved knowledge; it is not the signal database. FieldSignal writes to it only for the optional draft brief and the demo workspace.
- Teamwork Graph is optional context enrichment.
- MCP is optional tool exposure.
- External QMS/ERP/warranty systems remain authoritative for their domains.

## Empty repository path
Create a minimal Forge app, verify install, add the project page and issue panel, then implement the vertical slice in order: CSV → signal → Jira/Confluence match → issue panel → recurrence check → Rovo draft → confirmed create/link.

## Existing repository path
Audit code, manifest, scopes, storage, tests and integrations; map each module to V2.3; retain working code; migrate only after backup and tests. Do not assume a repository exists.

## Reliability
Use idempotency keys for imports, Jira creation/linking, the recurrence comment, the draft brief and the demo workspace. Handle rate limits/retries. Bound query size and imported rows to tested runtime limits. Keep source data and derived data separate. Retry on 401/403 after install, because the installed event can arrive before permissions are granted.
