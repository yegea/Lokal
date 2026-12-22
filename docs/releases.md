# Building Windows releases

A source checkout, a portable ZIP and a signed installer serve different purposes. All commands below run from a clean checkout in PowerShell. Use your own Windows x64 publishing account. Keep signing material and private deployments out of source control.

## Prepare a release

1. Set the same version in `package.json` and `src/features.js`. Increase it for each new signed build. Check the offline asset list in `sw.js` and the release file lists in `scripts/publish-windows.mjs` and `scripts/windows-updates.mjs`.
2. Prepare `.local/runtime/node.exe` and the matching `docs/licenses/Node-v<version>-LICENSE.txt`. The repository includes the notice for Node.js 24.22.1. Use that exact runtime or supply the matching distribution notice.
3. Run the checks below. Chrome tests use temporary profiles. Ensure the test ports are free. The Windows update test generates a disposable signing identity and simulates a local update folder.

```powershell
node scripts/version.mjs
node scripts/check.mjs
node --test tests/*.test.mjs
node scripts/browser-smoke.mjs
node scripts/windows-smoke.mjs
```

Inspect the release contents before distributing them. Check for local addresses, user files, backups, account details and keys. Include third-party notices. A private deployment address configured in code will be visible to recipients.

## Portable build

Run `.\scripts\Package-Windows.ps1` for a standalone archive. It writes `outputs\Lokal-Windows.zip` and includes a manifest called `CONTENTS.json`. This edition does not follow a signed update folder.

## First signed installer

Run `.\scripts\Package-Family.ps1 -InitializePublisher` once on a new publisher machine. This creates a signing identity, prepares the signed update and builds `outputs\Lokal-Family-Windows-<version>.zip`.

The private signing key is protected for the current Windows user under `.local/windows-publisher`. Never distribute that directory. The installer contains the public verification key. Losing the signing identity means existing installations need a newly trusted installer before they can accept a different publisher.

Keep installer delivery separate from the update folder. Allow recipients to read the update file and restrict write access to the publisher. See [Windows setup](windows.md) for the installation steps.

## Later updates

Run `node scripts/publish-windows.mjs` using the original publisher account. Inspect `outputs/windows/<version>/Lokal-Windows.update`. A different build with an already used version number is rejected.

Replace the existing update file in the private synchronized folder. Alternatively, pass `--sync-folder "C:\Path\To\Updates"` to the publishing script to write the verified file into an existing local folder. Check the file name and sharing settings after synchronization.

A GitHub commit does not update installed copies. The signed update contains the application files. Changes to the launcher, runtime or installer can require a new installer built with `.\scripts\Package-Family.ps1` using the same identity.
