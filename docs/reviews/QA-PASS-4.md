QA: 5 issues (0 blocker, 1 major, 4 minor)

Fourth QA pass, branch `finish`, HEAD de71f9c, tree untouched. Real server (`npx tsx src/index.ts`, fake env) with a scripted fake Realtime WebSocket, a fake chat-completions screener, signed Twilio webhooks and a real `/media-stream` socket. Twilio REST was answered by a local stand-in (it can succeed, fail with 500, answer 21220 "call not in progress", or hang); ntfy pushes were captured locally. Playwright Chromium at 390x844 and 1280x800 (and 320 for the sample dashboard). `npx tsc --noEmit` is clean and `vitest run` passes (215 tests). Scripts: /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa4/ (screenshots in `shots/`).

## Major

### 1. A saved number that redials within 90 s of an ANSWERED call gets "not able to answer" and a voice message prompt while she is free
Steps: save a number (Anna). Anna calls (rung through, `whitelisted`). Twilio reports `DialCallStatus=completed` to `/voice/after-dial` (she answered; the call dropped in a dead zone). Anna redials 20 s later.
Expected: rings her again. The M5 loop guard is meant only for a carrier handing back a call she did NOT answer.
Actual: `/voice/incoming` returns `<Say>They aren't able to answer right now...</Say><Record>` and logs a `missed` row ("A saved number called again just after a ring to her phone"). The guard only looks for a `whitelisted` row in the last 90 s and ignores whether the earlier ring was answered; `/voice/after-dial` with `completed` changes nothing on the row. Hits the people most likely to redial (family on a dropped call, a pharmacy calling back); the family later sees "Mom did not pick up" for a call she never missed.
Where: `src/twilio.ts:117` (guard), `src/twilio.ts` after-dial handler (does not mark an answered ring).
Suggest: on `completed`/`answered` in after-dial, mark the row (or append a note) and have the guard ignore calls she answered; or only apply the guard when the incoming call is from the carrier hand-back (shorter window, or check the previous ring was unanswered).

## Minor

### 2. After she widens visibility to "every call", older clean calls show a blank number and a button that cannot work
Steps: with default visibility, put one clean call through (stored with no number). Press 1 on the visibility call (`/voice/visibility` Digits=1). Open Calls, then that call.
Expected: either "No details kept" or real details.
Actual: `details_kept` is now true but the stored number/name/transcript are empty. Detail page heading is "Call from" (nothing after it), "Caller number" is blank, and "Always let this number through" is shown; pressing it returns 400 "This caller has no usable number to save." (checked by API). Same for saved-number calls without a stored transcript ("No transcript was kept").
Where: `src/call-flow.ts:252` (stores nothing for clean calls under "concerns"), `src/api.ts:53` (`detailsKept` is computed at read time from the current setting), `public/app.js:641` area (`viewCall`/`callRow` render the empty fields and the trust button).
Suggest: treat a call with an empty `caller_number` as "no details kept" regardless of the setting, and hide the trust button for it.

### 3. A call that hung up while being put through is still titled "Hung up before a decision"
Steps: screen a call to a decision, make Twilio answer 21220 on the update (caller already gone), open Home or the call.
Expected: the title matches the note ("hung up while the call was being put through").
Actual: row is `hung_up`, reasoning is right ("The caller hung up while the call was being put through.", FAIL-OPEN M1 fixed), but the outcome label everywhere is "Hung up before a decision", with a confident stated purpose and a transcript beside it.
Where: `public/app.js:30` (`OUTCOME_LABEL.hung_up`), `src/call-flow.ts` `saveHungUp`.

### 4. A person who went live without her yes, then paused, gets a "Turn back on" button that always fails
Steps: `go-live` with `without_consent:true`, then Settings, Pause GuardLine, then "Turn back on".
Expected: works, or is not offered.
Actual: the button is shown beside "Mom has not said yes yet: go to setup step 8"; pressing it gives 409 (go-live needs consent). The People and Home pages also say "not answering yet. Finish setup step 8" (correct for her state) but give no way back except step 8.
Where: `public/app.js:837-839`.

### 5. People page tells a family-code holder to "Turn it back on in Settings" (code read, not clicked)
Steps: family session, a paused person who had said yes (consent_at set).
Expected: like Home ("Ask the person who set up GuardLine").
Actual: `viewPeople` prints "GuardLine is paused. Turn it back on in Settings." for every role; the family Settings page has no such control (it correctly says to ask the admin).
Where: `public/app.js:443`.

## Passed

Calls over a real `/media-stream` socket (DB rows, TwiML sent to Twilio, pushes checked)
- Clean put-through: `forwarded`, source `screener`, `Dial callerId=<GuardLine number>` with whisper and after-dial URLs, number/name/reason not stored under the default. Twilio's `stop` after the redirect does not change the row.
- Stopped (IRS, gift cards): `blocked`, voice message TwiML with recording callback, details kept.
- Caution (screener unsure): `held`, caution line. Emergency: `held` / `emergency_claim` at once, "this caller says there is an emergency" whisper.
- Caller hang-up (`stop` before a decision): one `hung_up` row, reason "caller hung up before GuardLine could decide".
- Stream dropped with no `stop` (`terminate`): `held`, source `error`, not recorded as a hang-up (FAIL-OPEN M3).
- Realtime `error` before the session: failed open in under a second. No `session.updated`: failed open at about 5 s (B2). Realtime socket closed: failed open. Transcription `failed` event: failed open with "caller speech could not be transcribed" (M6), never screened.
- Twilio update returns 21220: `hung_up` "while the call was being put through" and the stream is dropped (M1). Twilio 500: `held`/`error` with the honest "could not reach Twilio" reason. Twilio hanging: the update gives up at about 6 s (M2).
- SIGTERM with a call in progress: one bare `Dial` (no whisper, no callbacks) from the GuardLine number, one `held`/`error` row ("GuardLine was restarting"), one push (M4).
- Saved number (own caller ID, 18 s ring), emergency number with failed STIR (rung through with caution, never screened, m2), saved number with failed STIR is screened, loop call from the GuardLine number takes a message, 503 for an unknown GuardLine number, after-dial notes for no-answer/busy/failed/canceled and the right TwiML (voice message, or hang up for completed/canceled).
- Not-live and declined numbers dial her from the GuardLine number; a call coming back from the GuardLine number says "not available" and hangs up (QA-3 #1). A setup call she let ring out, sent back by her carrier, is hung up on and keeps no row.
- Voice message push: blocked call gives the "A caller GuardLine stopped" push; held call gives the neutral "did not pick up" push; hidden missed and forwarded calls give no push (CODE-REVIEW #1, #8).
- Visibility call: 1 widens, 2 narrows; whisper kinds forwarded/held/emergency say the right thing; weekly counts add up with hung-up callers.

Dashboard (real server, 390 and 1280, no horizontal overflow, no console errors besides the expected 401 before sign-in and my own 409 in #4)
- Setup wizard: "Add another person" opens step 3 with every field blank and leaves the first person untouched (DASHBOARD B1); second person created and a third started the same way. Step 4 connect, safety line; step 5 codes now carry the number (Verizon `*71` + 10 digits, T-Mobile and AT&T filled, no `{n}` left); step 6 skip dialog; step 7 test alert; step 8 shows the call message, clears it when her answer arrives (QA-3 #5), and "Turn on GuardLine" stays disabled once live (DASHBOARD M5); step 9 renders.
- People, Home, call details (stopped, caution, hung up, error, no-details, missed with its new wording "stays private unless she shares it" / "did not pick up. No message was left"), Settings as admin (pause dialog text, paused state, family code made, second "Make a new family code" asks first and Escape keeps the code shown) and as a family code (Save works and says "Saved.", no weekly summary or preset controls; API: pause, preset and weekly are 403, visibility "all" 403, call-her, go-live, doctor, backup, family-code 403).

Public site (built with `npm run build:site`, served under `/NJX-hacks26/`, 390 and 1280)
- All 10 scripted calls reach the expected outcome (3 stopped, 2 caution including the hospital call, 5 put through). Be the caller offline: clean call put through, gift cards gives a caution (never a stop), emergency gives a caution. Live mode with `api.openai.com` routed to a fake: put through, stopped, a follow-up question, 401, 429, garbage reply, network abort each give the right plain text; empty key shows the field error and does not start; the key goes only to `https://api.openai.com/v1/chat/completions`; no other external request.
- Skip link (`#main`) keeps the view and moves focus; leaving a call while the model is still answering writes nothing into the new page; Back then Forward to `#own` starts a fresh call.
- Sample dashboard: People, Home (`#/p/r1`), call detail, Settings, setup screens at 320, 390 and 1280 with no overflow or errors; "Add another person" starts blank; the sample "call her" buttons say "Sample only: no phone will ring" and then answer yes; the Settings "ask on the phone" poll does not redraw People after leaving.
