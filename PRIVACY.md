# FieldSignal privacy policy

Last updated: 13 December 2026

FieldSignal is an Atlassian Forge app for Jira and Confluence. This page describes what the app stores and what it reads. It describes the app as built; it is not legal advice.

## Where data is kept
FieldSignal runs entirely on Atlassian Forge. Everything it stores is in Forge hosted storage (Key-Value Store) that belongs to your Atlassian site's installation of the app. The app has no server of its own, sends no data to any service outside Atlassian, calls no external AI model, and includes no analytics or tracking of its own.

## What the app stores
| Data | Why |
|---|---|
| Complaint records you import from CSV, exactly as supplied | To suggest candidate signals and show the evidence |
| Suggested signals computed from those records | To list and explain them |
| Review decisions: state, the reason typed, the time, and the Atlassian account ID of the person who decided | Audit trail of human review |
| Links between a signal and a Jira work item: the work item key, the time, and the Atlassian account ID of the person who created or linked it | To show which investigation covers a signal |
| Import history: file name, row counts, time, and the Atlassian account ID of the person who imported | Audit trail of imports |
| Settings: project key, issue type names, Confluence space keys, component aliases, the recurrence-comment switch | Configuration |
| For a new work item in the configured project: its key, the time of the background check, and whether something was found (never what was found) | To avoid posting more than one comment |
| Keys and ids of the synthetic demo work items and pages the app created | To remove exactly those again |

## What the app reads but does not store
When someone opens the app, the work item panel or the Rovo agent, FieldSignal searches Jira and Confluence and queries Atlassian Teamwork Graph **as that person**, so it can only return what they are already allowed to see. Titles, text, people's names and team names from those results are shown on screen and are not stored by the app.

The background check that runs when a work item is created reads that work item and searches as the app. It stores only whether something was found.

## Personal data
- The app stores Atlassian account IDs as listed above. It does not store names, email addresses or profile details.
- Complaint text is stored as you supply it. If your CSV contains personal data (for example a customer's name in a free-text complaint), that data is stored. Remove personal data from complaint text before importing.
- App logs record only technical flags (for example whether a check found something). Complaint text is not written to logs.

## Deleting data
- **Remove imported data** on the Data Import tab deletes all imported records, signals, review decisions, links and import history for the site.
- Uninstalling the app removes the installation; Atlassian then deletes the app's hosted storage according to its Forge data lifecycle.
- Jira work items and Confluence pages created through the app are your content in Jira and Confluence and are managed there.

## Contact
Questions about this policy: https://github.com/Naveed-CoLab/FieldSignal/issues
