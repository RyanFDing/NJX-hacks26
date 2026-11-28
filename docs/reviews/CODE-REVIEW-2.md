Code review 2: 12 findings (2 blocker, 2 major, 8 minor)

Scope: `git diff 87d4627..HEAD -- src public/app.js site/app.js site/dashboard-src` on branch `finish`. I read every changed file and ran throwaway probes (vitest against the real modules, a seeded local server driven by Playwright Chromium, and the static sample dashboard driven by Playwright). `npx vitest run` passes before and after: 17 files, 218 tests. Nothing in the repo was changed except this file. No calls went to Twilio or OpenAI.

## Blockers

### B1. A saved or emergency number that calls again within 90 s of an unanswered ring gets a voice-message prompt and never rings her
- **Where:** `src/twilio.ts:114-124` (the repeat guard), `src/db.ts:400-403` (`recentUnansweredSaved`), `src/twilio.ts:234-238` (`answered` is set only on `completed`/`answered`).
- **Scenario:** the hospital (an `emergency` contact) or her daughter rings. She is slow to the phone, or busy, or presses decline. Twilio's 18 s `<Dial>` ends as `no-answer`, `busy` or `failed`, and the row keeps `answered = 0`. The caller does what people do in a hurry and rings again within a minute and a half. `recentUnansweredSaved` is true, so the second call is sent to "They aren't able to answer right now... leave your name" and logged as `missed`. Her phone never rings. Under her default visibility the `missed` row is private (`detailsKept` returns false for `missed`), so the family gets no push about the message either. On route B the guard fires the same way, even though route B has no carrier hand-back to guard against. Probes P1 and P1b showed this for a trusted number and for an emergency number. That breaks "emergency and saved numbers always pass".
- **Smallest fix:** the hand-back the guard was written for (FAIL-OPEN-REVIEW M5) arrives while the first `<Dial>` is still connected to her carrier, so match only a dial that is still running. In `/voice/after-dial`, mark the row as done for every `DialCallStatus` (set the flag in every branch, not only `completed`; renaming `answered` to something like `dial_ended` would make that clearer). Keep `answered = 0` in `recentUnansweredSaved` so it then means "still ringing". Also skip the guard when `r.route === 'B'`.

### B2. Opening step 8 on a number that is already on marks the latest real call as "Your test call" and says the test call arrived
- **Where:** `public/app.js:1382` (`let since = wiz.stepStart[rid] || storeGet(key) || rec.live_at;`), `public/app.js:1491-1495` (takes `calls[0]` and POSTs `/calls/:id/test` at once). The usual way in is `public/app.js:467`: the home page shows "If you think calls are missing, make a test call (setup step 8)" whenever the week's count is 0.
- **Scenario:** in a new tab (no `sessionStorage`), `since` falls back to `live_at`, so the newest call since go-live counts as "the test call". Verified in Chromium against a seeded server: a real `held` call from about 2 hours earlier showed "The test call arrived... put through with a caution", got `is_test = 1`, and the caution banner on home went away. The natural path makes it worse. After setup the only call is usually the family's own test, which is left out of the week's count, so the week shows 0 checked. Home then suggests "make a test call". Step 8 reports the old test as a new success right away, while the admin is trying to find out whether calls are reaching GuardLine. A real stranger's caution call can also be relabelled as the family's own call, which hides it from the banner and the weekly summary. The record then claims something that did not happen. The same thing happens without a new tab: `wiz.stepStart[rid]` survives in the same tab after the first setup.
- **Smallest fix:** drop `|| rec.live_at` and always start the wait at "now" when step 8 opens on a person who is already live. Mark a call as the test only after the admin answers "Yes" to "Did the phone ring?", and only if `c.created_at >= since`. Server-side safety net: in `markTestCall`, refuse calls older than about 15 minutes.

## Major

### M1. The in-memory setup-call marker hangs up on a real caller's call that her carrier hands back
- **Where:** `src/twilio.ts:59`, `src/setup-calls.ts` (2-minute window, keyed only by GuardLine number, never cleared).
- **Scenario:** she is live and the family uses "Ask Mom on the phone" (the visibility call). For the next 2 minutes, any call GuardLine puts through (from the GuardLine number) that she does not answer comes back from the GuardLine number, and gets `<Hangup/>`. She is very likely not to answer, because she is on the GuardLine call. The caller is cut off with no voice-message offer. The row still says "Put through", with no note. Probe P2: with a `held` call logged a moment earlier and `noteSetupCall` run, the hand-back got `<Response><Hangup/></Response>`.
- **Smallest fix:** clear the marker in `router.post('/setup-call')`. That webhook runs only when she picked the setup call up, so after it nothing can come back. In `handleIncomingCall`, use the setup-call hangup only when no call was put through (`forwarded`/`held`/`whitelisted`) in the last 3 minutes. Otherwise fall through to the existing loop-guard voice message.

### M2. During shutdown, new calls still start screening, and nothing fails them open
- **Where:** `src/index.ts:146-158`, `src/ws-handler.ts:40-42`.
- **Scenario:** `failOpenAll()` takes a snapshot of `active`. For up to 5 s the server keeps accepting webhooks and media streams, and `server.close()` comes only after that. A call whose `start` arrives in that window, or while `server.close` waits, is never redirected. `process.exit(1)` at 15 s kills its socket. That is exactly the untested "does Twilio run the fallback `<Dial>` after an abnormal close" path M4 was meant to avoid.
- **Smallest fix:** set a `draining` flag in `ws-handler` before `failOpenAll()`. While it is set, close any socket that sends `start`: a clean close sends Twilio on to the TwiML's fallback `<Dial>`, the path the M3 fix relies on. Call `server.close()` before the await, not after, so no new webhooks come in.

## Minor

### m1. The record, push and banner say "with a caution" when she heard none
- **Where:** `src/call-flow.ts:196-198` (restart path: a bare `<Dial>` with no whisper, saved as `held` plus a `held` push), `src/call-flow.ts:226-235` (Twilio REST failure: "rang her directly without the caution", also `held`), `public/app.js:591` ("Mom heard a warning on the call").
- **Scenario:** a deploy happens mid-call. The family gets "GuardLine put a call through to Mom with a caution", and the home banner says she heard a warning. She did not.
- **Smallest fix:** give these rows their own `decision_source` (for example `restart`, and `error` with no whisper). Leave out "heard a warning" for them in the banner, and send an alert worded "rang her without a check".

### m2. A clean put-through under "concerns" whose redirect fails is saved as `held` with an empty number, so its details are hidden
- **Where:** `src/call-flow.ts:254-257` (`caller_number: minimal ? ''`), `src/call-flow.ts:227-234` (`...record, outcome: 'held'`), `src/api.ts:55`.
- **Scenario:** probe P3. The row is `held`, `caller_number ''`, and `publicCall` returns `details_kept: false`. The family gets a `held` push. The row reads "Put through · No details kept (Mom's choice)", and the caution banner shows "Unknown number".
- **Smallest fix:** in the failure branch, rebuild the record with `minimal = false` (the outcome is now `held`, which keeps details), for example by passing the new outcome into `record()`.

### m3. Pressing nothing on the visibility call never starts the 30-day pause
- **Where:** `src/twilio.ts:226` (the last branch), `src/twiml.ts:111` (`<Gather>` with no `actionOnEmptyResult`).
- **Scenario:** Twilio does not POST the action when no digit is pressed. It falls through to the `noKey` line, so `visibility_declined_at` is set only for digit 2 or a stray key. The family can ring her again at once. This is arguably right for an answering-machine pickup, but it does not match the comment and PSYCH-SETUP-WALK M6.
- **Smallest fix:** decide which you want. If "no key" should count, add `actionOnEmptyResult="true"` to the visibility `<Gather>` and handle `Digits === ''` (but not on an answering machine). Otherwise update the comment.

### m4. The Settings "ask" poll fires on an old decline
- **Where:** `public/app.js:894`.
- **Scenario:** `visibility_declined_at` is older than 30 days, so the button shows. 3 s after "Call now", the poll sees the old value and re-renders. The "GuardLine is calling Mom's phone" status disappears while the phone is still ringing.
- **Smallest fix:** note `rec.visibility_declined_at` before the call, and re-render only when it changes or `visibility` becomes `all`.

### m5. Home says "Calls don't reach GuardLine yet" once retention has emptied the call list
- **Where:** `public/app.js:579-580` (`reaching = rec.route !== 'A' || calls.length > 0`).
- **Scenario:** route A with 7-day retention and a quiet week, or right after "Delete everything". A working setup is shown as unfinished, and family members are told to ask for step 8 to be finished.
- **Smallest fix:** store a `first_call_at` (or `reached_at`) on the recipient that deletes do not clear, and base `reaching` on it.

### m6. "Nothing to do" shows next to "Screening has stopped working"
- **Where:** `public/app.js:580` (`allQuiet` ignores the service status drawn in `svc`).
- **Smallest fix:** leave out the `allQuiet` notice while `serviceStatus().ok === false`.

### m7. The manual TwiML Bin backup still loops on a hand-back
- **Where:** `src/twiml.ts:121` (`fallbackTwiml`, `timeoutSeconds: 25`). FAIL-OPEN-REVIEW B1 fixed only the Studio flow.
- **Scenario:** the server is down, she does not answer, and her carrier's no-answer timer is under 25 s. The carrier hands the call back from the GuardLine number, and the static bin dials her again until the carrier gives up. The caller is never offered a message.
- **Smallest fix:** use `timeoutSeconds: 18`, as every other ring does, so Twilio gives up before the carrier forwards.

### m8. The sample dashboard's counts differ from the server's after the new `is_test` rule
- **Where:** `site/dashboard-src/mock-api.js:108-114`.
- **Scenario:** after step 8 in the sample, Walter's home shows "1 checked, 1 put through with a caution" for the test call. The real server leaves out `is_test`, `whitelisted` and `missed`, and would show "has not checked any calls this week" with the step 8 link. Otherwise the sample works: Playwright ran people, step 8 (consent, then the test call, then the `/test` POST), the Settings visibility ask and home, with no console errors.
- **Smallest fix:** in the mock's `summary`, filter `!c.is_test && c.outcome !== 'whitelisted' && c.outcome !== 'missed'`, and count `put_through` as `forwarded` only.

(Also small: `src/ws-handler.ts:68-69` uses the first `X-Forwarded-For` entry, which the client controls, when `TRUST_PROXY` is set and there is no `Fly-Client-IP`. On a non-Fly proxy, the per-address cap can then be dodged. Use only `Fly-Client-IP`, or the last hop. Not counted above.)

## Checked, no finding
- **Migrations on an existing database:** probe P4 started from the original hackathon `calls` table with a row, then ran `initDb` twice. `answered` and `is_test` were added with default 0, and so was `visibility_declined_at`. `logCall`'s `INSERT OR REPLACE` resets them, but no path re-logs a row once they are set.
- **`secure_delete` and `wal_checkpoint(TRUNCATE)`:** both run synchronously and inside a try. A busy checkpoint returns instead of throwing. No effect on backups or reads. Nit: `purgeDeleted` sits between the doc comment of `deleteRecipientData` and that function (`src/db.ts:278-282`).
- **WebSocket cap and signature behind Fly:** with `TRUST_PROXY=1` (set in `fly.toml`) the address seen is `Fly-Client-IP`, which is Twilio's media server, not the Fly proxy. "Unstarted" lasts only until `start` (milliseconds), so 3 per address is very unlikely to refuse a real stream. A refused stream closes and Twilio runs the fallback `<Dial>` (fail open). Without `TRUST_PROXY`, every socket shares the proxy's address and the cap of 3 becomes global for unsigned sockets. That is still fail open.
- **Gating on `session.updated`:** the GA and beta Realtime APIs both send `session.updated` in reply to `session.update`. If a provider sent only `session.created`, every call would fail open after 5 s with a caution, and `noteServiceFailure` would raise the "screening is not working" push. That is safe and visible, not silent.
- **Family session against server 403s:** in Chromium with a real family code, I visited home, calls, contacts, facts, settings, the card, people and setup. The only controls shown were "Call Mom", "Save settings" (sends `alert_forwarded` only, which the server allows), "Send a test alert" and "Print this card". Setup and people routes redirect home. No 403s. (The test alert returned 502 only because the sandbox cannot reach ntfy.)
- **Hash routes:** the family redirect regex covers `#/setup/n` and `#/p/x/setup/n`. The skip link is handled in both apps. The `doneGen` re-render cannot loop.
- **Sample dashboard:** `site/dashboard` matches `public/` and `dashboard-src` byte for byte. The mock handles the new `/calls/:id/test` route.

Probes (throwaway): `/tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/cr2/` (`probe1.test.ts`, `server.ts`, `pw1.mjs`, `pw2.mjs`, `pw3.mjs`).
