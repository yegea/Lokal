# Optional connections

Lokal starts with local storage and no connected accounts. Use **Settings & data** to choose the services you need. Start with a separate browser profile and sample records when testing a connection.

## Gmail and Google Calendar

Create a web client in your own Google Cloud project. Register the exact origin you open in the browser, including its scheme and port. Enable the APIs you plan to use and configure consent and test accounts for your project. Enter the public client ID in Lokal.

- A Gmail scan requests `gmail.readonly`. Run it while the app is open. Check proposed changes against the source before applying them.
- Calendar export requests `calendar.events` separately. Confirm the destination account and entries before exporting. You can also download an ICS file to use without connecting a Google account.

## Outlook

Configure a single-page application in Microsoft Entra. Register the redirect URI at `/assets/auth.html` on the same origin as Lokal, for example `http://localhost:4173/assets/auth.html`. Enter the client ID and sign in when prompted. The bundled Microsoft library requests `Mail.Read` and keeps the sign-in cache in memory.

Use the same address each time. Switching between `localhost` and `127.0.0.1` changes the browser storage area. Never enter an OAuth client secret into the app. Imported mail records remain in your workspace after you disconnect.

## AI on Windows

Lokal offers two connection modes. Ordinary records, search and backups work with both disconnected.

| Mode | Setup | What to expect |
| --- | --- | --- |
| ChatGPT through Codex | Install Codex and sign in using ChatGPT on this computer. Check the connection in Settings. | Each request starts a separate task with the selected content. Usage limits apply. A failed subscription request stops without switching to API billing. |
| OpenAI API | Select API mode. Configure `OPENAI_API_KEY` in the environment of the local service or in the ignored `.env.local` in the project root. Restart the service after changes. | API use can incur separate charges. The Windows service keeps its configured key out of the browser. |

Checking the local connection reads configuration and login status. Running a feature sends the selected text and any supplied images to the chosen provider. For news research, the subscription integration checks for a search event and cited links before accepting a report. Review the sources. A report can miss relevant items.

Keep credentials out of Git, screenshots, release archives and public frontend files. Avoid entering keys on shared devices. The hosted app has no direct access to a Windows Codex session.

## Hosted workspace

This is an optional deployment for your own invited users. A GitHub repository does not run the shared backend. Keep the Windows service on loopback. A static copy alone cannot provide authenticated spaces or the Windows services.

1. Prepare a **private** compatible HTTPS site with authenticated access, a database bound as `DB` and object storage bound as `BUCKET`. The backend assumes a trusted platform supplies `oai-authenticated-user-id` and `oai-authenticated-user-email` after sign-in. The platform must discard client-provided copies of those headers. Do not expose the worker directly.
2. Keep the hosting project configuration under `.local/site/.openai/hosting.json` with your own `project_id`. Use a dedicated staging directory. The staging script rewrites the config with the project ID and storage bindings.
3. Run `node scripts/stage-mobile.mjs` from the repository root. Inspect `.local/site/public`. Build by running `node build.mjs` **inside** `.local/site`. Review and apply the SQL migrations from `hosting/drizzle` in order through your hosting environment. Back up existing deployments before migrations.
4. Publish the resulting server bundle through your hosting environment. Keep site membership restricted. Test with sample users before storing real files. Configure access to individual spaces inside Lokal as a separate step.
5. The app recognizes its own HTTPS origin on supported `*.chatgpt.site` deployments. For a direct link from Windows, set `configuredSite` in a **private build** of `src/account.js` to your trusted HTTPS origin without a trailing slash. Rebuild the offline cache with `node scripts/version.mjs`. Keep the edited file outside your public commits. With the default empty value, you can still transfer drafts and encrypted device exports manually.

Use `node scripts/shared-smoke.mjs` after the staged build to test with mock accounts and storage. This check neither deploys a site nor grants anyone access.

See [Using Lokal](guide.md) for device transfers and role permissions, and [Fire reports](fire.md) for the separate assistant workflow.
