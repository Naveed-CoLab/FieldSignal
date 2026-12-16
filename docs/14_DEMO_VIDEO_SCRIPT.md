# Demo video script

Target length 4:20. Hard limit 5:00. Judges may stop watching at 3:00, so everything that scores is shown before 3:00 and the last 80 seconds only add depth.

Record on the Codegeist development site at 1440 x 900, browser zoom 110%. Use the synthetic demo workspace only. Keep the "Synthetic demo data" banner visible in at least one shot. No music with a licence you do not hold, and no third-party logos.

## Before recording
1. Settings: project `AUTO`, approved space set, **recurrence comment on**. Save.
2. FieldSignal tab > Data Import > **Remove imported data**, then **Set up demo workspace**. It loads both synthetic files and creates the synthetic issues and pages. Wait two minutes so Confluence indexes the pages.
3. Record on the build judges will install: redeploy production first if the development build is newer.
4. On any work item, add the FieldSignal panel from the Apps button, then use the panel menu > **Show for all work items**.
5. Have a second browser tab ready on the board, to create the new issue in scene 6.

## Script

| Time | On screen | Say |
|---|---|---|
| 0:00 | Title card: "FieldSignal - quality investigation intelligence for Jira" | "A quality engineer at a car-parts supplier gets complaints one at a time. Nine of them, over ten weeks, describe the same steering fault in different words. Nobody sees the pattern, and nobody remembers that the team investigated it two years ago." |
| 0:18 | FieldSignal tab, Quality Signals list | "FieldSignal reads the complaint records and suggests candidate signals. This one groups nine records on electric steering assist that share one symptom, in different wording." |
| 0:35 | Open the signal: records table, "Why these records were grouped", pair scores | "Every suggestion is explainable. These are the original words, the phrase the dictionary matched, and the score for each pair. It is deterministic: the same file always gives the same groups. It is a suggestion for review, not a confirmed defect." |
| 0:55 | Click **Find previous investigations** | "Have we seen this before? FieldSignal searches Jira and the approved Confluence spaces with my own permissions. It finds the earlier investigation and its 8D report, and says why each one may be relevant. Results with no matching evidence are hidden and counted." |
| 1:20 | Click **Ask Teamwork Graph** under "Who has context?" | "Finding the document is half the answer. Teamwork Graph gives the other half: who reported and worked on that earlier investigation, who contributed to the 8D page, and which teams they are in. These are recorded connections, shown only for work I can already open." |
| 1:45 | Click **Create Jira investigation**, pause on the preview, **Confirm and create** | "One click prepares a Jira investigation. I see exactly what will be written before I confirm. It carries the evidence, the unknowns and a checklist, and it is created as me." |
| 2:05 | Second tab: create a new bug on the board, "Power steering assist cuts out when turning at low speed" | "Now the other direction. A support engineer who has never heard of this signal raises a new bug." |
| 2:15 | Open the new issue: the comment, then the FieldSignal panel | "Seconds later FieldSignal has left one comment: possible related history was found. The comment names nothing, because it cannot know who will read it. The panel then searches again as me, and shows the signal, the earlier investigation and the people with context." |
| 2:40 | Rovo chat, FieldSignal Quality Assistant: "Who has context on this issue?" then "Prepare an investigation plan" | "The same knowledge is available in Rovo. The agent answers from FieldSignal's actions, separates observed facts from retrieval matches, and when I ask it to create the issue it returns a draft and tells me a person creates it." |
| 3:00 | Rovo: "What is the root cause?" | "It will not guess a root cause, a supplier fault or a failure rate. Record volume is not a failure rate, and similar wording is not proof of the same failure." |
| 3:20 | Atlassian Administration > Connected apps > FieldSignal > MCP tools (or a custom agent in Rovo Studio using the tools) | "The seven read-only actions are also an MCP server, so a custom agent in Rovo Studio or an external MCP client can ask for signals, history and context." |
| 3:40 | Data Import: upload a CSV with a bad row; the rejected-row table | "Real data is messy. Imports are validated row by row, duplicates are skipped, and a record with no component is never guessed into a group." |
| 4:00 | Settings and the synthetic banner | "Everything runs on Atlassian. No data leaves the site, no external model is called, and every search uses the viewer's own permissions. Formal CAPA stays in the QMS." |
| 4:12 | Closing card with the install link | "FieldSignal: from scattered complaints to one investigation, with the history and the people already attached." |

## Lines that must not be said
- "FieldSignal found the root cause" or "detects defects". It suggests candidate signals.
- "Failure rate", unless next to "is not shown".
- "AI predicts". Grouping is deterministic; the Rovo agent explains and retrieves.
- Any real manufacturer, supplier or vehicle name.

## How the video is actually produced (14 December 2026)

The video is built by scripts in `video/` (the folder is git-ignored because of the model and recordings):

- `narration.json` is the final narration and caption text. It supersedes the table above where they differ.
- `make_voice.py` generates the voice with Kokoro, an open-source text-to-speech model (Apache-2.0), run locally.
- `mg.html` and `render_mg.mjs` make the three animated sections (opening hook, proof, closing). The page is rendered frame by frame in headless Chrome, so the animation is exact at 30 frames per second, and each line of narration is placed on the moment it describes.
- `cdp.mjs` and `scenes.mjs` drive a dedicated Chrome window through the DevTools protocol and record its frames at 1920x1080, with a pointer drawn in the page. Every app scene is a real interaction with the development site; waits for loading are trimmed and scenes are sped up by at most 1.25x.
- `frame.html` draws the browser window and the chapter list on the left (seven chapters, with a tag where a chapter shows a Forge trigger, the Teamwork Graph API or the Rovo agent). The window is a plain drawing with no browser or operating-system logo, because the rules forbid third-party trademarks.
- `build_final.py` puts each recording inside the browser window, pushes in on the part of the page being described, adds captions under the window, lays the narration under it and joins everything into `video/out/FieldSignal_demo.mp4`.

Order of the final video: opening hook (three customer wordings, then the product) → signals → evidence → history search → Teamwork Graph → create investigation → new work item → comment and panel → Rovo agent → root-cause refusal → proof (audit statistic, public-complaint evaluation) → one-click setup → closing.

The first version (static cards, footage on a plain background) is kept as `video/out/FieldSignal_demo_v1.mp4`.

Scenes recorded on the development site (`one-atlas-isio`, project AUTO), so the app tab shows a "Dev" tag. The Rovo agent cannot be recorded on the production test site, which has no Rovo.

## The 2-minute cut (14 December 2026, current)

The video was cut from 3:15 to 2:09 at the team's request: problem first, a fast demo, then numbers. The 3-minute version is kept as `video/out/FieldSignal_demo_3min.mp4` and is built by `video/build_final_v2.py`.

| Time | Section | What is on screen |
|---|---|---|
| 0:00 | Hook (`mg_hook`) | "Your customers have already told you about your next quality problem." Three complaint wordings, 3 reports / 3 wordings / 1 fault / 0 connections, then the FieldSignal title |
| 0:25 | Why we built it (`mg_why`) | IATF top-ten chart (problem solving 12.16%, next clause 5.62%); the IATF Sanctioned Interpretation on prevention of recurrence; "The evidence exists. It is scattered": complaints, Jira, Confluence, people |
| 0:52 | Demo, eight beats (`d1` to `d8`) | 59 records to 11 signals; the evidence; history search; "reported again after closure"; Teamwork Graph (person, four teams, page owner); create investigation; the work item panel; the Rovo agent declining to guess a root cause |
| 1:43 | Metrics (`mg_metrics`) | Held-out public complaints: 1,128, 43% matched, 49 of 50 sampled matches right (one reviewer); 189 tests, 7 agent actions also offered as MCP tools, 0 services outside Atlassian |
| 2:01 | Close (`mg_close`) | Tagline, technology chips, where the install link is |

The demo beats are slices of two new recordings on development 4.6.0 (`v2_flow`, `v2_panel`) and two earlier ones (`s07_create`, `s11_rootcause`). Loading spinners are cut out; footage plays at up to 1.8 times real speed. The recall retrospective is not in the video because its result is mostly negative and it measures something the app does not claim.

### 16 December 2026: the 8D beats

Two beats were added after `d6` (create investigation), in chapter 4, whose rail now reads "Preview first, then a Jira work item and an 8D draft in Confluence":

- `d6b` (recording `v3_8d`, development 4.13.0): "Draft 8D report", the preview, "Create page in ENGS", the link to the new page. Line: "One more click drafts the 8D. I check the preview, and it is created in Confluence, as me."
- `d6c` (recording `v3_8dpage`): a scroll through the page in Confluence, D0, D1, D4 and D7. Line: "D0 and D2 are filled from the records, with the earlier work, its closure date and the people. Root cause and actions stay with the team."

The video is now 2:25 (`video/out/FieldSignal_demo.mp4`). The metrics card still says 189 tests, the number when it was rendered. The public YouTube video stays the 2:09 version until the new file is uploaded and the link on Devpost is changed.

## The two-voice cut (16 December 2026, current)

Uploaded as https://youtu.be/jzeiOKgWF7g (2:33) and set as the Devpost video. Same scenes and claims as the 2:25 cut, narrated as a short conversation between a Host and a quality Engineer.

- **Script.** `video/gemini_turns.json` (40 lines). The speakers strictly alternate, so every scene change is also a change of speaker; five short Host prompts were added for that ("And the auditors know it?", "What would a busy team miss?", "What's on the page?", "And Rovo?", "And the build itself?"). `video/AI_STUDIO_VOICE_SCRIPT.md` is the same script laid out for the AI Studio speech playground.
- **Voice.** Google Gemini text-to-speech (Gemini 3.8 Flash TTS) in AI Studio, voices Fola (Host, style Friendly) and Rami (Engineer, style Podcast), generated in one take so tone and pace stay the same throughout. The YouTube description says the voices are computer-generated.
- **Placing the voice.** `video/split_gemini.py` transcribes the take locally (faster-whisper, base.en) and matches the script's words to it to find where each line starts; every cut lands in a pause. The pieces follow each other with no gap, so laid end to end they are the take itself, with only a short breath added between sections. A pitch-based fallback exists but misread the Engineer's raised pitch on numbers, so the word match is used.
- **Building.** `video/build_podcast.py` makes every picture segment exactly as long as its piece of voice (animated scenes timed to it, app footage sped up, slowed to at most 0.7 times or trimmed), joins the pictures, and lays the whole voice track over them in one pass with light compression and loudness normalisation. Measured: pictures and voice differ by 0.01 s over 2:33; integrated loudness -13.7 LUFS, true peak -1.3 dBFS.
