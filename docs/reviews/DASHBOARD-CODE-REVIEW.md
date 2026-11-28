Dashboard review: 11 findings (1 blocker, 4 major, 6 minor)

Client-side review of `public/app.js`, `public/index.html`, `public/style.css` on branch `finish`. Verified against the real server (`npx tsx src/index.ts`, fake env, seeded demo DB plus hostile rows) with Playwright Chromium at 320, 390 and 1280 wide. Scripts: scratchpad `dash-review/` (`t1.cjs` to `t6.cjs`). Tree untouched apart from this report.

Passed: XSS. Caller name, stated purpose, transcript, voicemail text, red flags, caller number and risk reasoning were seeded as `<img src=x onerror=...>` and `<script>`. All render as literal text (`window.__xss` never set, 0 injected elements on home and call detail). There is no `innerHTML` in app.js; hrefs go through `safeUrl` (https only) or `telHref` (digits only). No horizontal overflow on 11 routes at 320 and 1280; long hostile strings wrap or ellipsise.

## Blocker

### 1. "Add another person" overwrites the existing person (setup wizard state is never reset)
`public/app.js:993` (`wiz`), `:1018-1027` (`viewSetup`), `:411`, `:423` (links to `#/setup/1`), `:1080-1094` (`saveRecipient`).
Scenario (verified): open any `#/p/<id>/setup/N` (or finish creating one person) in the page session, go to People, press "Add another person", fill step 3 with a new name, press Next. `wiz.rid` is still the old person, so `wizHref(4)` goes to `#/p/<old id>/setup/4`; `viewSetup` then does `Object.assign(wiz.draft, rec)`, which throws away the typed values. "Connect this number" sends `PATCH /api/recipients/<old id>` with the old name and the NEW GuardLine number, then connect-number. Margaret's GuardLine number was changed to the new one (observed) and no second person is created. Step 3 also arrives pre-filled with the previous person's details.
Fix: on any `#/setup/1` visit (or on the "Add" links) reset `wiz.rid = null` and `wiz.draft` to blanks, `wiz.route='A'`, `wiz.carrier=''`. In `viewSetup`, only copy `rec` into the draft when `wiz.rid` just changed.

## Major

### 2. Render race: a slow route can overwrite a newer one
`public/app.js:309-310` and every view (`page()` is called inside the view, before the `gen` check). Verified: `#/p/x` (slow calls request) then quickly `#/p/x/facts`; 4 s later the URL and nav say "Secret question" but the page shows "Calls for Margaret". The late render calls `page()` over the newer one; `render` only then notices `gen` is stale and runs its cleanup (the stale home poller is stopped, but its DOM stays). `curRec` is also overwritten by the stale view.
Fix: views must not touch the DOM when stale. Smallest: make `page()` check a module-level `viewGen` set by `render` (`if (gen !== renderGen) return`), by having `render` pass `gen` and `page` read `renderGen` against the gen captured when the view started (store `const my = renderGen` at the top of each view, or wrap: `page = (...a) => (stale ? null : ...)`). Alternative: views return a build function and `render` calls it only after the gen check.

### 3. Skip link breaks hash routing
`public/index.html:12` (`<a class="skip" href="#main">`). Verified: focus the skip link, press Enter on any page. Hash becomes `#main`, `render()` matches no route and redirects to `#/people` (admin) or home (family). A keyboard user who skips the header gets thrown to a different page and loses their place.
Fix: make it a button/`href="#/..."`-neutral link: `<a class="skip" href="#main" onclick="event.preventDefault();document.getElementById('main').focus()">` (in app.js with `addEventListener`, since the page is module-driven).

### 4. Visibility-ask poll keeps running after leaving Settings and re-renders the wrong page
`public/app.js:834`. Verified: press "Ask Mom on the phone", go to Saved numbers, type a name; when `visibility` flips to `all` the interval calls `render()` and the half-typed form was emptied (`c-name` became ""). The `!askB.isConnected` check is after the `render()` call and the interval is not in a `cleanup`. Pressing the button again also starts a second interval.
Fix: keep the interval id in a variable, clear it before starting a new one, return `() => clearInterval(t)` from `viewSettings` as cleanup (set `cleanup` via the return), and test `askB.isConnected` before calling `render()`.

### 5. Setup step 8: "Turn on GuardLine" is enabled again after it turned on
`public/app.js:1307-1310` with `act` (`:134-140`). `poll(true)` disables `onBtn` because `live_at` is set, then `act`'s `finally` sets `btn.disabled = false`. Verified (`aria-disabled` null after turn-on while the page says "GuardLine is on"). A second press repeats `go-live`.
Fix: after `act`, re-apply state (`onBtn.disabled = !rec.consent_at || !!rec.live_at || !!rec.declined_at`), or do the `poll(true)` after `act` returns.

## Minor

### 6. Enter in the "type the name to confirm" box cancels the dialog
`public/app.js:200,208`. Cancel is the first submit button, so it is the form's default button. Verified: type "Margaret", press Enter, the dialog closes as Cancel and nothing is removed. Fix: put `ok` first in the DOM (style order with CSS `order`), or handle `keydown` Enter on the input to click `ok` when enabled.

### 7. "Saved." stays after a later failed save
`public/app.js:790,793`. Second save fails with a 500: the alert shows the error while `#save-msg` still says "Saved." (verified). Fix: clear `#save-msg` at the start of the submit handler.

### 8. A second "Make a new family code" skips the confirm and silently kills the code just shown
`public/app.js:925-927`. `rec.has_family_code` is the value from page load; after the first make it is still false, so the second click regenerates with no warning (verified: no dialog, code changed). Fix: set `rec.has_family_code = true` after success and relabel the button.

### 9. After a mouse click on a submit button, focus lands on the button, not the field
`public/app.js:134-139` vs `:701`, `:745`. `act` restores focus to the button if it had it, overriding `name.focus()` / `input.focus()` after "Save this number" / "Save this fact" (verified: focus on "Save this number"). Fix: only restore focus if `document.activeElement === document.body` after `fn`.

### 10. Home refresh failure steals focus and the message never clears
`public/app.js:598` with `showError` (`:82-91`). While offline, every 15 s `showError` scrolls the alert to center and calls `focus()` on it, pulling focus from wherever the user is; after a later success the alert text stays (the poll never calls `clearError`). An in-flight tick finishing after navigation can also show this on another page. Fix: poll errors go into a small non-focusing status line inside the page, cleared on success; guard the tick with the render generation.

### 11. Back-up filename decode can mislabel a success as "could not reach GuardLine"
`public/app.js:895,900`. `decodeURIComponent` on a malformed `%` in `Content-Disposition` throws inside the `try`, so the catch reports a network error after the download was fetched. Fix: wrap the decode in its own try with the raw name as fallback.

## Also seen, not filed

- Deep link while signed out is lost after login (`:120`, returnTo only set when a session existed). Alert push links are only `/`, so impact is low.
- Step 9 uses in-memory `wiz.testSeen`, so after a reload it says "Test call: not done" even if the test arrived.
- Step 4 draft of the typed GuardLine number is lost if the user goes Back before pressing Connect.
- Step 8 and People pollers are cleared on leave, but an in-flight tick can still `showError` on the next page (same as 10).
