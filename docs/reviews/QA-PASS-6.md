QA: 3 issues (0 blocker, 0 major, 3 minor)

Sixth QA pass, branch `finish`, HEAD c051f9d, tree untouched except this file. Real server (`npx tsx src/index.ts`, fake env, port 4231), a scripted fake Realtime socket, a fake screener, a local Twilio REST stand-in (it can fail every call or answer 21220) and signed webhooks (`getExpectedTwilioSignature`) with real `/media-stream` sockets. Playwright Chromium at 390x844 and 1280x800. Scripts and screenshots: /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa6/ (`shots/`). Two people (Margaret route A, Walter route B), a third (Carol) for the "never called" case. No call went to Twilio or OpenAI.

## Minor

### 1. A call rung through unchecked after a Twilio failure still reads "Put through with a caution" on its own page
Steps: set the Twilio stand-in to fail (500 on every call update), put a screened `approve` call through the real `/media-stream` (row: `held`, `decision_source: direct`). Open the call from Home.
Expected: the call page matches the banner and the push ("A call was not checked", "rang Mom without a check"); Mom heard no caution.
Actual: Home banner "A call was not checked" and the push "GuardLine: a call wasn't checked" are right. The call page badge says "Put through with a caution", the reason reads "GuardLine meant to put through this call (put through) but could not reach Twilio, so it rang her directly without the caution.", and the page then says "Call Mom / Ask how Mom is first." (the advice for a caution she did hear). The call list uses the same badge.
Where: `public/app.js:27` (`OUTCOME_LABEL.held`, no `direct` case), `public/app.js:670` (the "Ask how ... first" line), `src/call-flow.ts:234` ("(put through)" printed raw).

### 2. Returning to step 8 in the same tab presents the newest call (a real stranger) as "The test call arrived"
Steps: do step 8 in one tab (the wait start is kept in `wiz.stepStart`). Later a stranger's call is stopped. Leave to Home and open step 8 again in that tab.
Expected: waits for a new test call (as a new tab and a new browser do).
Actual: "The test call arrived. Stopped from (555) 999-0102" with the "Did Mom's phone ring?" question; answering Yes marks the stranger's call as `is_test` (hidden from the banner and the week counts). The CODE-REVIEW-2 B2 fix (mark only after Yes) holds, but the same-tab path still offers the wrong call. The server safety net asked for in B2 is not there: an admin POST `/calls/:id/test` on a call hours old returned 200.
Where: `public/app.js:1385-1387` (`wiz.stepStart` survives), `public/app.js:1497-1500` (takes `calls[0]`), `src/db.ts:395` (`markTestCall` has no age limit).
Suggest: start the wait at "now" each time step 8 opens for a live person, and refuse test marks on calls older than about 15 minutes.

### 3. A family session PATCH of an admin-only field answers 200 and changes nothing
Steps: sign in with a family code. `PATCH /api/recipients/:rid {"real_number":"555 777 8888"}` (also `name`, `ntfy_server`, `declined_at: null`).
Expected: 403 like `live`, `preset` and `retention_days` (the dashboard never sends these).
Actual: 200 with the unchanged record. Nothing is changed (checked as admin afterwards), so no data risk; only a misleading success.
Where: `src/api.ts:200` (admin-only fields are skipped inside `if (admin)`, only the later block returns 403).

## Passed

1. Family-code session (390 and 1280, Home, Calls, a call, Saved numbers, Secret question, Settings, Card, People, setup URLs): setup and people routes redirect Home; no add or remove for saved numbers or facts (the "only the person who set up GuardLine" text instead); no trust button, no ask, no pause, no preset, retention, weekly summary, delete, family-code or backup controls; the only controls are "Call Mom", "Save settings" (sends `alert_forwarded` only), "Send a test alert" and "Print this card". No 4xx in the console except the 401 before sign-in. Every other route checked by API as the family session: delete-data, delete person, contacts POST and DELETE, facts, family-code, go-live, call-her, trust, test mark, backup, doctor, create person all 403; `visibility: all` 403; person B 404; `live`, `preset`, `weekly_summary` and `retention_days` 403.
2. Delete everything, then download the backup: before, the backup held the transcript text ("gift cards" x4, the caller number, the facts); after `delete-data` the downloaded copy, the live file and the WAL held none of it. Another person's data in the same file is untouched.
3. Saved numbers, route A and B, trusted and emergency: first call rings (18 s, after-dial); no-answer after-dial offers the voice message; calling back within 90 s rings (A and B); redial after "completed" rings; a call handed back from the GuardLine number during the ring gets the message offer; on route A a saved redial during the ring gets the message offer, on route B it rings.
4. Setup call picked up, then a real caller put through (saved number and a screened `forwarded` call) and handed back from the GuardLine number: voice-message offer, not a hang-up. A setup call that rang out and was handed back: hang-up, no record.
5. Step 8: new tab or new browser waits ("Waiting for the test call"); a call that arrives is not marked while unanswered or after "No"; marked only after "Yes" (and "Finish setup" enabled only then). See minor 2 for the same-tab case.
6. Twilio REST failure on the redirect: row `held` with `decision_source: direct`, details kept, push title "GuardLine: a call wasn't checked" (high), banner heading "A call was not checked" and "GuardLine had a problem, so it rang Mom without a check." (see minor 1 for the call page).
7. SIGTERM mid-call: the call was put through directly (`held (direct)`, same push), the listener closed at once (new webhooks and streams refused). Note: with the stand-in the stream socket stays open after the redirect, so the process only left after the 15 s forced exit. Real Twilio closes the stream on redirect, and `fly.toml` allows 20 s.
8. Idle sockets: 3 idle from one address stay open, the 4th is closed at once ("too many unstarted connections from one address"); all close after 5 s. A real stream with a Twilio-signed handshake during the flood is accepted and screened normally; an unsigned one during the flood is refused (fails open); after the idle sockets expire an unsigned real stream works.
9. Home after delete-everything on a person who had calls: no "Calls don't reach GuardLine yet" (shows the quiet-week text and no call list); step 9 lists no "Test call: not done". A live route A person who never got a call still gets "Calls don't reach GuardLine yet" with the step 8 link (admin) or "Ask the person who set up GuardLine..." (family).
10. Public site and sample dashboard (`npm run build:site`, served under `/NJX-hacks26/`, 390 and 1280): index, launch kit, dashboard (people, Home, a call, saved numbers, secret question, Settings, card, step 8, step 9) have no horizontal overflow, no console errors, no failed requests, no external requests, no broken images. Sample step 8: "Call Dad now", the yes arrives, the phone and test sections appear, the test call arrives; Home then counts no checked calls (the m8 fix).
Also from 1100 and CODE-REVIEW-2: changing the real number resets visibility to "concerns" (and live and consent); changing the ntfy server drops the token; the manual TwiML Bin fallback timeout is 18 s; the label hint says "not their name"; delete-everything wipes bytes (secure_delete and checkpoint).
