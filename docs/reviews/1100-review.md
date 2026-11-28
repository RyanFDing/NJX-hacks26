FOR THE MAIN SESSION: read this and fix the BLOCKER and MAJOR findings.

# Relay review 1100: security and privacy

Relay session, slot 1100, run at 11:05 to 11:30 PST on 2026-11-28 against `finish` at `ddcab85`. The main session was alive (last commit 37 minutes old), so this is a review only. No other file was changed.

**Totals: 0 blocker, 3 major, 4 minor.**

## What I ran

- `npm ci`, `npm run typecheck` (clean), `npx vitest run`: **216 / 216 passing**.
- A probe script (kept outside the repo) that builds the real app with `createApp` / `createServer_`: two people, a family code for person A, a session cookie, then every route below, plus 21 real WebSocket connections to `/media-stream`.
- A deletion test on a real SQLite file: 50 calls with a marker string in the transcript, then `deleteRecipientData`, a checkpoint and `db.backup()`, then a byte search of both files. I ran it once as the code is and once with `PRAGMA secure_delete = ON`.
- A search of the working tree and the full git history (all branches) for API keys, Twilio SIDs and tokens, `.env` / `.db` files, real phone numbers and email addresses.

## What held up (checked by running it)

- Nobody signed in gets anything: `GET /api/recipients` returns 401.
- One person cannot read another's data: a family session asking for person B's calls or `delete-data` gets 404.
- A forged Twilio webhook (no signature) gets 403. A cross-site write with a foreign `Origin` gets 403.
- The session key is random and stored in the DB. Family sessions end when their code changes. Bearer and login failures share one lockout. Family codes are 80 unbiased bits.
- Responses never include the ntfy token, the family code hash or the raw score (tested). Log lines mask caller numbers. No transcript or name is logged.
- **No secrets and no real personal data in the repo or its history.** Every `sk-`, `AC` and `TWILIO_AUTH_TOKEN` hit is a placeholder (`sk-...`, `sk-ci`, `your_auth_token`). Every phone number is 555 or a test number. No `.env` or `.db` file was ever committed. Sample people (Margaret, Dana) are fictional.

## MAJOR

### M1. "Permanently deletes" is not true: deleted transcripts stay readable in the database file and in every backup made afterwards

- **Where:** `src/db.ts:20-22` (`initDb` never sets `secure_delete`), `src/db.ts:276-292` (`deleteRecipientData`, `deleteRecipient`), `src/db.ts:447-460` (retention sweep). The claims are in `public/app.js:927` ("This permanently deletes ... every call and transcript ... This cannot be undone."), `public/app.js:937`, `public/app.js:817` ("After this long, calls and voice messages are deleted."), `site/index.html:117` and `launch/QA.md:39`. Related: `fly.toml:27` (`snapshot_retention = 14`) and `GET /api/backup` (`src/api.ts:139`).
- **What a person would see:** Dana presses "Delete everything GuardLine has kept about Mom" and sees "Deleted 50 calls". Then she presses "Download a copy" in Settings, or anyone later gets the volume or a snapshot. **All 50 transcripts are still in that file.** In my test the marker string appeared 58 times in `x.db` and 58 times in the backup made *after* the delete. SQLite only marks the pages as free. The retention sweep has the same problem, so "after 30 days, calls are deleted" is also not true at the byte level. Separately, Fly keeps daily volume snapshots for 14 days. Those snapshots still hold everything, even after the fix below.
- **Smallest fix:**
  1. In `initDb`, add `db.pragma('secure_delete = ON');` next to `foreign_keys`. With this on, the same test found **0** copies in both the file and the backup.
  2. After `deleteRecipientData`, `deleteRecipient` and a sweep that deleted rows, run `db.pragma('wal_checkpoint(TRUNCATE)')`, so old frames do not stay in `guardline.db-wal`.
  3. Add a test that writes a marker, deletes, backs up to a temp file and asserts the marker is gone.
  4. Make the dialog at `public/app.js:927` say what is still left. For example: "Copies stay in the server's automatic daily backups for up to 14 days, and in any backup file you downloaded. Twilio keeps its own call log (numbers and times)." The README already says the Twilio part. The dialog, which is the place a person decides, does not.

### M2. A family code can wipe her history and add numbers that skip screening

- **Where:** `src/api.ts:286` (`POST /recipients/:rid/delete-data` has no `requireAdmin`), `src/api.ts:357` (`POST .../contacts`), `src/api.ts:367` (`DELETE .../contacts/:id`), `src/api.ts:239-243` (`retention_days` is open to family sessions).
- **What a person would see:** I signed in with person A's family code and ran each call below:
  - `POST contacts {Bank, +1555...}` returned 201. That number now rings her directly, with no screening, no transcript and no alert.
  - `DELETE` on the **emergency** contact returned 200.
  - `PATCH retention_days: 1` returned 200.
  - `delete-data` returned 200 and removed every call and saved number.

  A family code is the thing you hand to a sibling, an in-law or a carer. Relatives are a common source of elder financial abuse (your own SECURITY-REVIEW M2 says so). With these calls, one code holder can let an accomplice's number straight through and then erase the record of it. The person who set GuardLine up gets no push for any of it. The dashboard never says a family code can do this. `public/app.js:358` only says "Other family members use the family code they were given."
- **Smallest fix:** Add `requireAdmin` to `delete-data`, to `DELETE contacts/:id`, and to `POST contacts` when `kind === 'emergency'`. Move `retention_days` inside the `if (admin)` block in PATCH. If family members should still be able to save a trusted number, keep that, but push the admin's topic ("A family member saved a number that now skips screening") and write the saver into the record. Add one test per route that the family session gets 403.

### M3. One stranger can switch screening off for every person on the install, with no alert

- **Where:** `src/ws-handler.ts:47-55` (`MAX_UNSTARTED = 20` is one global count for every client), and `:69` (each idle socket is held 5 s). This came in with the fix for SECURITY-REVIEW L3.
- **What a person would see:** I opened 20 WebSocket connections to `/media-stream` from one address and sent nothing. The 21st connection, which a real Twilio stream would be, was **closed at once**. Twilio then falls through to `fallbackDial` (`src/twiml.ts:58-59`), so every call rings her unscreened. No `CallFlow` exists, so the call is not logged and no "screening is not working" push is sent. To keep this up, a script only has to reconnect every 5 seconds. The precondition is knowing the server address. That address is in the `Click` header of every ntfy push (`src/index.ts:47`), and Fly addresses are often easy to guess.
- **Smallest fix:** Reject the upgrade unless Twilio signed it. Use `WebSocketServer({ verifyClient })` with `twilio.validateRequest(authToken, req.headers['x-twilio-signature'], publicWsUrl, {})`. Twilio signs the Media Streams handshake; check the current Twilio docs page for the exact URL it signs (`wss://` vs `https://`). If that cannot be confirmed today, a smaller fix is to cap unstarted sockets **per IP** (for example 3) and keep the global cap as a backstop. A flood from one address then cannot crowd out Twilio's.

## MINOR

### m1. The admin can widen "who sees every call" without her key press

- **Where:** `src/api.ts:204-206`. Changing `real_number` resets `consent_at` and `live_at`, but not `visibility`.
- **What happens:** The admin sets her real number to their own phone and uses "Ask on the phone". They press 1 themselves, which sets `visibility: 'all'` (`src/twilio.ts:215-217`). They put her number back and go live with `without_consent: true`. Visibility stays `all`. The code comment at `src/api.ts:216` says only her key press can widen it.
- **Fix:** When `real_number` changes, also set `visibility: 'concerns'` and `visibility_declined_at: null`. Add a one-line test.

### m2. Changing the ntfy server sends the old access token to the new server

- **Where:** `src/api.ts:210-214`. `ntfy_server` can change while `ntfy_token` stays. `src/alerts.ts:85` then sends it as `Bearer` to the new host.
- **Fix:** If `ntfy_server` changes and no new `ntfy_token` is in the same request, set `ntfy_token = null`.

### m3. The "no name in pushes" promise depends on the label

- **Where:** `src/alerts.ts:1-3` says texts never contain a name, but every message uses `r.label` (`:23`, `:40`), which is free text up to 30 characters (`src/api.ts:164`). A family that types "Margaret" sends her first name to a public ntfy topic.
- **Fix:** Put a hint under the label field: "A word like Mom or Dad. It appears in alerts, so not her name." Or use a fixed word in the push text.

### m4. Every push tells topic readers where the server is

- **Where:** `src/index.ts:47` and `src/index.ts:141` (`Click: ${publicBaseUrl}/`).
- **What happens:** The topic name is random, so this is low risk on its own. But it hands out the one fact M3 needs. Once M3 is fixed this matters little. Until then, consider leaving out `Click` when no `ntfy_token` is set.
