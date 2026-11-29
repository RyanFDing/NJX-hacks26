QA: 8 issues (0 blocker, 1 major, 7 minor)

Seventh QA pass, branch `finish`, HEAD d7b82af, tree untouched except this file. `npm run build:site`, site served under `/NJX-hacks26/`. Real server (`npx tsx src/index.ts`, fake env as in QA-PASS-6: fake Realtime and screener, local Twilio REST stand-in, signed webhooks, real `/media-stream` sockets), port 4231. Playwright Chromium. No call went to Twilio or OpenAI. Scripts and screenshots: /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa7/ (`shots/`).

## Major

### 1. Home page "You see" panel: the call-row label "Put through with a caution" overprints the time
Steps: open `/NJX-hacks26/` at 390, 1024 or 1440 (light or dark; 320 too). Look at the third panel, "You see", second row.
Expected: label and time do not overlap.
Actual: "Put through with a caution" runs under "6:58 PM" (at 390 and 1440 one line, the time sits on top of the last letters; at 1024 it wraps and the time still overlaps "with a"). The `.log.mini` row puts the label (`grid-column 2 / 4`) and the time (`grid-column 3`) in the same cell. The overlap appears because the polish pass changed the `held` label from "Caution" to "Put through with a caution". Same row type is fine on #calls (not `.mini`).
Where: `site/style.css:274-275` (`.log.mini .row-main` / `.row-time`), label from `site/app.js:13`. Screenshots: `shots/mini-390.png`, `shots/mini-1024.png`, `shots/s-1440-dark-01-home.png`.
Fix: give `.row-main` in `.log.mini` `padding-right` for the time, or put the time on its own line under the label.

## Minor

### 2. Engineer words are left in family-facing copy (the sweep missed some)
Steps: read #how, #try (Type your own), a typed offline call to the end, and deck slides 7, 8.
Actual: "If the screening model is slow (8 seconds)..." (`site/index.html:222`); "Advanced: use the real screener with your own OpenAI key", "Just the keyword rules", "The real screener prompt" (`site/index.html:165,168,169,174`); the offline result says "In the real product a model judges this call too. It is stopped only if the model is near-certain" (`site/app.js:298`); "The screener did not answer" (`site/app.js:468`); the deck says "The model proposes. Code decides." (`launch/deck/index.html:192`) and "Twilio rejects our instruction | Stream dropped" (`launch/deck/index.html:211`). The rest of the site now says "AI" and "fixed rules", so these now disagree with it.
Expected: same vocabulary ("AI", "the AI check").

### 3. A call rung through unchecked still prints "(put through)" raw on its call page (QA-PASS-6 minor 1, remaining part)
Steps: real server, Twilio stand-in fails, screened approve call. Open the call as admin or family.
Expected: a sentence without internal tokens.
Actual: "GuardLine meant to put through this call (put through) but could not reach Twilio, so it rang her directly without the caution." The badge ("Put through, not checked"), the "Ask how..." line and the "GuardLine was not sure" text are now right.
Where: `src/call-flow.ts:234`.

### 4. Step 8: an unchecked (direct) call is now described truthfully, but "Yes" still marks it as the test and hides it
Steps: admin, step 8 waiting; a screened call ends `held`/`direct`. Notice: "The test call arrived. Put through, not checked from ... GuardLine had a problem and did not check this call. Try the test again." The "Did Mom's phone ring?" question and Yes are still shown. `POST /api/recipients/:rid/calls/:id/test` on that call answers 200 and `/summary` then shows `not_checked` 1 -> 0, and the Home banner goes away (family sees "Your test call").
Expected: no Yes for a direct call (or the server refuses `decision_source = 'direct'`), so the "not checked" signal stays (CODE-REVIEW-3 M3, optional half).
Where: `public/app.js:1520` (notice), `public/app.js:1451` (question), `src/db.ts:397` (`markTestCall`).

### 5. Setup step 2 script to the parent says "I will not see your friends' calls unless you say so"
Expected: matches the new consent and parent-page copy: the family sees a list of all calls with times; details only for stopped, warned and hung-up calls.
Actual: the quoted line promises more than is true (saved-number calls appear as "Saved number, 4:03 AM"). The paragraph under it is accurate.
Where: `public/app.js:1150`.

### 6. Weekly summary wording is ambiguous when a call was not checked
Steps: `sendWeeklySummaries` on a copy of the QA DB (person live, `time_zone` UTC, a stopped call 20 s after go-live, a direct call on day 3, now = day 8 17:10 UTC).
Actual: sent once, counted from go-live (the stopped call is included, so the CODE-REVIEW-3 M1 gap is fixed): "2 calls checked · 1 not checked · 1 stopped · 1 put through. Open to see." Because "not checked" sits before "stopped", it can read as if the stopped call was one of the unchecked ones. The person with no calls got "a quiet week". A second sweep an hour later sent nothing.
Expected: "2 calls checked · 1 stopped · 1 put through · 1 not checked".
Where: `src/alerts.ts:28-30`.

### 7. Menu sheet at 320: two-line items touch their separator lines
Steps: 320 wide, open Menu. "For the person whose phone it is" and "If GuardLine stopped your call" wrap to two lines; the text sits flush against the rules above and below (`min-height: 52px`, no vertical padding).
Where: `site/style.css:132`. Screenshot `shots/s-320-light-menu.png`.

### 8. Fridge card prints "call Dana at  ." when no phone number was typed
Steps: any person, `#/p/<id>/card`, leave the optional phone empty. Text reads "Hang up and call Dana at  ." (double space, empty). Probably meant as a blank to write in; on screen it looks broken.
Where: card view in `public/app.js` (the "Careful" line).

## Passed

1. Static site, every view (#home, #calls, three call details, #try, ten scripted calls run to the end, a typed offline call to the end, #how, #setup, #parent, #stopped), the menu sheet, nav and footer, at 320, 390, 1024, 1440, light and dark: no horizontal overflow, no console errors or warnings, no failed requests, no local 404s. Local links work (launch kit, deck, dashboard). External links were not fetched (no network); they point to github.com and provider pricing pages. Copy: no duplicated sentences; "Stopped (sure)", "Scam-style words", "A demo with fictional calls", the new push text, "If GuardLine stopped your call", two audience cards at 1024+ all render as intended; the home "sample" notices are down to the top banner plus the demo caption.
2. Sample dashboard (390 and 1440): home order is week summary, banner, voice messages, hung-up callers, All calls; call detail has the back link above the title; trust buttons in lists are text links; "Secret question" title; saved numbers and secret question render and list; Settings: the Advanced box holds exactly Server check, A copy of your data, Family access and Remove, matching its label; "Mom's data" delete stays outside. Setup steps 1-9 render with the new titles ("Saved numbers" for step 6). Step 8 on Dad (r2): "Call Dad now", yes arrives, phone and test sections appear, the test call arrives, Yes enables "Finish setup". No overflow, no console errors.
3. Real dashboard as admin and as a family code (390 and 1440): same home order and back link; family has no Advanced box, no setup, no trust, no pause; family sees "Your test call" and the not-checked call page. Direct call: Home "A call was not checked", push "GuardLine: a call wasn't checked", week line "1 not checked". Weekly summary sends once, counts from go-live (see 6). Spoken consent and visibility lines (`src/core/lines.ts`) read consistently with the parent page and the dashboard. Only console message: the expected 401 before sign-in.
4. Deck at 1280x720 and 1920x1080: 12 slides, one at a time with ArrowRight (clamps at the last), no overflow, no console errors, widows gone, new "When things break" slide reads correctly.
