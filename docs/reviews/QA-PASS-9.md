QA: 6 issues (0 blocker, 0 major, 6 minor)

Counts: 0 BLOCKER, 0 MAJOR, 6 MINOR

Ninth QA pass, HEAD ebfecfc (working tree as of today's route changes). Real server (`createServer_` with `makeDeps`/`makeConfig`, `PUBLIC_BASE_URL` = `http://127.0.0.1:9204`), fakes for Twilio/OpenAI/ntfy as in tests/helpers.ts, fictional 555 data (stopped, cautioned, clean, unchecked 'direct' with empty number, unchecked 'direct' with a number, saved-number call), family code made through the admin API. Playwright Chromium at 390 and 1280. Scripts and screenshots: /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa9/. Only repo file written: this one.

Not done as worded: the server ran as a separate node process (started with tsx, run from the qa9 folder, with a chdir to the repo so `public/` is served), not inside the same process as Playwright. The 502 on "Send a test alert" is partly the sandbox (no route to ntfy.sh); the wording problem below stands regardless.

## What was checked and passed

- Family code sign-in, home, all 6 call pages, Saved numbers, Secret question, Settings, fridge card, Sign out (menu at 390, link at 1280): no overflow, no page errors, no raw 403/404 on any normal path. Family navigation shows no People item, no Pause, no delete, no "Always let this number through", no Add-number or fact forms, no setup links; Saved numbers and Secret question tell the family only the admin can change them. `#/setup/*`, `#/people` and garbage hashes bounce a family member to their own calls.
- Family API probes: GET facts, GET setup/status, POST contacts, delete-data, trust, call-her, doctor, backup all 403 `Only the admin can do that.`; PATCH visibility:all and live:false 403 with readable text; none of these are reachable from a button. Family "Save settings" (alert checkbox) and "Send a test alert" are the only buttons on Settings and the save works.
- Origin check: a login POST with `Origin: http://evil.example` and with `http://localhost:<port>` (same host, different name) both get 403 "Cross-site request refused." The page's own calls (same origin) all work.
- Unchecked calls: list rows and call pages say "Put through, not checked" and "GuardLine had a problem, so it rang Mom without a check."; week line "2 not checked" matches; no "No warning signs found" or "GuardLine was sure" on them. Admin and family see the same.
- Logout: family A signs out, family B (second context, same code) on its next click or auto-refresh gets "Your session ended. Please sign in again." and a reload lands on sign-in; B's stale tab does so by itself within about 30 s. Admin sign-out ends the other admin context on reload; it does not end a family session (separate login), as intended. Replacing the family code ends the old family session with the same message. Signing back in works.
- Admin: home, call pages, Settings (preset, alerts, retention, Advanced: server check, family code, remove), setup steps 1-9 at 390 and 1280; Connect number, Call Mom now, Check everything all respond sensibly with the fakes. No overflow or page errors.

## Minor

### 1. "Put through, not checked" rows carry the same green tick as a checked put-through
Route: `#/p/<id>` (family and admin), 390 and 1280.
Steps: seed one clean call and one `decision_source='direct'` call; open Calls.
Wrong: both rows use the same green check icon, so at a glance an unchecked call looks as safe as a checked one. The words say otherwise, but the icon claims a check that did not happen. (Row icon logic uses `outcome`, label uses `callLabel`, public/app.js ~199 and `callRow` ~532.)
Fix: for `decision_source === 'direct'` use a neutral or warning icon (for example the hollow/"unchecked" shape) and a muted background.

### 2. Family "Send a test alert" failure says "Check the topic and token."
Route: `#/p/<id>/settings` as a family code holder.
Steps: press "Send a test alert" when the alert service refuses (502 from `/alerts/test`).
Wrong: banner reads "The alert service did not accept the test. Check the topic and token." A family member cannot see or change the token (admin-only Save token), so the instruction is one they cannot act on; it also shows a 502 in the console.
Fix: for role family say "The alert service did not accept the test. Ask the person who set up GuardLine to check it."

### 3. Every cold load of the sign-in page logs a console error (401 on /api/me)
Route: `/` before signing in, all contexts.
Steps: open the dashboard with no cookie, watch the console.
Wrong: "Failed to load resource: 401 (Unauthorized)" each time, and again after every logout or ended session. Harmless but it fills the console and masks real errors in this kind of walk.
Fix: have `/api/me` answer 200 `{role:null}` when signed out, or probe with a cookie-less check that does not use the network error path.

### 4. A wrong or foreign person or call id shows two error messages
Route: `#/p/nope`, `#/p/<id>/calls/zzz` (typed or from an old bookmark), family and admin.
Steps: sign in, type the hash.
Wrong: red banner "Not found." / "Call not found." plus a page body "Something went wrong. GuardLine could not load this page. Try again." The retry cannot succeed, and the raw API sentence is shown beside the friendly one.
Fix: treat 403/404 on a person or call as "That page does not exist" with a link to Calls (or People for admin), no Try again.

### 5. Fridge card on screen reads "Hang up and call Dana at  ." when no number is typed
Route: `#/p/<id>/card`, family and admin (also in QA-PASS-8 minor 2 for the sample dashboard; still present in the real one).
Steps: open the card, leave "Your phone number" empty.
Wrong: the sentence has an empty gap before the full stop.
Fix: show a ruled blank (as print does) or "(write the number here)" until a number is typed.

### 6. Unchecked call with a number says "No details kept." while the number is stored
Route: `#/p/<id>/calls/<direct call id>` and the list row, family and admin.
Steps: log a `direct` call with a caller number and risk text (as the restart fail-open does), open it.
Wrong: page and row say "Call, details not kept ... No details kept." The call row in the database does hold the number; the API redacts it (src/api.ts ~97). For the family this also means they cannot see which number rang unchecked, even though GuardLine has it, and the text implies it was not recorded.
Fix: word it as "Details are not shown for calls that were not checked" (or show the number on unchecked calls to the admin), and say "not shown" rather than "not kept" wherever the data is stored.

## Note (not counted)
With my seed (live without a recorded yes) Settings says "Mom has not said yes or no yet." and "Yes. GuardLine is answering calls". A real go-live needs her yes, so this is a seed artifact, not a bug.
