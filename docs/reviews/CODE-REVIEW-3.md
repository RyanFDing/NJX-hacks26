FOR THE MAIN SESSION: read this and fix the remaining MAJOR findings (M1 weekly-summary gap, M3 step 8 unchecked test call). M2 (seed:demo crash) is already fixed in the relay's commit 'seed:demo works again'. Reproducing scratch tests were in the relay's scratchpad and are not in the repo; the scenarios are described below.

# CODE-REVIEW-3: changes since 6aa8c54

Scope: `git diff 6aa8c54..HEAD -- src public site/app.js site/dashboard-src site/*.html scripts tests` (14 files, +111/-27).
Baseline: `npm test` 221 passed (not 219), `npm run typecheck` clean. No repo files were edited.
Scratch tests: `/tmp/claude-0/-home-user-NJX-hacks26/f886243d-2916-5eb7-ab42-c51f27c11bc7/scratchpad/cr3/` (`cr3.test.ts`, `cr3-api.test.ts`, `cr3-direct.test.ts`).
To run them: `npx vitest run --root <that dir> --config /home/user/NJX-hacks26/vitest.config.ts --silent=false`

**Counts: 0 BLOCKER, 3 MAJOR, 5 MINOR.**

No fail-open regressions were found. No new data leaks between people or into alerts. The new `adminOnly` 403 list in PATCH does not break any request the family-code client sends: settings sends only `alert_forwarded`, and family-code holders are never offered presets or pause. I checked this with supertest.

---

## MAJOR

### M1. The weekly summary misses calls made between the due time and the evening send, and can wrongly say "a quiet week" (verified)
`src/weekly-summary.ts:32-33`

**What goes wrong.** The send is now held until 5 to 9 PM in the family's time zone, which can be up to 24 hours after the due time. But `getSummary(db, r.id, now, …)` still counts only the 7 days before the moment of sending. Calls between the previous summary (or going live) and `now - 7d` are never counted in any summary.

**Scenario** (scratch test GAP):
- She went live at 10:00 UTC with `time_zone: 'UTC'`.
- A scam call was stopped at 12:00 on the same day.
- The summary waits until 17:00 on day 7. Its window starts at 17:00 on day 0, so the stopped call is outside it.
- The push sent is "GuardLine: a quiet week … That is good news."

The gap is up to about 19 to 23 hours whenever she goes live outside 17:00 to 21:00 local time. That covers most go-lives.

**Drift makes it recur** (scratch test DRIFT). `now` is read after `runRetention`, which can take seconds when it deletes recordings in Twilio. A sweep a few milliseconds "early" against `since + 7d` waits an hour. If the last send was at 20:xx, the next hour is 21:xx, which is outside the window, so the send slips about 20 hours. The test shows a send due 2026-01-15T20:30Z going out at 2026-01-16T17:29Z.

**Smallest fix.**
- Count from `since`, not `now - 7d`. Give `getSummary` an optional `from` argument and pass `new Date(since).toISOString()`.
- Optionally, add slack to the due check, for example `now - since < WEEK_MS - 30 * 60e3`, so jitter does not cost an hour.

### M2. `npm run seed:demo` crashes: the new comment swallowed two fields (verified)
`scripts/seed-demo.ts:19`

**What goes wrong.** The fix for the 1500-review #10 item put a `//` comment in the middle of the line. That comments out `stated_relationship: null, stated_purpose: …`. better-sqlite3 then throws `RangeError: Missing named parameter "stated_relationship"` on the first insert.

**Verified:**
```
DB_PATH=<scratch>/seed.db npx tsx scripts/seed-demo.ts  ->  RangeError at src/db.ts:352
```

**Impact.** README:129, launch/DEMO.md:3 and docs/STARTER.md say to use this command to seed the dashboard shown in the demo. `scripts/` is not in tsconfig `include`, so typecheck did not catch it.

**Smallest fix.** Move the comment to the end of the line, or put the two fields back on their own line:
`caller_name: null, stated_relationship: null, stated_purpose: result.transcript[5]?.text ?? null, // reply is a sentence…`

### M3. Setup step 8 calls an unchecked ("direct") test call "put through with a caution" and then hides it (verified by code trace)
`public/app.js:1507-1508`

**What goes wrong.** QA pass 6 #1 added `callLabel`, but the test-call notice still uses `outcomeBadge(c.outcome)`.

**Scenario.**
- The test call happens while GuardLine restarts (`failOpenForShutdown`), or while Twilio redirect fails.
- The call is logged as `held` with `decision_source: 'direct'`.
- Step 8 says "The test call arrived. Put through with a caution. It was put through with a caution. That is fine for a test."
- The family answers "yes, it rang", so the call is marked `is_test`. That removes it from the caution banner and the week counts.

So the one call meant to prove screening works says it was screened when it was not, and the "not checked" signal is then hidden. This breaks the rule that nothing on screen may claim a call was screened unless it was.

**Smallest fix.**
- In the notice, show `callLabel(c)` (or a direct-aware badge).
- For `c.decision_source === 'direct'`, say "GuardLine had a problem and did not check this call. Try the test again." in place of the caution line.
- Optionally, do not mark a direct call as the test.

---

## MINOR

### m1. A call that was not checked still says "GuardLine was not sure" (verified)
`public/app.js:203-204` (`sureText`), used at :533 and :663.

`failOpenForShutdown` records confidence 0.5. `publicCall` maps that to `sure: false`. The call page and call row then show "Put through, not checked · GuardLine was not sure". That is a judgement GuardLine never made (scratch test `cr3-direct.test.ts`).

**Fix:** `sureText` returns `''` when `c.decision_source === 'direct'`.

### m2. Unchecked calls are counted as "checked" and "with a caution" in the weekly push and the dashboard summary (verified)
`src/db.ts:448-454`, shown by `src/alerts.ts:28-30` and `public/app.js:475`.

One direct call produces the push "1 call checked · 1 with a caution". The new UI text says such a call was "not checked" with no warning. These existed before 6aa8c54, but QA pass 6 #1 now makes them contradict each other.

**Fix:** in `getSummary`, count `decision_source = 'direct'` separately (for example `not_checked`) and leave it out of `checked` and `caution`.

### m3. The parent's page overstates what the family cannot see (verified against `src/api.ts:59-82`)
`site/index.html:331`

The page says "Not your friends' calls. Not your ordinary calls." In fact every call is listed on the dashboard, with the time but without details ("Other calls are listed without details", `public/app.js:611`). On route B, calls from saved numbers pass through GuardLine and are listed as whitelisted. Unchecked (direct) calls are shown with full details. This is the page a parent reads before agreeing.

**Fix:** "They see that other calls happened and when, but not who called or what was said."

### m4. New logic with no repo test
- `markTestCall` now accepts only calls from the last 2 hours (`src/db.ts:397-399`).
- `validTimeZone` and the `time_zone` handling in POST and PATCH (`src/api.ts:54-57`, :184-186, :218).
- Step 8 resets its wait after 30 minutes (`public/app.js:1392`).

All three behave as intended in my scratch tests. A valid zone is stored, an invalid one is ignored, a family code gets 403, and a 3-hour-old call is refused while a 10-minute-old one is accepted. Copy `cr3-api.test.ts` and the markTestCall case into `tests/`.

### m5. Existing people never get a time zone, and the zone comes from whichever admin browser saved last
`public/app.js:1174`

`time_zone` is only sent from wizard saves (`saveRecipient`). People created before this change keep `null`, so their summary goes at any hour. The family-code holder, who may live elsewhere, gets the admin's evening.

**Fix:** also send it from the settings save when `rec.time_zone` is null.

Low impact, not a bug in the new code.

---

## Checked and fine
- `isEvening`: midnight formats as `00`, not `24`, on this Node with `hourCycle: 'h23'`. DST is handled because the hour is local, and a bad zone falls back to sending. There is always an evening window inside the 24-hour grace.
- render(): a server error or network error on `/me` now shows the "Try again" page. A 401 still goes to sign-in, the renderGen guard is intact, and `/me` returns no other errors.
- The PATCH `adminOnly` list rejects before `updateRecipient`. The family-code client paths (alert_forwarded, visibility narrowing) still return 200.
- The `direct` alert text in `src/alerts.ts:47` has no caller name or number.
- The mock-api reorder, check-dashboard wait and check-site shots are fine. The `site/app.js` network hint is fine.
