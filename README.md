# Lokal

**A personal workspace that works offline.** Plan a week, pick up a project where you left off, and keep the notes and documents behind each decision in one place.

Lokal runs on Windows and in a browser. Your everyday records stay in your browser profile. You can use the seven built-in areas, create your own, or add fields and pages as you go.

[User guide](docs/guide.md) · [Optional connections](docs/connections.md) · [Windows setup](docs/windows.md) · [Feature specification](REQUIREMENTS.md)

## Run it locally

Install Node.js 22 or later. Node.js 24 is recommended for the full test suite. The browser libraries ship with the project.

```sh
git clone https://github.com/yegea/Lokal.git
cd Lokal
node server.mjs
```

Open [Lokal on this computer](http://127.0.0.1:4173/). No package installation, API key, or cloud account is required for local use. On Windows, you can also double-click `START.cmd` or use `ADD-DESKTOP-SHORTCUT.cmd`.

Use the same address and browser profile each time to see the same records. **If you already use another edition of Lokal**, try this copy in a separate browser profile and on a different port. Set `$env:PORT = '4180'` in PowerShell before starting the server and open `http://127.0.0.1:4180/`.

## A first session

1. Under **Projects**, create a project and add a milestone.
2. In **Project Diary**, record what you did, what got in the way, and the next step.
3. Attach a file or map a decision on an **Idea board**. Add labels to the arrows if you want to remember why you chose a particular path.
4. Return to **Today** next time. Use **Pick up where you left off** to resume the work.

## What you can track

| Area | Examples |
| --- | --- |
| Work & finance | Job applications, employment history, monthly income and expenses, Excel workbooks and Job Radar |
| Projects | Milestones, diary entries, decisions, experiments, reference files and progress photos |
| Courses | Weekly tasks, reading positions, study materials, questions and revision priorities |
| Explore & learn | Timed research sessions, language practice and skill journals |
| Fitness & health | Weight, calorie ranges, activity, training plans, observations and weekly reports |
| Documents | Coloured folders, favourites, tags, previews and search inside supported files |
| Calendar | Events, recurring birthdays, reminders, shopping lists and tasks |

**Idea boards** also work independently. **Ask Lokal** helps you find existing records and revisit the decisions behind them.

## Where the data lives

| Feature | How it works |
| --- | --- |
| Everyday records | IndexedDB in the current browser profile. Clearing site data can remove them. |
| Windows recovery | The local service maintains verified copies under `.local/user-data/`. Keep a separate backup on another device. |
| Personal documents | A password gates access within Lokal. Local databases, downloads and ordinary exports remain readable on disk. |
| Moving between devices | **My devices** creates a password-protected `.lokal` file with record text and selected attachments. Transfer and merge it manually. |
| Shared spaces | An optional private deployment stores selected shared entries and uploads online. Set up authentication and permissions separately. |

The repository contains application code, tests and documentation. Private project material, sign-in details, personal workbooks, release keys, backups and installer archives stay outside Git. **This edition has no preconfigured external workspace.** Installing it does not connect you to someone else's data.

## Optional features

- [iPhone and sharing](docs/guide.md) require your own HTTPS deployment. A closed web app cannot guarantee scheduled iPhone notifications. Use the calendar export for reminders.
- [Mail and calendar connections](docs/connections.md) require separate authorization. Lokal can prepare replies for review. It does not send them.
- [Job Radar](docs/guide.md#job-radar) uses an available local Codex session to look for openings. It never submits applications.
- [Fire reports](docs/fire.md) let a separately configured assistant deliver selected mail updates to the Windows app.
- [Windows updates](docs/releases.md) use signed packages. A GitHub push alone does not install a new version on another computer.

## Development

```sh
node scripts/check.mjs
node --test tests/*.test.mjs
node scripts/browser-smoke.mjs
```

The browser test launches an isolated Chrome profile. Set `CHROME_PATH` if Chrome is installed somewhere else. A clean checkout skips the optional test for a private project bundle. The other tests use sample data. After editing cached application assets, run `node scripts/version.mjs` to regenerate the offline cache identifier.

The interface and guides are in English. Multilingual input, existing record values and localized search terms are supported. PDF.js and Microsoft MSAL retain their notices and license files under [vendor](vendor/).
