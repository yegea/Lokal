# Lokal feature specification

The public edition starts with an empty workspace. The following requirements describe the behavior to preserve when extending Lokal. See [the user guide](docs/guide.md) for workflows and [optional connections](docs/connections.md) for integration prerequisites.

## Shared foundation

- Offer seven built-in areas, a daily overview, search, navigation history and a contextual add action. Allow custom top-level areas, nested pages, fields, quick notes, attachments and idea boards.
- Keep the interface in English. Accept multilingual content, preserve previous field values and search legacy records without rewriting their text.
- Store edits locally and preserve original dates, attachments, explicit corrections and cleared fields. Show a meaningful save result. Distinguish browser storage from the Windows recovery copy.
- Support offline use after initial loading. Allow manual encrypted transfers of records and selected attachments between devices. Resolve conflicts explicitly and prevent duplicate imports. Keep a separate full backup path.
- Retain recoverable deletions for 30 days. Permanent deletion must prevent old imports from recreating deleted records. External copies remain independent.

## Work and finance

Keep applications, current work, internships, work history, pay and deductions together. Track who applied, where, when, the current status and the next step. Review mail evidence before applying changes. A receipt confirmation does not imply a job offer.

Job Radar profiles accept editable tags, spelling suggestions, optional CV extraction and configurable sources. Ignore blank preferences. Flag uncertain required skills for review. Explain results and source coverage. Job searches and reply drafts stop before submission.

Separate wages, additional income, transfers and expenses. Calculate in minor currency units, group by currency and compare monthly totals. Reopen a registered Excel workbook without losing external edits or starting duplicate editing sessions.

## Projects and idea boards

Projects have their own workspace with milestones, an editable plan, progress photos, references and a dated diary. Capture decisions, alternatives, outcomes and next steps. Keep earlier work accessible when the plan changes. Preserve manual corrections on optional source refreshes. Require evidence for live research summaries.

Allow standalone boards and boards linked to other areas. Provide movable nodes, directed links, optional labels, zoom, panning, undo, branch folding and path tracing. Handle cycles safely. Let users review a derived project draft before creation.

## Courses

Keep semester week, topic progress, study position, materials, questions and notes together. A suggested outline from a readable script remains editable. Completing a task updates progress while retaining its importance and understanding markers. Support quick notes and reminders at the point of study.

## Explore and learn

Offer random or selected subjects, difficulty and language, a timer and dated research notes. Preserve interrupted sessions and feedback. Keep a separate skill journal for practice, progress and the next exercise. Translation and model feedback require an available connection.

## Fitness and health

Track optional weight, an intake interval, base expenditure and extra cardio with minimal required input. Add cardio once to the base expenditure. For a closed intake interval, the deficit ranges from expenditure minus maximum intake to expenditure minus minimum intake. Keep unknown bounds and missing days explicit.

Preserve program changes, dated photos, observations and optional sleep or nutrition notes. Review suggested workouts before saving a photo import. Provide weekly reports and comparisons across weekly, monthly, six-month and yearly periods.

## Documents

Store file content with its metadata. Support nested coloured folders, favourites, tags, names, readable text and phrase search. Show where a match was found. Keep unsupported files even when extraction or preview is unavailable. Transfer full attachments to a second device only when selected.

## Calendar

Display events, deadlines, recurring birthdays, public holidays in North Rhine-Westphalia, shopping lists and tasks. A dated task links to its calendar representation. List entries cycle through pending, complete, partial and cancelled states.

Use Berlin time for timed entries. Default alerts occur 14 and 1 day before birthdays, 7, 3 and 1 day before ordinary dated items, and 1 day before holidays. Reading one alert leaves later alerts intact. Support calendar export for external notifications.

## Access and distribution

- Keep personal records separate. Documents requires a personal password on each visit. Project attachments follow their parent project. Ordinary personal projects stay accessible without a password.
- Let each user choose the idle timeout for protected areas. The default is 15 minutes. Leaving a protected area closes access. The in-app lock does not encrypt local storage.
- Hosted spaces require authenticated membership. Owners choose the audience, member roles and whether to require each member's own password. Check access on the server for reads, edits and downloads. Reject stale shared edits.
- Windows release packages must contain only application files and their required notices. Verify signed updates before use. Preserve existing records and active sessions if an update fails. Keep private deployment settings, user files and signing keys outside public source control.
