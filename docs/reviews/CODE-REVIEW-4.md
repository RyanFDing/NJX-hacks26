FOR THE MAIN SESSION: read this and fix the two MAJOR findings. M1 is the caution push claiming she took a call before her phone has rung. M2 is step 8's "Try the test again", which the page never picks up. The reproducing scratch tests are in the reviewer's scratchpad and are not in the repo. The scenarios are described below.

# CODE-REVIEW-4: changes since 44dd572

Scope: `git diff 44dd572..HEAD -- src public site/app.js site/dashboard-src site/index.html scripts tests` (20 files, +166/-117).

Baseline:
- `npm test`: 224 passed.
- `npm run typecheck`: clean.
- `node scripts/check-dashboard.mjs`: all checks passed. It changes no files.
- `npm run check:site` was not run, because it rebuilds `site/dashboard/` inside the repo.
- No repo files were edited.

Scratch tests are in `/tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/cr4/`:
- `cr4.test.ts`: summary counts, the weekly window, and markTestCall on a direct call.
- `cr4-held.test.ts`: when the caution push is sent.
- `step8-direct.mjs`: Playwright, step 8 with an unchecked test call.

To run them:
- Vitest: `npx vitest run --root <that dir> --config /home/user/NJX-hacks26/vitest.config.ts --silent=false`
- Playwright: `node <that dir>/step8-direct.mjs`

**Counts: 0 BLOCKER, 2 MAJOR, 3 MINOR.**

No fail-open regressions were found. The only change to `src/call-flow.ts` is the text of a reason. No caller names or numbers were added to any alert or summary.

## Status of the CODE-REVIEW-3 fixes (commit 2772d71)

| Item | Status |
|---|---|
| M1 weekly summary gap | **Fixed.** `getSummary(…, from)` counts from `since`. With 30 minutes of slack, a sweep 20 minutes early still sends. Two weeks in a row neither lose nor double-count a call (scratch `cr4.test.ts`). |
| M3 step 8 unchecked test call | **Partly fixed.** The server refuses to mark a direct call as the test: `POST …/calls/CAdir/test` returns 404 (verified). The notice now says "Put through, not checked". But the retry the notice asks for is never detected. See **M2** below. |
| m1 `sureText` for direct calls | Fixed. `sureText` returns `''` for direct calls. |
| m2 `not_checked` in getSummary | **Fixed.** A direct held call counts as `not_checked: 1`, with `checked: 0` and `caution: 0`. Calls with a null `decision_source` are still counted as checked. Verified in `getSummary`, in `/summary` and in the push text ("2 calls checked · 1 stopped · 1 with a caution · 1 not checked (GuardLine had a problem)"). |
| m3 parent page wording | Better, but one exception is still missing. See **m1** below. |
| m5 time zone from settings | Fixed. The settings page sends the time zone only for an admin when `rec.time_zone` is null. `toPublicRecipient` includes `time_zone`. `time_zone` is in the PATCH `adminOnly` list. |

---

## MAJOR

### M1. The caution push says she "took a call" and "heard a spoken caution" before her phone has even rung (verified)
`src/alerts.ts:44`, copied in `site/app.js:158` and pinned by `tests/alerts.test.ts:30`

**What goes wrong.**
- The new `held` text is: "Mom took a call GuardLine wasn't sure about, and heard a spoken caution first. If Mom may still be on that call…".
- The push is sent when GuardLine decides, at the same moment the ring to her starts:
  - `src/call-flow.ts:214`, right after `updateCall`.
  - `src/twilio.ts:105` (STIR failure path).
  - `src/twilio.ts:135` (callback rule).
- She hears the caution only if she picks up, because it is a `<Number url>` whisper.
- If she does not answer, is busy, or the caller hangs up during the ring, nothing in the push is true. The old text ("GuardLine put a call through to Mom with a caution") was true.

**Scenario** (scratch test `cr4-held.test.ts`):
1. A caller who spoke and hung up earlier calls again, so the callback rule applies.
2. `alert('held')` is sent while the TwiML is returned.
3. Twilio then posts `after-dial` with `DialCallStatus: no-answer`.
4. The call record says "…put through with a caution. Her phone rang and was not picked up."
5. The family already has a high-priority push saying she took the call and heard the caution. If the caller leaves a message, the next push is "A caller left Mom a message after Mom did not pick up." The two pushes contradict each other.

This is the most common alert GuardLine sends. Older parents often leave unknown calls unanswered.

**Smallest fix.** Describe what GuardLine did, not what she did:
- Push text: "GuardLine put a call through to ${who} with a spoken caution first, because it wasn't sure about the caller. If ${who} may be on that call, phoning now is a good idea. Details are in the app."
- Update `site/app.js:158` and `tests/alerts.test.ts:30` to match.
- The home caution notice has the same problem from before this diff: "${L} heard a warning on the call." at `public/app.js:602`. It could become "GuardLine put it through with a caution."

### M2. Step 8 asks for a second test after an unchecked call, but never notices the second call. It still offers "Finish setup" (verified with Playwright)
`public/app.js:1513-1521`

**What goes wrong.**
- The first call in the wait sets `shown = true` and `wiz.testSeen[rid] = true`, whether or not it is direct.
- `poll` only shows a call while `!shown`. So after a direct call, the page stops looking at calls.
- The notice says "GuardLine had a problem and did not check this call. Try the test again." But a retry is never shown and so can never be marked as the test.
- The "Did the phone ring?" question is still shown. Answering Yes turns on "Finish setup".
- The only way out is "Start the wait again". That resets `since` to now, so a retry already made before pressing it is also missed.

**Scenario** (`step8-direct.mjs`, fixture API, the real `public/app.js`):
1. A direct call arrives. The page shows "Put through, not checked … Try the test again", and the ring question.
2. A retry arrives that GuardLine did check. Seven seconds of polling later, the page is unchanged: it still shows the direct call.
3. The family answers Yes. "Finish setup" is enabled, and calls marked as test: `[]`.
4. Step 9 shows "Setup finished", with no test-call to-do.

So the real test call is left unmarked. If it came with a caution, it appears in the home caution banner ("Mom heard a warning on the call") and in the week counts. That is the harm CODE-REVIEW-2 B2 and CODE-REVIEW-3 M3 were meant to remove.

**Smallest fix.**
- For a direct call, keep watching. Set `shown = !direct`, and set `wiz.testSeen[rid]` only when the call is not direct.
- Keep `q.hidden = true` for a direct call, so the yes/no question and Finish appear only for a checked call.
- A later poll then shows the newest call. `calls[0]` is the newest, so a checked retry replaces the direct notice.

---

## MINOR

### m1. The "what your family sees" wording still leaves out unchecked calls, which show full details (verified)
- `site/index.html:326`
- `public/app.js:1071` (fridge card)
- `public/app.js:1156` (step 2 script)
- `src/core/lines.ts:54`, `:70`, `:76` (spoken to her)

**What goes wrong.** The new texts say the family sees who called and what was said "only on calls GuardLine stops or warns you about, or where the caller hangs up". A direct (unchecked) call is stored as `held` on purpose (CODE-REVIEW-2 m2), so `detailsKept` is true under `concerns`. My scratch test shows that `GET …/calls/CAdir` returns `details_kept: true`, the number and the name. But she heard no caution on that call: the shutdown path uses `bare: true`, and the Twilio-failure path drops the stream. This was CODE-REVIEW-3 m3, and that part is not fixed yet. It is rare, and it is what she is told before she agrees.

**Fix.** Add "…or when GuardLine had a problem and could not check the call" to these texts. The other option is to drop the details of direct calls that were planned as `forwarded`.

### m2. The reason for an unchecked call says "without the caution" when no caution was planned (traced)
`src/call-flow.ts:234`

**What goes wrong.** The new text is: "GuardLine meant to put through this call but could not reach Twilio, so it rang her directly without the caution." That is wrong for a planned clean put-through, which has no caution, and loosely worded for a planned stop. The reason is shown on the call page, because details are kept for direct calls.

**Fix.** Append "without the caution" only when `planned === 'put through with a caution'`. Otherwise end with "…so it rang her directly."

### m3. The new server logic has no repo test
These pass in my scratch tests but are not in `tests/`:
- `getSummary` puts direct calls in `not_checked`. `tests/weekly-summary.test.ts` only tests `buildSummary`.
- `markTestCall` refuses a direct call.
- The 30-minute slack.

**Fix.** Copy the first two cases of `cr4.test.ts` and the direct-call 404 case into `tests/db.test.ts` / `tests/api.test.ts`.

---

## Checked and fine
- **Weekly window.** It runs from `since` to now, with no upper bound. A call is never lost between two sends. A call logged in the few milliseconds between `now` and the query could in principle be counted twice. That is not worth fixing.
- **The `not_checked` SQL.** `decision_source = 'direct'` is NULL for old rows, so those count as checked. That is correct.
- **Mock API vs server.**
  - The mock has no direct calls, so the missing `not_checked` field is never shown wrongly.
  - The mock presets now match `src/core/decision.ts`.
  - The landing page push copy matches `buildAlert('held')`, which carries M1's problem until both are changed.
  - The mock's step 8 test call is a checked `held` call, so the demo's step 8 text is true.
- **Settings "Advanced" split.** It looks for `srv-h`/`adm-h`, which exist only for an admin. The family-code view is unchanged. Pause stays outside the Advanced box, as the site's "Ask her first" note promises.
- **`page()` back-link move, home reorder, quiet trust link.** No behaviour change beyond layout. check-dashboard passes.
- **New alert, summary and spoken texts.** None has a caller name or number. Push titles stay ASCII and carry no label.
- **`scenarios.ts` curly quotes.** Used only in demo text and page titles, never in headers.
