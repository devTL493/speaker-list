# Project rules

- Event data (queue_entries, speaking_requests, speaker_timers, speaker_archive, participants, events) is never written directly from the client: every write goes through a database function that checks the participant's session token (host-only or own-row). Why: participants have no sign-in, so table policies cannot tell callers apart and open write policies let anyone tamper with any event.
- Read the session token with `getSessionToken(eventId)` from `src/lib/sessionToken.ts`. Why: one source for the localStorage key; a wrong key silently broke self-removal before.
- Select explicit columns from `participants` (id, event_id, name, gender, role, created_at), never `*`. Why: `passphrase_hash` is not readable through the Data API, so `*` fails with permission denied.
- The app is served from "/" on Lovable hosting and from "/<repository>/" on GitHub Pages (`.github/workflows/deploy-pages.yml` sets `VITE_BASE_PATH`). Build in-app links and share URLs with `appPath`/`appUrl` from `src/lib/basePath.ts`, never a hard-coded leading "/" with `window.location`. Why: absolute paths break under the GitHub Pages subfolder.
