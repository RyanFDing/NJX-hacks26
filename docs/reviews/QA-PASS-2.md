QA: 16 issues (0 blocker, 4 major, 12 minor)

Second QA pass against the real server (branch `finish`, HEAD a1f45de, tree clean). Server run with `npx tsx src/index.ts`, fake Twilio token, a fake OpenAI Realtime WebSocket (GA event names) and a fake `/chat/completions` server. Twilio was simulated with signed form webhooks and a real `/media-stream` WebSocket using the `<Parameter>` token. Browser: Playwright Chromium at 390x844 and 1280x800, light and dark. Scripts and screenshots: `/tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa/` (screenshots in `/tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa/shots/`). Note: the Twilio REST API is unreachable here, so every `updateCall`, `findNumber`, recording fetch and ntfy call failed, which is how the fail-open paths below were observed. The bad-OpenAI-key response (a real 401) could not be seen because outbound HTTPS is blocked; only network-failure and non-https paths were exercised on the demo site.

## Major

### 1. A call whose Twilio update failed is logged, alerted and shown as "Stopped" (or "Put through") although her phone actually rings
Steps: run a screened call that the screener rejects (fake screener: reject, 0.03, red flag "gift cards") while Twilio's REST API is failing (fake creds). Open the dashboard.
Expected: the record and alert match what happened; if GuardLine could not stop the call, say so (principle 5: "No screen claims a call was screened, blocked or forwarded unless it was").
Actual: the server logs "could not update the call ... dropping the stream so Twilio dials her" (fail open works: stream closed about 200 ms after the decision), but the call is stored as `blocked`/`screener`, the "stopped a call" push goes out, and the dashboard shows "Stopped, GuardLine was sure" with a "voice message" expectation. In reality the caller was put through via the fallback `<Dial>` (no whisper, no caution, no voicemail). Same for `held` calls (no caution whisper is played) and `forwarded`.
Where: `src/call-flow.ts` `finish()`: `logCall` and `deps.alert` run before `updateCall`; the catch at about line 188 never corrects the record or the alert.
Screenshot: `shots/home-390-dark.png` (CAblock shown as Stopped; its Twilio update had failed).

### 2. Setup step 4: a failed "Connect this number" leaves the user stuck on the page
Steps: new install, finish steps 1 to 3, on step 4 paste a number and press "Connect this number" while Twilio errors.
Expected: the status panel appears with "Check again", the manual TwiML Bin steps and "Continue anyway", as it does when the page is loaded with a saved person.
Actual: the person is created, the alert says "Twilio did not accept the change. Check the Twilio keys on the server and try again." and nothing else: no status, no "Check again" (only rendered when `wiz.rid` was set at render time), "Continue anyway" hidden, Next disabled. Pressing Connect again after a reload returns "That GuardLine number is already protecting someone." (409). The only way out is to know to go to People and open "setup step 4". The message is plain but there is no next action.
Where: `public/app.js` step4 connect handler (about line 866 onward: the 502 is thrown out of `act`, `showSt` is never called; `check` is only added when `showSt` runs or `wiz.rid` existed at render).
Screenshot: `shots/w4-connect-fail.png`. Recovered view for comparison: `shots/w4-autofail.png`.

### 3. The GuardLine number can be set equal to her real number (and to another person's real number)
Steps: `PATCH /api/recipients/:rid {"guardline_number":"<her real number>"}`, or `{"real_number":"<the GuardLine number>"}`; or create a second person whose GuardLine number is the first person's real number.
Expected: 400 "must be different", as on create.
Actual: 200 each time (confirmed on HEAD). With GuardLine number = her real number, a forwarded call would dial the Twilio number itself and loop; calls to the old GuardLine number then say "This number is not set up yet. Goodbye." (a hang-up, not fail-open).
Where: `src/api.ts` create checks it at line 117; the PATCH branch (line 148 onward) has no check.

### 4. A loop-guard call is shown as "Put through, No warning signs found" and offers "Always let this number through" for GuardLine's own number
Steps: POST `/voice/incoming` with `From` = the GuardLine number (her carrier forwarding an unanswered call back). Open the dashboard call.
Expected: something like "She did not answer; the caller was offered a voice message", not counted as put through, no trust button.
Actual: outcome `forwarded`, source `loop`, badge "Put through / No warning signs found", counted in "2 put through" in the weekly line, with a trust button for the GuardLine number. The TwiML correctly offers a voice message, so the call was not put through.
Where: `src/twilio.ts` loop-guard `log('forwarded','loop',...)`; display in `public/app.js` callRow/viewCall. Screenshot: `shots/calls-loop-390-light.png`.

## Minor

5. Malformed JSON body returns 500 "Something went wrong on the server" instead of 400 (`POST /api/login` with `{bad`). Logged as an API error. `src/index.ts` error handler.
6. Sign-in limiter counts successful logins and everything from one address (also the family code). After about 10 tries from one IP, the owner with the right password gets "Too many tries. Wait 15 minutes." with no other route (restart clears it; I hit this repeatedly while testing). Behind Fly with TRUST_PROXY=1 it is per client, which is fine; without it all users share one bucket.
7. Cookie deleted or expired mid-session: the app goes to the sign-in page silently (alert region empty, no "Your session ended"). A half-typed saved number is lost. After sign-in it lands on People rather than the page the user was on. Screenshots: `shots/401-cleared.png`, `shots/401-mid.png`. The 35 s home poll also redirects silently. (Server restart mid-session is fine: the session survived.)
8. Voice message player failure says "The voice message could not be played. It may have been deleted." for every failure. The server's own reason ("Could not reach Twilio to fetch the message." / "Try again in a minute.", 502) is not shown. `public/app.js` line 371. Screenshot: `shots/player-fail.png`.
9. Delete-everything result says "Deleted 12 calls, 0 voice messages ..." when a voice message could not be deleted from Twilio now and was queued for retry. The user is told nothing about the queued one, while the dialog promised voice messages are deleted from Twilio too.
10. Family code is case- and format-sensitive: lower case, spaces instead of dashes, or no dashes are all rejected with "not right". It is meant to be read out loud.
11. A family session can open the setup wizard routes (`#/p/R/setup/4` and on) and sees admin buttons ("Connect this number", fallback steps) that only fail with 403 or are silently ignored on PATCH. Hide them for family sessions.
12. `normalizeNumber` accepts `+1555111222` (a "+" number needs only 8 to 15 digits), so a malformed US number can be saved as a trusted contact and never match. `src/phone.ts` line 14.
13. Demo "Type your own": submitting an empty reply does nothing and says nothing (stays on the first question). `site/app.js` onReply `if (!text) return`.
14. Demo live-key mode failures are not plain: "(Failed to fetch)" for a network or CORS failure and "the model provider answered 401" for a bad key. It does fail open and says so, which is good. `site/app.js` lines 217 and 289. Suggest "Your key was not accepted" and "Could not reach the provider".
15. Call detail "Warning signs" repeats the same finding twice when the model and the keyword rules both flag it (for example "gift cards" and "asked for gift cards"). Screenshot: `shots/calls-block-390-light.png`.
16. Setup step 4 with Twilio unreachable shows the red "stop" notice "could not tell whether your Twilio account is a trial account ... callers would hear Twilio's trial message" next to "could not find this number". It is a connection failure, not a trial account; the first line should say Twilio could not be reached.

## Passed

Login and API
- Wrong password: plain message, 401. Right password: cookie `gl_session` HttpOnly, SameSite=Strict. Empty password: "Type the password or family code first." Rate limit: 429 and plain message at 390 and 1280, light and dark, no overflow.
- First run with no people: "No one protected yet. Add the person you want to protect." with one clear button.
- Create person validation (empty, bad phone, same number, 61-char name, duplicate GuardLine number 409). Phone formats: `555-222-3333`, `(555) 222 3334`, `+1...`, `1 555...`, `555.222.3337`, international `+44...` accepted; `911`, `abc`, empty, an extension are refused with a plain sentence; duplicates in any format give 409 "already saved" (also in the UI).
- Facts: add, 200-char limit (input maxlength 200), delete. Settings: visibility, alert-forwarded, retention (0, 400, 1.5 refused), ntfy server https only; values persist after reload.
- Cross-origin writes refused (403). Bearer secret works, wrong one 401. Unknown person id 404.
- Family session: sees only its own person; another person's id gives 404 for read, patch and delete-data; create, delete, family-code, connect and auto-fallback give 403; cannot widen visibility (HEAD); old code stops working after a new code or removal; `#/people` and `#/setup/1` bounce to its own home.
- Remove person needs the typed name; family code stops working afterwards.

Calls (real server, simulated Twilio)
- Unsigned webhook 403. Unknown dialled number: spoken "not set up" and hang-up.
- Saved number and emergency number: straight `<Dial>`, logged `whitelisted` (trusted and emergency), no transcript.
- Screened calls over a real `/media-stream` socket: approve gives `forwarded`, reject plus red flag gives `blocked`, "accident, hospital" gives `held`/`emergency_claim` with no screener round, vague gives `held`, voice assistant dropping gives `held`/`error`, screener HTTP 500 gives `held`/`error`. Each stream was dropped by the server within about 200 ms once Twilio's update failed (fail open works).
- Hang-up after speaking is logged `hung_up`; the next call from that number gets the callback rule (put through with caution, whisper kind held); the third is screened again. A silent hang-up is not given the callback.
- Consent: 1 records consent, 3 repeats the question, empty or other digits end quietly, 2 records the decline; a declined person's calls ring straight through with no record; resuming works. Whispers: forwarded, held and unknown person are well formed.
- Stream with a bad token or no start is closed. Recording callback attaches a voice message only to a matching call with a valid RE sid and duration of at least 1 second.
- Dashboard calls list renders every outcome (stopped, caution, put through, hung up, saved, voice message) at all four viewport and theme combinations, no horizontal overflow, no console errors, HTML in caller text is escaped (no XSS from names).

Dashboard
- Wizard steps 1 to 9 render, validation messages are plain ("Please fill in their first name.", "Choose the carrier first ..."), the Twilio-failure states on step 4 (when reached through People) show plain text, the manual TwiML steps and Continue anyway. Test alert, connect and auto-fallback failures all give plain messages.
- Saved numbers add, duplicate, bad number, remove with a confirm dialog (Escape closes it); delete-all dialog and the typed-name remove dialog. Dialogs use showModal and focus starts on Cancel.
- Focus moves to the page title on every route, page titles update, skip link present, no unlabeled inputs, landmarks are header, nav "Main", main. Server restart mid-session kept the session.

Demo site
- All 10 scenarios play to the right result (3 stopped, 5 put through, 2 caution, emergency never stopped); all 12 sample call details render; the "type your own" anchor works.
- Type your own offline: scam keywords give "put through with a caution" and list the words found, normal call gives "put through", emergency gives the emergency caution, HTML in replies is escaped. The offline mode never blocks.
- Live mode with a bad address, an unreachable address and a TLS failure all fail open ("put through with a caution", and the page says that is what the real product does).
- No overflow or console errors at 390 and 1280, light and dark; reduced motion honoured (`sleep(reduceMotion ? 0 ...)`, scroll behaviour). Skip link, one h1 per view, labeled inputs, nav landmark, tab order follows reading order.
