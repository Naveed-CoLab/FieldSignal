# 1. Product Strategy and Beachhead

## Product
**FieldSignal — Automotive Quality Investigation Intelligence for Jira**

## Initial beachhead
Start with **Tier-2 automotive component suppliers that already use Jira for engineering work and Confluence for at least some engineering documentation**, and that receive recurring field/warranty/dealer complaint exports in CSV.

This is a testable beachhead hypothesis, not a claim about every supplier. Before committing to a pilot, validate that the target account:
1. Uses Jira Cloud for engineering investigations or engineering task coordination.
2. Has searchable Confluence content relevant to quality (for example 8D, FMEA, control plans or test reports), or is willing to place selected approved documents there.
3. Can provide an authorised complaint/warranty export with stable record IDs and component identifiers.
4. Has a quality engineer who owns recurring complaint investigation.
5. Can run a bounded pilot without replacing its QMS.

If these conditions are absent, do not force Jira/Confluence into the workflow. Treat that account as a later segment.

## Problem
Quality engineers receive records with inconsistent wording and identifiers. They need to identify candidate recurring patterns, find whether similar issues were investigated before, retrieve prior engineering knowledge and coordinate a new investigation. The work is fragmented across exports, issue trackers, documents and QMS.

## Positioning
FieldSignal connects complaint patterns to relevant prior Jira investigations and approved Confluence knowledge, then helps engineers prepare a traceable Jira investigation.

## Core differentiator
**“Have we investigated something like this before?”**
The product's value is not clustering alone. It is evidence-backed retrieval of prior organizational knowledge and a governed path from signal to investigation.

In V2.3 the answer arrives unprompted. When an engineer opens a new investigation in Jira, the related signals, prior investigations and knowledge are already in the issue. This matches the Codegeist 2026 challenge: use organizational context to surface the right knowledge at the right moment.

## Product principle: Jira-native first
Value appears where the engineer already works. FieldSignal must be useful to someone who never opens a FieldSignal page. See `06A_JIRA_NATIVE_EXPERIENCE.md`.

## What makes this different from earlier entries
A 2025 winner already used the framing “Confluence as institutional memory”, so that phrase alone is not new. FieldSignal's distinct angle is **recurrence**: connecting a new complaint pattern or a new investigation to what the organization already learned, with evidence and caveats.

## Atlassian roles
- Jira: engineering investigation coordination and task workflow; the issue panel is the primary FieldSignal surface, and issue creation triggers the recurrence check.
- Confluence: approved knowledge documents where the customer actually stores them; optionally the place FieldSignal writes a clearly labelled draft investigation brief.
- Rovo: conversational discovery, explanation and draft preparation.
- Teamwork Graph/MCP: bonus extensions, not core dependencies. Teamwork Graph is the first bonus to attempt, because the 2026 challenge text is built around it.

## Explicit non-goals
No QMS replacement; no autonomous CAPA closure; no safety or recall decisions; no predictive failure claims; no supplier-fault attribution.
