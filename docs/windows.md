# Lokal on Windows

Choose the instructions that match the files you received. Use one installation per Windows account. Each person should use their own Windows login and browser profile.

## Source checkout or portable copy

1. Keep the entire folder in a stable, writable location. If you downloaded a ZIP archive, extract it first.
2. Install Node.js 22 or later if the folder does not include a runtime. Node.js 24 is recommended.
3. Double-click `START.cmd` to start the local service. You can also run `node server.mjs` and open `http://127.0.0.1:4173/`.
4. To add a desktop shortcut, run `ADD-DESKTOP-SHORTCUT.cmd`. This starts the service when needed and opens an Edge app window if Edge is available. If another shortcut named Lokal exists, keep the old shortcut until you know which installation it opens.

The launcher looks for a working Node runtime and caches a checked copy under `.local/runtime`. Startup errors are recorded in `.local/launcher-error.log`. Run `Start-Lokal.ps1` with `-NoBrowser` to start just the local service.

## Signed installer

If the extracted folder contains `INSTALL.cmd`, the publisher has included the runtime, a signed base version and a verification key. Use a package received directly from a trusted publisher.

1. Extract the complete archive. Run `INSTALL.cmd` as the intended Windows user. The installer uses `%LOCALAPPDATA%\Lokal-Family` and creates a desktop shortcut.
2. If you have an update folder, make `Lokal-Windows.update` available offline in the local Google Drive or OneDrive folder. When prompted, select that file. Cancel to continue without automatic updates.
3. Launch Lokal from the desktop shortcut. To connect or change the file later, run `UPDATE-SOURCE.cmd` from the installer folder.
4. Save your work and close all Lokal windows before reopening to use a new verified release. If a candidate fails verification, keep the working installation and check folder synchronization.

Share only the installer and the signed update file. The update folder distributes software. Each person keeps their own records. For joint work, use the separate shared spaces feature on a private deployment.

## Before moving or updating

- Export a full backup from **Settings & data** and keep it somewhere private. Check that the files and workbooks you need are included.
- Use the same Windows account, browser profile, address and port to reopen your current workspace. A different profile or port can look empty.
- If records seem to be missing, check the original profile before adding data. Review **Settings & data → Windows backup → Restore from computer**. Avoid overwriting an existing copy with an empty workspace.
- Keep the `.local` directory private. It can hold recovery files, workbooks, credentials, mail reports and logs. A fresh installation does not import these automatically.
- If Excel reports a locked workbook, finish editing in its original Excel window and save it before trying again. Do not remove Excel lock files while working.

The personal password controls protected areas inside Lokal. It does not encrypt the Windows directory or downloaded copies.
