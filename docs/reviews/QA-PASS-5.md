QA: 7 issues (0 blocker, 1 major, 6 minor)

Fifth QA pass on the reworked setup flow, branch `finish`, HEAD fd8d627, tree untouched. Real server (`npx tsx src/index.ts`, fake env, port 3231) with a local Twilio stand-in (REST), a scripted fake Realtime socket and fake screener, signed `/voice/setup-call`, `/voice/consent?via=setup`, `/voice/visibility` and `/voice/incoming` webhooks plus a real `/media-stream` socket for the test call. Playwright Chromium at 390x844 and 1280x800. Scripts and screenshots: /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa5/ (`shots/`). Two people were added through the UI: Margaret (route A, AT&T, 390) and Walter (route A, Verizon, 1280). The stand-in does not implement Studio flows, so "Turn on the backup" returned 502 once (expected; the manual path and a stand-in fallback URL were used instead).

## Major

### 1. After Pause then "Turn back on", Home and step 9 say the phone is not set up and the test call was never done
Steps: finish setup (yes pressed, phone steps done, test call logged, backup on). Settings, Pause GuardLine, then Settings, Turn back on. Open Home, then setup step 9.
Expected: GuardLine is on again; the green "GuardLine is on for Mom. Nothing to do." card (calls already reached it); step 9 "Setup finished".
Actual: Home shows the warning "Calls don't reach GuardLine yet. Still to do: set up Mom's phone and make a test call." with a "Go to setup step 8" link, and no green card, although two calls are listed on the same page. Step 9 (when paused and after resume until a new call arrives) lists "Test call: not done" and, while paused, "GuardLine is not turned on yet". Pause clears `live_at` and turning back on sets `live_at` to now, and both checks compare calls with `live_at`, so every earlier call is ignored. A family member told "your phone is not set up" about a phone that is working may undo working forwarding or redo the setup. Family sessions see the same text (Home, "Ask the person who set up GuardLine to finish step 8").
Where: `public/app.js:576` (`reaching`), `public/app.js:1506-1511` (step 9 `testDone`, `?since=rec.live_at`); cause `src/api.ts:231` (pause nulls `live_at`) and `src/api.ts:463` (go-live stamps now).
Suggest: judge "calls reach GuardLine" from any call at or after `consent_at` (or keep the first `live_at`), not the latest `live_at`.

## Minor

### 2. Declined person: Home and step 9 still tell the family to make a test call
Steps: step 8, press 2 on the setup call. Open Home, then step 9.
Expected: GuardLine is off, so no test-call to-do.
Actual: Home: "GuardLine has not checked any calls this week... If you think calls are missing, make a test call (setup step 8)". Step 9 (title "GuardLine is off"): "Still to do: Test call: not done", plus the full pause instructions.
Where: `public/app.js:465` (`summaryBlock`, no declined case), `public/app.js:1511` (no `declined_at` guard).

### 3. Settings for a person who said no: empty "Is GuardLine on?" card, and "Ask Dad on the phone" (every call) is still offered
Steps: press 2 on the setup call, open Settings.
Expected: the card says GuardLine is off; asking to share every call is not offered to someone who refused GuardLine.
Actual: the heading "Is GuardLine on?" has no text under it. "What the family sees" still shows "Ask Dad on the phone", which would ring him with a second request after his no.
Where: `public/app.js:830-841` (the `else if (!rec.declined_at)` branch leaves the card with only the heading), `public/app.js:864-872` (ask offered whatever `declined_at` is); server `src/api.ts:436` does not refuse purpose `visibility` when `declined_at` is set.

### 4. The test call that Dana makes herself can raise the "A call came through with a caution" banner
Steps: complete step 8 with a test call that GuardLine puts through with a caution (the step 8 text itself says "It might say Careful"; sample mode always does this).
Expected: the test call stays out of the caution banner and the weekly counts (PSYCH-SETUP-WALK M4b, "Your test call").
Actual: Home leads with "A call came through with a caution... If you call, ask how Gran is first. Call Gran" plus "Always let this number through" for Dana's own number, and it also stops the green "on" card (`recent.length`). Nothing marks or excludes a test call. In sample mode the fake test call is also named "Dana (test call)" whatever the family name is (Ruth/Gran, family name Lee).
Where: `public/app.js:568` (`recent`), `public/app.js:577` (`allQuiet`), `site/dashboard/mock-api.js:125` (hard-coded "Dana").

### 5. Step 8 on a new tab, new browser or the next day waits for a test call that already happened
Steps: do step 8 and the test call. Next day (or in a new browser/tab) open step 8 again.
Expected: shows the earlier test call, as step 9 now does.
Actual: "Waiting for the test call" forever; "Finish setup" stays disabled (only "Skip the test for now" moves on), while step 9 says the test is done. The wait start is kept in `sessionStorage` per tab.
Where: `public/app.js:1374-1375` (`since`), `public/app.js:1480-1485` (calls `?since=`). Suggest using `rec.live_at` when there is no stored start.

### 6. "...and press call after each" is printed for a single code
Steps: Verizon person: step 8 phone section, and the fridge card "If you want it off".
Expected: "Dial *715553024002 and press call." Only AT&T and T-Mobile have three codes.
Actual: "Turn on forwarding: dial *715553024002 and press call after each." and "Dial *73 and press call after each."
Where: `public/app.js:1276` and `public/app.js:1042`.

### 7. A stale Settings page can be sent into the 30-day 409 and keeps the button
Steps: open Settings (Ask Dad on the phone visible). Meanwhile she presses 2. Click Ask, Call now.
Expected: the server's 409 text and the page redraws without the button (as after the poll).
Actual: the red message "Dad chose to keep it as it is. You can ask again 30 days after that." appears (correct text, no call placed), but the button and the old text stay until a reload.
Where: `public/app.js:874-890` (no `render()` on a 409).

## Passed

Real server, 390 and 1280, no horizontal overflow on any screen, no console errors other than the expected 401 before sign-in (and the one 502 from the stand-in noted above).
- Add a person (route A): steps 1-9. "Add another person" starts blank at step 3 and leaves the first person alone. Step 4 connect, step 5 carrier text for AT&T (three codes on separate lines, "Dial 1 of 3" to "Dial 3 of 3", on and off, carrier note shown) and Verizon (`*71` plus the 10 digits, `*73`, note shown), switching carriers redraws, with "Don't dial anything yet... in step 8". Step 6 add a number and the skip dialog. Step 7 alert test: the "Did it arrive?" question appears only after sending, "No" shows the subscribe help with the topic, "Yes" hides it.
- Step 8 before her yes: no phone section, no test section, "Not answered yet", fallback link shown; "Call Mom now" places one Twilio call and says so; no key at all (webhook) changes nothing on the page and the spoken text says the phone is as it was. Press 1: page updates within the 3 s poll to "Said yes", "GuardLine is ready since 6:08 PM. Calls reach it once Mom's phone is set up (below)", the phone section appears with the AT&T codes one per line and the test section appears; the setup-call and consent TwiML read correctly. Home right after the yes: "Calls don't reach GuardLine yet. Still to do: set up Mom's phone and make a test call." (correct for that state).
- A test call from an unsaved number through `/voice/incoming` and `/media-stream`: row `forwarded`; the step 8 test section shows "The test call arrived", the ring question, "No" lists the likely causes, "Yes" enables "Finish setup". Step 9 shows the "GuardLine is on for Margaret. You're done for tonight. Put the card by Mom's phone." lead, with no "Still to do" once the backup is on; with the backup off only that item is listed. Home then shows the green "GuardLine is on for Mom. Nothing to do..." card. People page text is right in each state.
- Settings as admin: confirm dialog "Ask Mom to share every call?" with the in-person wording, Cancel focused, Escape places no call (Twilio log checked), "Call now" places exactly one. Press 2 (webhook): Settings says "Mom chose to keep it as it is on November 28. You can ask again after 30 days." and no button; API returns 409 with the right text for a second visibility ask; a consent ask is still allowed. Late-night (browser clock 23:40): button replaced by "It's late for a call. Try after 9 AM." Press 1: "Mom chose to let you see every call GuardLine checks", "Show only stopped and cautioned calls" offered, Home says "Mom chose: you see every screened call."
- Pause and resume: pause text and state on Settings, Home ("GuardLine is paused... Turn it back on in Settings") and People are right; Turn back on works (see #1 for the Home text afterwards).
- Declined path (press 2 on the setup call): step 8 shows "Dad said no, so GuardLine is off", with the undo link and "If Dad changes their mind"; Home, People, Settings and the card show the no; pressing 1 later turns it on and step 8 shows the phone section for Verizon.
- Family code: Home, Settings (no pause, no ask, no family-code controls), card (no Back), step 8 URL redirects to Home; messages say to ask the person who set up GuardLine.
- Fridge card (390 and 1280, AT&T and Verizon): "About GuardLine", "GuardLine call" line, "Careful" line with a blank for the phone number, what the family sees, off steps with codes one per line.
- Static sample dashboard (built with `npm run build:site`, served under `/NJX-hacks26/dashboard/`, 390 and 1280): new person, steps 1-9, "Call Gran now" says "Sample only: no phone will ring" and the yes arrives after a few seconds, the phone section and test section appear, the fake test call arrives, step 9, Home, Settings "Ask Gran on the phone" answers as yes. No external requests, no console errors, no overflow.
