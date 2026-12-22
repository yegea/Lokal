# Using Lokal

## Save and resume

The **Today** page collects reminders and recent work. The buttons next to search move backward and forward within the current window. Save supported edits with **Save** or **Ctrl+S**. The status shows whether browser storage and the Windows recovery copy both succeeded.

For a new project, use **Project Diary** to leave a dated account of the session and a next step. Add milestones, decisions, alternatives, experiments and photographs as needed. You can upload a photo taken with another app. Direct webcam capture is outside this version.

In **Idea boards**, select a node to highlight the path that led to it. **Child node** adds a branch. **Fold / unfold** hides or reveals a branch. Use **Arrange** to tidy up connections, then zoom or pan to the area you need.

In **Courses**, completing a task and understanding its subject are tracked separately. Use these markers when reviewing your notes.

| Marker | Meaning |
| --- | --- |
| `!!` | Very important |
| `!` | Important |
| `?` | I still have a question |
| `??` | I did not understand this |
| `!?` | I skipped this and will return to it |

## Lock settings

You can open Today, personal projects and ordinary sections directly. **Documents** asks for your personal Lokal password on each visit. Moving between its folders keeps the current session open. An attachment follows the access rules of its project, even when it also appears in the document index.

- On your first protected action, set a password of at least 10 characters and store it safely. There is no in-app password reset. The Windows installation and the hosted account use separate credentials.
- In **Settings & data → Automatic lock**, choose 5, 15, 30 or 60 minutes, or **Off**. The default is 15 minutes. Each device and account has its own setting. Leaving a protected area always locks it again.
- After inactivity, enter the password to resume the open editor or select **Leave protected area** to return home. Save unfinished work before leaving.
- In search and Trash, **Include locked items** temporarily reveals protected documents after verification. Backups and device exports that include them also require verification.
- In shared projects and document spaces, the owner can select **Require a personal Lokal password** at creation or later under **Manage access**. New spaces start with this option off. Existing projects and document spaces created before this setting keep their lock. Each member enters their own online Lokal password.

The lock controls access inside the app. It does not encrypt the database, Windows recovery files or previously downloaded copies. Use a separate Windows account and browser profile for each person.

## Documents and backups

Use **Documents** to make folders, set their colours, star files, and search names, tags and readable content. Text files, Markdown, CSV, JSON, DOCX and text-based PDFs support extraction. Scans, password-protected documents and unsupported formats may be stored without searchable text. Automatic extraction is limited to 30 MB per file.

Trash supports restoration for 30 days. Permanent deletion clears managed content and retains deletion identifiers to prevent an old import from recreating it. External copies remain independent.

Use **Settings & data → Windows backup → Restore from computer** to review another local copy. The local service keeps an earlier verified copy and rejects incomplete or stale replacements. Startup recovery loads ordinary records first, then protected content after you unlock it. The recovery request limit is 256 MB. If the Windows step fails, check the browser save status before leaving.

**Keep an independent full backup.** Clearing browser data or losing the drive can remove local information. A full export may contain private messages, document text, files, history and workbooks. Store it privately.

## Work and finances

Record who submitted an application, when it was sent, its status and what to do next. Track employment, salary and deductions separately. Review monthly income and spending by category and currency.

On Windows, add an Excel workbook once and use **Open in Excel** to edit that same copy. If it is already open, Lokal tries to activate the existing window. If Excel reports a lock and the session cannot be reached, return to Excel and check for unsaved work. **Download a copy** creates an independent file. Editing Excel does not automatically create individual Lokal transactions. Full backups can include workbooks when the local service is available.

## Job Radar

Go to **Work & finance → Job Radar → New profile**. Name the profile and begin with a job type, skill, interest or company. Blank preferences carry no penalty. Multiple job types or companies are alternatives.

1. In **Job preferences**, choose roles and working arrangements. Add a city and optional radius. Verify the commute from the listing.
2. In **Skills & interests**, press Enter or **Add** after each skill. You can paste comma-separated or multiline lists. Review spelling suggestions before accepting them. **Import CV** looks for terms in readable PDF, DOCX or TXT files locally. It does not retain the full text or file. Scanned pages require separate text extraction. Review the results and remove irrelevant entries.
3. In **Review & save**, choose at least one source or add a public HTTPS address. **Save profile** stores the criteria. Closing the editor keeps the draft on this device. **Discard draft** removes just the draft.

**Required** marks unverified requirements for review. **Preferred** increases the match score. **Interested** records topics you want to explore. **Exclude** moves unwanted matches into a separate group.

Use **Search now** for a single search. The daily option includes this profile when an external scheduler runs `node scripts/radar.mjs daily` on this computer at 18:00 Europe/Berlin. Configure that schedule separately. The PC must be awake and online with an available Codex session. No enabled profile means no search. A daily run avoids duplicating the same profile revision for the same day.

Open Lokal or select **Refresh reports** to see results. Check **Why this match?** and **Sources & coverage** for evidence and inaccessible sources. Login-only listings may be missing. The search uses the profile and source links. It does not send applications or email. The [Fire inbox workflow](fire.md) is independent.

## iPhone and device transfers

The Windows loopback address works only on the same computer. Set up your own [private HTTPS deployment](connections.md#hosted-workspace) first.

1. Open that address in Safari and sign in with an invited account.
2. Choose **Share → Add to Home Screen**. Enable **Open as Web App** when offered, then tap **Add**.
3. Open the new icon online once. On a personal phone, enable **My devices → Allow offline access on my personal device** if desired. Unlock Documents online once before using it offline. Shared spaces require connectivity.
4. Use **My devices → Add documents** or **Documents**. A new browser profile begins with an empty workspace.

To move records, pin the desired attachments in **Documents** and review **My devices → Check selected files**. Choose **Export encrypted file**, set a passphrase of at least 12 characters and download the file. On the other device choose **Import & review**, select the `.lokal` file, enter the passphrase, check the counts and choose **Merge**. Review conflicts in **Settings & data**. Reverse the process to bring edits back.

The file includes personal record text, notes, mail entries and Trash, even if you select no attachments. Only selected attachment bodies travel. Windows workbooks, device settings, revision history and permanent deletions stay on the original device. There is no automatic phone-to-PC synchronization.

## Shared spaces

First grant the person access to your private site. Then assign their email and role under **Shared spaces → Manage access**. Entering an email does not send an invitation. **All invited Lokal members** includes future site members.

| Role | Permissions |
| --- | --- |
| Viewer | Read and download |
| Contributor | Also add entries and upload files where supported |
| Editor | Also edit entries and complete tasks |
| Owner | Also remove entries and manage access |

Under **Projects → Share project**, select milestones, tasks and diary entries for a shared copy. Check notes and next steps before continuing. Add attachments separately. If the browser blocks direct transfer, use **Shared spaces → Open project draft** on your own deployment. Treat the unencrypted draft as private. Track joint progress in the shared copy. The original remains local and the copies evolve separately.

Use **New space** for a project, document collection, calendar, shopping list or task list. In a shared document collection, create a coloured folder, select it and choose **Upload files**. Select the folder again to see all files. The maximum shared file size is 24 MB. Use **Refresh** to see recent changes. If someone edited the same version, preserve your text, refresh and reconcile the edits. Removing access cannot retrieve earlier downloads.

## Calendar and fitness

Tasks with dates appear on the calendar. Birthdays repeat yearly. Default reminders are 14 and 1 day before birthdays, 7, 3 and 1 day before other dated work, and 1 day before public holidays in North Rhine-Westphalia, Germany. Timed calendar exports use Europe/Berlin. Check reminders in the receiving calendar.

Fitness tracks intake as a range and records extra cardio separately. Weekly reports identify missing days and open-ended intervals. Use the week, month, six-month and year views to compare weight, activity and logged intake. These are estimates based on your entries.
