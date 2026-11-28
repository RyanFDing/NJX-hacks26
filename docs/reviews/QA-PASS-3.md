QA: 9 issues (0 blocker, 2 major, 7 minor)

Third QA pass, branch `finish`, HEAD 0680607, tree untouched. Real server (`npx tsx src/index.ts`, fake env, fake Realtime WebSocket, fake chat-completions screener) with signed Twilio webhooks over real HTTP and a real `/media-stream` socket. Twilio REST was faked by a local stand-in (success and failure modes) and ntfy by a local HTTPS server, so nothing real was called. Playwright Chromium at 390x844 and 1280x800. Site built with `npm run build:site` and served under `/NJX-hacks26/`. Scripts and screenshots: scratchpad `qa3/` (screenshots in `qa3/shots/`).

## Major

### 1. Paused or not-live numbers: the pause dialog promises calls ring her, but on route A her own phone setup can stop them
Steps: set up route A as step 5 tells the family (carrier forwarding on, phone set to silence unknown callers). Press "Pause GuardLine" in Settings (or let her say 2, or look at the stretch between step 5 and step 8). Call from an unknown number.
Expected: "Your phone will ring as it always did" (PRO-BAR B1) and the pause dialog ("will ring Mom directly") are true.
Actual: the server answers `<Dial timeout=25>` to her real number with the caller's own caller ID and no `callerId`, no `action`. Step 5 told her to silence callers not in contacts, and only the GuardLine number is saved. So that dial is silenced, she never hears it, there is no voice message, and nothing is kept. Setup step 9 says the opposite of the dialog ("Until you do both, calls from numbers Mom has not saved will not ring"). The dialog and the Settings line "Calls to Mom ring Mom directly" are not true on route A. Also the not-live check runs before the loop guard, so a call her carrier forwards back unanswered is dialled to her again (verified: `From`=GuardLine number while paused returns the same `<Dial>`), a possible ring loop.
Where: `src/twilio.ts:53` (not-live branch, `forwardCall({ to, timeoutSeconds: 25 })`); dialog `public/app.js:800`, `public/app.js:806`.
Suggest: dial with `callerId: r.guardline_number` (as the live path does) and say in the pause dialog that the family must also undo the silence setting, or link step 9's pause steps. Needs a real-phone check (still unverified, as DECISIONS.md says).
Screenshot: /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa3/shots/31-paused-settings-390x844.png, /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa3/shots/26-step9-390x844.png

### 2. Setup step 5 shows the Verizon and T-Mobile forwarding codes with an unfilled placeholder
Steps: setup step 5, route A, choose Verizon.
Expected: a code she can dial, with the GuardLine number filled in.
Actual: "Dial this on the phone to turn forwarding on: *71{n}". T-Mobile shows "*61*{n}#  and  *67*{n}#  and  *62*{n}#". The comment says {n} is the 10-digit GuardLine number, but nothing replaces it. A non-technical family member will dial it literally.
Where: `public/app.js:1200` (`String(code.on)`), `src/forwarding-codes.ts:22`, `:32`.
Screenshot: /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa3/shots/08-step5-390x844.png

## Minor

### 3. A paused number is shown as "not answering yet, finish setup step 8"
Steps: Pause in Settings, open People and the calls page.
Expected: "Paused" with a way to turn it back on.
Actual: "GuardLine is not answering Mom's calls yet. Finish setup step 8." next to "Mom said yes on the phone". Step 8 has nothing to finish for a paused person.
Where: `public/app.js:418`, `public/app.js:549` (condition is only `!live_at && !declined_at`).
Screenshot: /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa3/shots/32-home-paused-390x844.png

### 4. Weekly summary counts do not add up
Steps: a person with 4 checked calls (1 stopped, 1 caution, 1 put through, 1 hung up), live more than 7 days; run the hourly sweep.
Expected: push body accounts for every call.
Actual: "4 calls checked · 1 stopped · 1 with a caution · 1 put through. Open to see." The hung-up call is checked but not listed. (Sending itself is correct: live and summary on and a week elapsed sends once; weekly off, paused, declined, sent 3 days ago, live 2 days: none sent; a quiet week sends the quiet text.)
Where: `src/alerts.ts:31` (`buildSummary` has no `hung_up` part).

### 5. Step 8 keeps the stale "GuardLine is calling Mom's phone" line after her answer
Steps: step 8, "Call Mom now", then (simulated) she presses 2.
Expected: the call message clears when her answer arrives.
Actual: "GuardLine is calling Mom's phone. Have Mom answer..." stays directly above "Mom said no, so GuardLine is off".
Where: `public/app.js:1291` (`callMsg` never cleared by `poll`).
Screenshot: /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa3/shots/16-step8-no-390x844.png

### 6. API doc and code disagree on what a family session may change; a family code can pause but never resume
Steps: log in with a family code; PATCH `{live:false}`, `{preset:"warn_more"}`, `{weekly_summary:false}`.
Expected (docs/API.md): family may change only `visibility` (narrowing), `alert_forwarded`, `retention_days`.
Actual: all three return 200 and apply. Pausing is allowed, resuming (`go-live`) is admin only, so a family code holder can switch protection off with no way back. The UI hides the controls, so only the API shows it. `call-her` and `go-live` correctly return 403 for family.
Where: `src/api.ts:222`, `:225` and the weekly_summary line; docs/API.md PATCH row.

### 7. Sample dashboard: copy that is not the real product's, and a first screen that is not the calls
Steps: open `/NJX-hacks26/dashboard/`.
Expected: opens on the calls and mirrors the real wording (PRO-BAR gap 4).
Actual: (a) it lands on People, where the second sample person reads "GuardLine is not answering Dad's calls yet. Finish setup step 8." (b) The preset descriptions differ from `GET /api/presets` ("GuardLine stops a call only when it is very sure..." vs "Stops a call only when it is near-certain and there is a named reason..."). (c) "Ask Mom on the phone" and "Call Mom now" answer "GuardLine is calling Mom's phone" although the banner says nothing calls a phone. Pause, resume, sample call rows and no horizontal overflow at 390 are fine.
Where: `site/dashboard-src/mock-api.js` (presets, call-her), landing route in `public/app.js:298`.
Screenshot: /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa3/shots/sd-home-390.png, /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa3/shots/sd-settings-390.png

### 8. A missed call can be attributed to an unrelated caller
Steps: two unknown callers within 3 minutes; the first is put through; the second's call comes back from her carrier unanswered (From = GuardLine number).
Expected: the missed call is shown as unknown, or tied to the right call.
Actual: the number of the most recent forwarded, held or saved call in the last 3 minutes is stored for the missed call (seen as "Linda" saved number on a missed row once visibility was widened). Hidden under her default.
Where: `src/twilio.ts:69`.

### 9. Widening visibility retroactively reveals older clean calls
Steps: with several clean put-through calls under the default, a family member asks on the phone and she presses 1; open Calls.
Expected: what she agreed to is clear: the setup call says only "every call GuardLine checks".
Actual: earlier clean calls and saved-number calls now show their numbers, and the missed-call voice message becomes playable; pressing 2 hides them again. Nothing tells her the past is included. Wording issue only: the spoken line (`SETUP_CALL.visibility`) could say "from now on and the ones before".
Where: `src/api.ts:52` (`detailsKept` computed at read time), `src/core/lines.ts:62`.

## Passed

Setup call and go-live (real server)
- `POST setup/call-her` with Twilio working calls out with the right URL (`/voice/setup-call?rid=..&purpose=..`); with Twilio failing it returns 502 and the plain message "Twilio could not place the call. Finish step 4..."; the page shows it and the button works again. Family gets 403. Unknown `purpose` falls back to consent.
- `/voice/setup-call` consent and visibility TwiML are well formed, names escaped; unsigned 403; unknown `rid` hangs up quietly.
- `/voice/consent?via=setup`: 1 records consent and turns live on (and clears a decline); 2 records the decline, stops answering, sends the "declined" push; 3 repeats; no key, an empty or other digit ends with "not turned on" and changes nothing.
- `go-live`: 409 without consent, with a plain message naming "Call Mom now"; 409 after she said no; 409 for `without_consent:"true"` (string); `without_consent:true` goes live and the first cleanly put-through call's whisper asks her (not on a caution whisper); resume after pause works without asking again.
- A not-live number: signed call returns a plain `<Dial>` to her real number and no call row is kept; same when declined.
- Pause (`PATCH live:false`) keeps consent; Settings shows "No. Calls to Mom ring Mom directly and are not kept." and "Turn back on"; resume works.
- Step 8 in the browser: Call button, answer status, Turn on disabled until yes, fallback dialog text, test call arrives as "Put through" without a number, Finish enabled. Twilio failure messages on step 4 and 8 are plain and not stuck.

Visibility and redaction
- `PATCH visibility:"all"` is 403 with a plain message, for admin and family; narrowing works; widening works only through `/voice/visibility` (1 = all, 2 or none or other = concerns, 3 repeats).
- Clean put-through, saved-number and missed rows have `details_kept:false`, no number, name, reason, transcript or voice-message seconds; detail page says "No details kept (Mom's choice)."; trust on such a call 400 with a plain reason; a missed call's voice message is 403 "private by Mom's choice", no push for it by default; a stopped caller's message is playable and alerted.

Presets (fake screener, real gates), Twilio told what happened
- clear: 0.93 approve and 0.75 approve put through, reject 0.03 with flags stopped. warn_more: 0.93 put through, 0.75 put through with a caution, stops unchanged. never_stop: reject 0.03 with flags becomes put through with a caution, approvals unchanged. `GET /api/presets`, bad preset 400. Step 7 shows the three names with the recommended one picked and saving it from Next persists; Settings shows and saves the same.
- A Twilio update failing records the call as a caution with an honest reason (QA-PASS-2 issue 1 stays fixed).

Weekly summary
- Sent once for a person live over 7 days with the setting on; quiet-week wording; not sent when off, paused, declined, last sent 3 days ago, or live 2 days; no repeat after restart.

Dashboard and site
- Setup steps 1 to 9, People, Calls (all outcomes), call details, Saved numbers, Settings, phone Menu sheet render at 390 and 1280 without horizontal overflow or console errors (apart from the expected 401 before sign-in and 502 from forced Twilio failures); family session sees no admin or preset controls.
- Public site: all six views at 390 light and 1280 dark, one h1 per view, no overflow, no failed requests; spoken lines on the site match `src/core/lines.ts`; the sample call log shows clean rows as "No details kept (her choice)". Sample dashboard opens without sign-in and keeps changes in the tab.
