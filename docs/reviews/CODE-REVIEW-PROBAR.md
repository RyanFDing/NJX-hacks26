Code review: 10 findings (0 blocker, 3 major, 7 minor)

Scope: `git diff e12a7d5..HEAD -- src public/app.js` on branch `finish` (HEAD d49cc72). This leaves out everything already in docs/reviews/QA-PASS-3.md and docs/reviews/SECURITY-REVIEW.md. Each finding was checked by reading the code. Findings 1, 2, 3, 4 and 6 were also reproduced with throwaway vitest probes in the scratchpad (signed webhooks, fake Twilio control, no real Twilio, OpenAI or ntfy calls). The repo was not edited apart from this file, and `npx vitest run` passes (200/200).

Things checked and found fine: TwiML escaping in `setupCall` (every sentence goes through `say`/`xmlEscape`, and the action URL is escaped). `/voice/setup-call` and `/voice/visibility` sit behind the Twilio signature middleware. `setup/call-her` and `go-live` are admin only. `/presets` and `/service-status` need a session. `go-live` refuses after a decline and refuses a string `"true"`. Under `never_stop`, nothing after gate 5c can still stop a call. The not-live loop guard ends with a spoken line and does not ring her again. The `live_at` migration keeps people who were already screened live. The weekly summary does not double-send unless two sweeps overlap (only if retention runs for more than an hour).

## Major

### 1. A message left on a call that was put through (saved number, clean call or caution call) sends a loud push that says the caller was stopped, and the family cannot play the message
- Where: `src/twilio.ts:227`, `src/alerts.ts:45` (and the dashboard heading `public/app.js:560`, "Voice messages from callers GuardLine stopped").
- Scenario (reproduced): live person with the default "concerns" visibility. A saved number (route B, or route A when her phone is off or busy) or a cleanly put-through caller rings her through `forwardCall(... actionUrl: /voice/after-dial)`. She does not answer, so `after-dial` offers a voice message on the same CallSid, and the caller leaves 12 s. `/voice/recording` finds the row with outcome `whitelisted` or `forwarded`. That is not `missed`, so the server sends `deps.alert('voicemail')`: a high-priority push saying "A caller GuardLine stopped left a message for Mom. Listen in case it's real." Then `GET .../calls/CA9/voicemail` returns 403 "private by Mom's choice". Three problems:
  - The push says the call was stopped when it was not.
  - It tells the family about a message that the new PSYCH-6 M4 rule says stays private.
  - The family cannot listen to it.
  For a `held` (caution) call the message can be played, but the push still says "stopped".
- Smallest fix: in `/voice/recording`, push only when the family is allowed to see the message: `if (detailsKept(r, call)) deps.alert(call.outcome === 'blocked' ? 'voicemail' : 'voicemail_put_through', r)`. Add a second wording for put-through calls ("A caller who could not reach Mom left a message"), or pass the outcome to `buildAlert`. Change the heading at app.js:560 to "Voice messages".

### 2. A family session can no longer save Settings at all
- Where: `public/app.js:788` (the form always sends `weekly_summary`), `src/api.ts:223` (QA-3 #6 fix: any family PATCH carrying `weekly_summary` is a 403).
- Scenario (reproduced): sign in with a family code, open Settings, change "Keep call history for" or the put-through alert, and press Save. The PATCH body is `{alert_forwarded, weekly_summary, retention_days}`, and the server answers 403 "Only the person who set up GuardLine can pause it or change these settings". docs/API.md says family may change `alert_forwarded` and `retention_days`, but they now cannot change either.
- Smallest fix: in the form submit, add `weekly_summary` only when `admin` (`...(admin ? { weekly_summary: weekly.checked } : {})`), and hide or disable the weekly checkbox for family. The other option is to let family change `weekly_summary`, since it only affects pushes to them.

### 3. The setup call tells her "GuardLine is not turned on" when it is on
- Where: `src/twilio.ts:164` (no key on `/voice/consent?via=setup`), `src/core/lines.ts:60` (`consentNoKey`). It can be reached from `public/app.js:1351`: the "Call Mom now" button stays on step 8 after the fallback turned the number on.
- Scenario (reproduced): the family uses "I can't call Mom now. Turn it on and ask on the first call" (`go-live` with `without_consent:true`, so `live_at` is set and `consent_at` is null). Later, with Mom beside them, they press "Call Mom now". Mom hangs up or presses nothing. She hears "No key was pressed, so GuardLine is not turned on. Your phone is just as it was." `live_at` is unchanged, so GuardLine keeps answering and screening her calls while she has just been told it is off. The same false line plays if a consented, live person is called again with purpose `consent`.
- Smallest fix: choose the no-key line from the current state. If `r.live_at`, say "No key was pressed, so nothing has changed. GuardLine is still on until you say yes or no", or hang up silently. Alternatively, hide `callBtn` on step 8 once `live_at` is set.

## Minor

### 4. An unanswered or rejected setup or visibility call comes back as a phantom "missed" call with a recording of GuardLine's own prompt
- Where: `src/api.ts:433` (`placeCall` from `guardline_number`), `src/twilio.ts:70-84` (loop guard).
- Scenario (reproduced via the loop guard): a live person on route A. The admin presses "Ask Mom on the phone" (visibility), and Mom rejects the call or lets it ring out. Her carrier's no-answer or busy forwarding sends the call to the GuardLine number with From = GuardLine number. The loop guard logs a `missed` row (caller `unknown`, or the number of a call put through in the last 3 minutes, such as the step-8 test call). It then answers with `<Record>`, which records the setup call's own visibility prompt as "a voice message". The calls list shows "A caller left Mom a voice message". With visibility `all`, the family also gets a voicemail push.
- Smallest fix: keep the outbound CallSid from `client.calls.create` (or put a marker in the setup URL) and have `handleIncomingCall` answer `<Hangup/>` without logging when `ParentCallSid` or the forwarded call matches a setup call placed in the last 2 minutes. A simpler fix is to pass `machineDetection`/`timeout: 20`, shorter than carrier forwarding.

### 5. A failed weekly summary is lost, and a non-Latin-1 label means it is never delivered
- Where: `src/weekly-summary.ts:23-24`, `src/alerts.ts:25,35`.
- Scenario: `last_summary_at` is written before `send`. `sendAlert` never throws; it returns `false`. So an ntfy outage or a 5 s timeout drops that week's summary without a retry. The new summary titles are the first titles that contain the label, and the label goes into the `Title` HTTP header. A label such as "奶奶" or "Бабуля" makes `fetch` throw ("Cannot convert argument to a ByteString", verified with Node's `Headers`), `sendAlert` returns false, and the summary is marked sent every week but never arrives.
- Smallest fix: keep `who` out of the title (as every other alert does) or RFC 2047-encode it. Write `last_summary_at` only when `await send(...)` returns true.

### 6. After a pause, the first summary says "a quiet week ... good news" for a week GuardLine was off
- Where: `src/weekly-summary.ts:20`.
- Scenario (reproduced): the person is paused for 12 days, so nothing is kept. The admin turns GuardLine back on, and `go-live` sets `live_at` to now, but `last_summary_at` is 12 days old. Within the hour, the push says "No calls from unknown numbers reached GuardLine for Mom this week. That is good news." The week was not screened.
- Smallest fix: `since = Math.max(Date.parse(r.last_summary_at ?? r.live_at), Date.parse(r.live_at))`, so the next summary comes a full week after going live again.

### 7. Every "missed" row without details says a voice message was left, even when none was
- Where: `public/app.js:502`, `public/app.js:622`.
- Scenario: the loop guard logs `missed` before the caller decides whether to record anything. A caller who hangs up at the beep still shows as "A caller left Mom a voice message. Nothing is shown unless Mom shares it."
- Smallest fix: use `c.has_voicemail` (it is still returned in the redacted shape). If it is false, say "Mom did not pick up a call GuardLine had put through."

### 8. The summary counts messages that are private under her default
- Where: `src/db.ts:406` (`getSummary`), used by the new weekly push and the dashboard summary.
- Scenario: under "concerns", a cleanly put-through caller she did not answer (the after-dial path, outcome `forwarded`) leaves a message. That message is 403 to the family, but the weekly push says "1 message left", which tells them a private message exists.
- Smallest fix: count `vm` only for outcomes the family can see (`blocked`, `held`, `hung_up`, or all outcomes when `visibility='all'`), using the same rule as `detailsKept`.

### 9. The no-details call shape still shows how a call was decided
- Where: `src/api.ts:69` (redacted `publicCall` returns `decision_source`).
- Scenario: under "concerns", a call from a saved emergency number is listed with `outcome:'whitelisted', decision_source:'emergency'`. A family session reading `/calls` learns that the hospital or emergency number called her. That is a detail she did not share. The UI does not show it, but the API returns it.
- Smallest fix: set `decision_source: null` in the redacted branch.

### 10. Changing her real number keeps the old yes and keeps screening on
- Where: `src/api.ts:200` (admin PATCH `real_number`).
- Scenario: a live person with consent. The admin changes `real_number` (a new phone, or a typo fixed after setup). `live_at` and `consent_at` stay set, so GuardLine screens and rings the new number at once. Nobody on that phone pressed 1, which breaks the rule that a number is not live until she says yes.
- Smallest fix: when `patch.real_number` differs from the current number, also set `live_at: null, consent_at: null`, and have the dashboard send the admin back to step 8.
