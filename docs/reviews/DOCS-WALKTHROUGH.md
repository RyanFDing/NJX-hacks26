Docs walkthrough: 13 findings (0 blocker, 5 major, 8 minor)

Reviewer role: a technical adult child setting GuardLine up from the docs only (branch `finish`, 2026-11-28).

## What was run, and what was not

- `npm ci`: OK. `npm run build`: OK. `npm run typecheck`: OK. `npm run build:site`: OK, and it leaves the working tree clean.
- `npm run doctor` with no settings: prints a clear `FAIL Settings: Missing required environment variables ...`. With a fake env it ran all checks and gave plain-language output (see finding 8). **Disclosure:** the doctor always tries Twilio and OpenAI. In this sandbox I ran it once with a fake Account SID; it reported "Twilio did not answer" and "could not reach OpenAI", so the network blocked it. I did not repeat it.
- Server started with a fake env on port 3111: `/health` answers `{"status":"ok","version":"1.0.0"}`, `/api/login` works, and the login page renders in Playwright at 390px wide. Signing in with the admin secret lands on "People you protect". Setup pages 1 to 4 render with titles and "Step n of 9". Steps 5 to 9 need a saved person, so they redirect to "People you protect" (expected). I read their code instead. No console errors on pages 1 to 4.
- `docker build`: **not run.** The docker CLI exists but there is no daemon (`/var/run/docker.sock` is missing). I read the Dockerfile and entrypoint instead: `tsconfig.build.json` includes only `src/`, the Dockerfile copies `src`, `tsconfig*.json`, `public` and `package.json`, and `.dockerignore` excludes `site` and `docs`. I found nothing wrong. `flyctl` is not installed, so `scripts/deploy-fly.sh` was read, not run.
- Checked and fine: every env var in `.env.example` and its default match `src/config.ts` (`REALTIME_MODEL`, `REALTIME_VOICE`, `TRANSCRIBE_MODEL`, `SCREENER_MODEL`, `REALTIME_API`, `DB_PATH`, `PORT`, `TRUST_PROXY`); `PORT=8080`, `DB_PATH` and `TRUST_PROXY` in `fly.toml` match the Dockerfile; the 8 s screener timeout and 75 s deadline exist (`src/core/decision.ts:13,15`); `ADMIN_SECRET` of at least 12 characters is enforced (`src/config.ts:311`); `npm run deploy:fly` and `npm run doctor` exist; the retention default is 30 days and the options 7, 30, 90 and 365 match; the weekly summary default is on; presets `clear`, `warn_more` and `never_stop` match `GET /api/presets`; the Settings "Server check" card exists; the consent call (1 yes turns screening on, 2 no, 3 repeat) matches `src/twilio.ts:171`; the COSTS arithmetic checks out; the README cost range matches the step 1 screen.

## Major

### 1. README step names do not match the dashboard (README.md:60-68)

Says: the 9 steps are "Talk to her first", "Who you are protecting", "Her GuardLine number", "Numbers that always ring through", "With her beside you ...", "Done".

True: `public/app.js:1029` `STEP_TITLES` is "What it costs", "Talk to them first", "Who we are protecting", "The GuardLine number", "How calls reach GuardLine", "People who always get through", "Alerts", "Test call", "Setup finished". Step 8's heading is set at runtime (`public/app.js:1403`) to "Ask Mom and turn it on" (the person's label), not "Test call".

Replace README.md:60-68 with:

```
1. What it costs.
2. Talk to them first (three sentences to say, and their choice of what you see).
3. Who we are protecting: her first name, a word for alerts like "Mom", her real number, your first name.
4. The GuardLine number: paste the Twilio number and press "Connect this number", then press "Make sure calls reach Mom if GuardLine stops working" to set up a Twilio-hosted backup that rings her if your server is ever down (or follow the shown manual steps). The dashboard warns until the backup is set.
5. How calls reach GuardLine: pick her carrier for the forwarding code, save the GuardLine number in her contacts as "GuardLine call", and set the phone to silence unsaved numbers.
6. People who always get through: the pharmacy, the doctor's office, her closest people, and hospital/emergency numbers.
7. Alerts: install ntfy, subscribe to her (random) topic, send a test; optionally pick how strict GuardLine is.
8. "Ask Mom and turn it on": with her beside you, press "Call Mom now"; GuardLine rings her and asks; she presses 1 and her number goes live. Then make a test call to her real number from a phone she has not saved.
9. Setup finished: a printable card for her fridge with how to turn it off.
```

Note: the README text puts "save the number as GuardLine call" after the silence setting. The dashboard (`public/app.js:1259`) says to save the contact FIRST, so calls GuardLine puts through get past the silence setting. The replacement uses the dashboard order.

### 2. README says clean calls "keep no details", but the number is stored (README.md:25)

Says: "calls that went through cleanly keep no details".

True: with visibility "concerns", the dashboard and API hide details (`src/api.ts:53-75`, `publicCall`). The server still stores `caller_number`, `confidence_score` and `risk_reasoning` for put-through calls (`src/call-flow.ts:251-267` nulls only name, purpose and transcript). Saved-number calls store `caller_number` and a reason (`src/twilio.ts:67-72`). Those rows are in the downloaded backup and last until retention or delete-all removes them. A parent who is told "keep no details" would be misled about what the backup file holds.

Replace in README.md:25: "calls that went through cleanly keep no details." with "calls that went through cleanly are shown to you without a name, number or what was said (GuardLine keeps only the caller's number and a one-line reason on the server until the history is deleted, 30 days by default, and they are in the backup file)."

Same wording is worth fixing in the dashboard step 2 and Settings text (`public/app.js:1093`: "listed without a number or name" is accurate for the screen; add "on the server" if they are rewritten).

### 3. The dev commands in README need Playwright, which is not installed (README.md:112-122)

Says: `npm ci` then `npm run check:site` and `node scripts/check-dashboard.mjs`.

True: `package.json` has no `playwright` dependency, and `scripts/check-site.mjs:12` and `scripts/check-dashboard.mjs:13` do `require('playwright')`. On a clean `npm ci` this fails with `Cannot find module 'playwright'` (confirmed with `NODE_PATH` unset). `docs/STARTER.md:145` says "needs Playwright + Chromium" for the dashboard check only, and `check:site` (`STARTER.md:144`) has no warning at all.

Replace README.md:119-120 with:

```bash
npm i --no-save playwright && npx playwright install chromium   # once, for the two checks below
npm run check:site    # headless check of the demo at phone width
node scripts/check-dashboard.mjs   # headless check of the dashboard against fixtures
```

And in `docs/STARTER.md:144` append "(both checks need Playwright and Chromium: `npm i --no-save playwright && npx playwright install chromium`)". The better fix is adding `playwright` to `devDependencies`.

### 4. `docs/REAL-CALL-TEST.md` quotes dashboard and push text that no longer exists

The tester will look for strings that are not there:

- Line 76 (F8): `re-running "Set it up for me" in step 4` -> the button is `Make sure calls reach Mom if GuardLine stops working` (`public/app.js:1148`; the "Do it by hand instead" link is the manual path).
- Line 19: `(with "Every screened call" visibility, or counted in the weekly line with the default)` -> there is no such label. The dashboard states "Only calls that were stopped or came with a caution, with their details..." and the opt-in is "Ask Mom on the phone" (`public/app.js:845-860`). Under the default, a clean call appears in the list as "Put through. No details kept (her choice)." and in the weekly counts line.
- Line 19: `the person shows "She said yes on her phone"` -> `Mom said yes on the phone on <date>.` (`public/app.js:386`).
- Line 27: `a low push "GuardLine stopped a call to Mom" and then a high push "...left a message"` -> titles are `GuardLine: call stopped` (low) and `GuardLine: message left` (high) (`src/alerts.ts:45,49`). Lines 28 and 33 should say `GuardLine: call with a caution` for the caution push.
- Line 70 (F2): `The dashboard should say "Caller hung up"` -> the list heading is "Callers who hung up" and the row says "The caller hung up before GuardLine decided." (`public/app.js:587,641`).

Replace each quoted string with the one above.

### 5. Deploy script: a failed first run hides the admin password forever (scripts/deploy-fly.sh:145-148,183-191; docs/DEPLOY.md:19-26)

Says: the password is printed on the first run only; a re-run "leaves your secrets and password alone". The script's own error trap (line 20) and `docs/DEPLOY.md:26` tell the user to simply run it again after any stop.

True: the admin secret is generated and staged at line 145-156, before `fly deploy` (line 165). If the first run then fails (card missing, build error, health timeout), the re-run sees `ADMIN_SECRET` in `fly secrets list` (this depends on staged secrets being listed, which I could not check without flyctl). It then sets `FIRST_RUN=0` and prints "Admin password: unchanged (this was an upgrade)". The password was never shown, and the user cannot sign in. Recovery is only in `docs/DEPLOY.md:26` and in the first-run message.

Replace `scripts/deploy-fly.sh:190` with:

```bash
  say "Admin password:   unchanged (kept from the first run)."
  say "                  If this is your first successful deploy and you never saw the password, make a new one:"
  say "                    fly secrets set ADMIN_SECRET='at least 12 characters' --app ${APP_NAME}"
```

Also add to the "Running it again is safe" sentence in `docs/DEPLOY.md:26`: "If the first run stopped before it printed the password, set a new one with the command below."

## Minor

### 6. `docs/DEPLOY.md:55` names the wrong button

Says: a "Download a backup" button. True: it is "Download a copy of all GuardLine data" on the Settings page, admin only (`public/app.js:915`). Replace with: `In the dashboard, open Settings and press "Download a copy of all GuardLine data" (it calls GET /api/backup, admin only).` Do not say it is on the home page: it is in Settings under the person.

### 7. README prerequisites leave out what the commands need (README.md:32-47)

The list covers three accounts. It does not say: `git` and Node 22 or newer with npm (`package.json` engines `>=22`; the one-command path needs them for `npm run deploy:fly`), `bash`, `curl` and `openssl` (checked at `scripts/deploy-fly.sh:40-41`), or that `fly auth login` must be done first (README never mentions it; `docs/DEPLOY.md:13` does; the script stops with a plain message). Add after item 3 in README.md:36: `4. On your computer: git, Node 22 or newer (nodejs.org), and flyctl, signed in once with "fly auth login". macOS or Linux; on Windows use WSL.` Also: the "by hand" block (README.md:47-56) runs `fly volumes create guardline_data --size 1` with no region, so Fly prompts; `docs/DEPLOY.md:33` has `--region iad`. Use the DEPLOY form in both.

### 8. Nothing tells the user to run `npm run doctor`, and it contacts real services

`npm run doctor` and the Settings "Server check" card exist (`scripts/doctor.ts`, `src/doctor.ts`) but neither README nor DEPLOY.md mentions them. They are the best "did I set it up right" check. Add to `docs/DEPLOY.md` after the section 1 list: `After deploying, open Settings and look at "Server check". It tells you in plain words whether the web address, Twilio and OpenAI are right. Locally, "npm run doctor" does the same and really calls Twilio and OpenAI with your keys (read-only).`

### 9. `/health` answer shown without the version

`docs/DEPLOY.md:39` says `{"status":"ok", ...}` (fine). `docs/REAL-CALL-TEST.md:9` and `docs/API.md:128` say `{ status: "ok" }` / `{"status":"ok"}`; the real answer is `{"status":"ok","version":"1.0.0"}` (`src/index.ts:75`). Replace in both with `{"status":"ok","version":"..."}`. Also, a lost or unwritable database gives 503 `{"status":"database unavailable"}`; one line in DEPLOY section 6 would help the uptime-monitor setup.

### 10. `docs/API.md` omits two voice routes and overstates the family 403

- Line 126 lists `/voice/incoming`, `/whisper`, `/consent`, `/after-dial`, `/voice/voicemail`, `/recording`, `/status` but not `/voice/setup-call` and `/voice/visibility` (`src/twilio.ts:200,211`). Replace the list with: `POST /voice/incoming, /voice/whisper, /voice/consent, /voice/setup-call, /voice/visibility, /voice/after-dial, /voice/voicemail, /voice/recording, /voice/status.`
- Line 51 says "anything else from a family session is 403". In the code only `live`, `preset` and `weekly_summary` (and widening `visibility` to `all`) return 403 (`src/api.ts:222-243`). Other admin-only fields (`name`, `real_number`, ...) are silently ignored. Replace with: "a family session gets 403 for `live`, `preset`, `weekly_summary` and for widening `visibility`; admin-only fields it sends are ignored."
- Line 5 vs README: the login limit and 7-day cookie in the doc match the code. Fine.

### 11. `fly.toml` and `deploy-fly.sh` do not stop Fly making a second machine

`fly.toml:3-4` and `docs/DEPLOY.md:95` insist on exactly one machine. Neither `scripts/deploy-fly.sh:165` nor the README by-hand `fly deploy` passes `--ha=false`. Fly's default on a first deploy can create two machines; with one volume, the second would fail to start or would need a second volume. I could not run flyctl to confirm. Use `fly deploy --ha=false` (README.md:56, DEPLOY.md:38, `scripts/deploy-fly.sh:165`) and add `fly scale count 1 --app <app>` to DEPLOY.md "Other useful commands" as the repair.

### 12. DEPLOY.md restore and snapshot commands are guesses; fine as flagged, but tidy

`docs/DEPLOY.md:54,64-73` mark several commands "# uncertain", which is honest. Two things a first-time user will trip on: the `# uncertain` markers sit inside copy-paste lines (line 54 has two commands with trailing comments in prose; line 68 has the comment on the command line), and line 73 shows `fly volumes create ... --snapshot-id <id> ...`. Move the markers into their own sentence ("These three commands are unverified; test them on a spare app") and write the volume create out in full: `fly volumes create guardline_data --snapshot-id <id> --size 1 --region iad --app <app>`. `fly.toml:243-244` `snapshot_retention = 14` is also flagged "check:"; `fly launch --copy-config` will reject it loudly if wrong, so no change needed.

### 13. Cost and claim wording

- `README.md:80`: "about 9 to 11 cents"; `docs/COSTS.md:167` says the range used on the site is "9 to 12 cents" and the table gives about $0.11. Use "about 9 to 12 cents" in the README, or fix COSTS, so the two match.
- `docs/COSTS.md:184`: "$5 + 10 x ($1.15 + $16.50)" counts the first number twice (the $5 fixed cost already includes one $1.15). The sum is about $181; "about $180 a month" is still right, so only the formula text needs "($5 includes one number)" or use "$3.84 + 10 x ($1.15 + $16.50)".
- README fail-open line (README.md:26) says each path "has an automated test". I did not run `npm test` (the task said what to run; the unit tests were not asked for), so this claim is unchecked here. `docs/REAL-CALL-TEST.md` and README both admit the server-down path is untested on a real phone, which matches the code.
