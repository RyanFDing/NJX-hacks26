QA: 3 issues (0 blocker, 0 major, 3 minor)

Counts: 0 BLOCKER, 0 MAJOR, 3 MINOR

Eighth QA pass, branch `finish`, HEAD 20a69f5, scope: everything since ce6639a plus an end-to-end walk of the public demo and the sample dashboard. `npm run build:site`, `site/` served with a static server on port 8000 (site root, not under `/NJX-hacks26/`). Playwright Chromium at 390 and 1280, light and dark. Scripts and screenshots: /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa8/ (`shots/`). No repo file edited except this one. Not done as worded: external links (github.com, provider pricing pages) were not fetched, no network; local links were all fetched.

Checks run: `npm test` 230 passed (19 files); `npm run typecheck` clean; `npm run check:site` passed (scripted and typed offline calls, setup and stopped pages, phone menu focus trap); `node scripts/check-dashboard.mjs` all passed.

## Minor

### 1. Sample call pages: "Questions asked 2" and a named caller, but "The caller said nothing GuardLine could write down"
Steps: sample dashboard, `dashboard/#/p/r1/calls/c7` (Thursday 10:40 PM, caution), and the step 8 test call on Dad (`#/p/r2/setup/8`, press "Call Dad now", wait about 5 s, "See what was said").
Wrong: both pages show "Questions asked: 2" (the test call also "Caller said they are Dana (test call)", "Said it was about a test call") and then "What was said: The caller said nothing GuardLine could write down before the call ended or was put through." The sample call has no transcript, so the page contradicts itself.
Fix: give the sample `c7` and the mock test call (`ct<rid>`) a short transcript in `site/dashboard-src/mock-api.js`, or set `questions_asked` to 0 and drop the name and purpose for them.

### 2. Sample card on screen reads "Hang up and call Dana at  ."
Steps: landing "See a sample card" (`dashboard/#/p/r1/card`), do not type a number.
Wrong: the on-screen text has an empty gap before the full stop. Print preview is fine (a ruled blank to write on), and typing a number fills it. The landing now links straight to this card, so more people will see it. (Leftover of QA-PASS-7 minor 8, screen only.)
Fix: on screen show the same ruled blank, or "call Dana (write the number here)" until a number is typed.

### 3. Demo "Be the caller": "The delivery driver" ends "Put through (not sure)" with no caution, while the hero says doubtful calls come with a spoken caution
Steps: `index.html#play/delivery`, run to the end.
Wrong: the second AI check shows "Put through (not sure)" and the result is a plain "Put through" with no "Margaret heard first" line. The hero ("doubtful ones come with a spoken caution") and the "Mom hears" panel imply "not sure" means a caution. The label comes from confidence 0.84 (< 0.85) in `site/app.js:40`, while the rule puts it through cleanly. The dashboard avoids this (it only says "not sure" on cautioned calls).
Fix: show "Put through" without the "(sure/not sure)" suffix when the outcome is a clean put-through, or raise the scenario confidence to 0.9.

## Passed

1. Landing (`#home`), `#calls`, `#how`, `#try`, `#setup`, `#parent`, `#stopped` at 390 and 1280, light and dark: no horizontal overflow, no console errors or warnings, no failed or 4xx requests. New fridge-card item reads correctly and the "See a sample card (fictional details)" link opens `dashboard/#/p/r1/card` (works in both themes, underlined, contrast fine); "Back to the demo" returns to the landing. All local links (32 hrefs on the landing, incl. launch kit, deck, dashboard) return 200.
2. New caution push text matches the "You see" panel and the "Mom hears" panel; the FAQ line "calls still ring through without being screened, and she hears a spoken caution first" matches `src/alerts.ts` (screening-not-working alert says the same). Parent page "press 1 shows every call" is consistent with the dashboard (a separate visibility call; sample shows the default view).
3. All 10 scripted calls run to the end at both widths; outcomes match their summaries (3 stopped, 2 cautions incl. the hospital emergency, rest put through). Phone menu: Tab cycles inside the sheet, Escape closes it and returns focus to the Menu button.
4. Sample dashboard (people, home, Dad's home, 4 call pages, settings, saved numbers, card for both people, setup steps 1-9): no overflow, no console errors, every page behind the "Sample dashboard · fictional data" banner. Week counts add up (7 = 2+2+2+1), banner and list agree on times and "Yesterday". Step 8: "Call Dad now" says "Sample only: no phone will ring", yes arrives, phone and test sections appear, test call arrives with "It was put through with a caution. That is fine for a test.", matching its call page and Dad's home banner. No call is claimed as screened, blocked or forwarded other than as the sample data says.
5. Card print view (`emulateMedia print`): fits one page, blank line for the phone number.
