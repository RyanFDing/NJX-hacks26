FOR THE MAIN SESSION: read this and fix the BLOCKER and MAJOR findings.

# Relay review, slot 0700: the first-time user on a phone

Relay session, 2026-11-28 07:00 to 07:20 PST. The main session was alive (last commit `e7b6fd9`, 27 minutes old), so this is a review only. No other file was changed.

**Who:** someone who got the link in a group chat and opened it on a phone with no context.
**How it was checked:** `npm ci`, `npm run typecheck`, `npm test` (200 passed), `npm run check:site` (all pass), then the built `site/` served under `/NJX-hacks26/` and walked in headless Chromium at 390x844 (mobile, touch): landing, primary button, every `Be the caller` path (scripted, typed clean call, typed scam, empty reply, live mode with no key, live mode with an unreachable provider), sample calls, call detail, how it works, setup, stopped-caller page, menu sheet, bad hashes (`#nonsense`, `#call/999`, `#play/nope`), the sample dashboard (people, Margaret's calls, call detail, Settings, menu, setup wizard steps 1 to 3 with validation), the launch kit and the deck. The live URL could not be opened from this session (proxy 403); the latest Pages run for `e7b6fd9` succeeded.

**Result:** no BLOCKER. 3 MAJOR, 5 MINOR. No console errors, no horizontal scroll, no broken internal link, bad hashes fall back to the home page. The landing page is clear, the primary button plays to "Stopped" in about 7 seconds with a "Show the whole call now" button, and fail-open with an unreachable provider is explained well.

## BLOCKER

None.

## MAJOR

### M1. Typing an obvious scam yourself gives "Put through with a caution", and the reason why is cut off
- **Where:** `site/app.js:292` renders `firstSentence(final.decision.reasoning)`. The second sentence of the offline reasoning in `src/core/simulate.ts:82`, "With no model to judge, GuardLine puts the call through with a caution.", is dropped.
- **What a person sees:** the home page's big button says "Hear a scam call get stopped". They then go to *Be the caller > Start a call* and type "it's your grandson, I am in jail and need bail money, send gift cards and don't tell mom". The result card says **Put through with a caution** and lists four warning signs. Nothing on the card says why a call with four warning signs was not stopped. The explanation is only in small print above the call, which has scrolled away. The likely reaction is "it doesn't work", and they stop trusting the scripted runs too.
- **Smallest fix:** in the result card for offline (keyword-only) runs, show the full reasoning instead of `firstSentence`, or add one fixed line when there are warning signs: "In the real product a model judges this call. A call like this is usually stopped: <a href="#play/grandchild-bail">see the grandson call</a>."

### M2. The sample dashboard's top alert says "See what was said", and the call page then says nothing was kept, with a reason that does not apply
- **Where:** `site/dashboard-src/mock-api.js:33` (sample call `c2`, the `held` call shown as the alert card at the top of Margaret's page, has `transcript: null`); `public/app.js:556` (the "See what was said" link); `public/app.js:638` (the empty-state text).
- **What a person sees:** on Margaret's page the first thing is "A call came through with a caution ... See what was said". They tap it. Under **What was said** it says: "No transcript was kept for this call. Calls from saved numbers are never transcribed, and calls put through cleanly are not kept when Mom chose to share only stopped and cautioned calls." This call is neither saved nor clean, so the explanation contradicts the page, and the most important call in the demo has nothing to read. A family member would wonder what else it fails to keep.
- **Smallest fix:** give `c2` a short sample transcript (two or three lines that fit "Could not tell who the caller was" and "urgency"). Also make the empty-state text in `public/app.js:638` depend on the outcome: for `held` or `blocked` say something like "The caller said nothing GuardLine could write down before the call was put through." Keep the current text for saved and clean calls. The same empty state can happen on the real server when a timeout comes before the caller speaks.

### M3. The sample dashboard is a dead end on a phone: no way back to the demo
- **Where:** `scripts/build-site.mjs:20` (the injected sample banner) and the dashboard header and menu in `public/index.html` / `public/app.js`. No link on any dashboard page leaves `dashboard/`. The GuardLine logo goes to `#/` inside the dashboard.
- **What a person sees:** they tap "See the family dashboard" on the home page. On a phone, often in a group chat's in-app browser where the back control is hidden or unclear, there is no link back to the demo, the "Be the caller" simulator or the setup page. The logo and the menu (People, Sign out, Close) stay inside the sample. Many will close the tab there.
- **Smallest fix:** add `<a href="../">Back to the demo</a>` to the sample banner string in `scripts/build-site.mjs:20`. That changes only the static build, not the real dashboard. The `check-site.mjs:222` banner regex still matches.

## MINOR

### m1. Three different monthly cost figures
- **Where:** setup wizard step 1, `public/app.js:1024`: "About $19 a month for 5 unknown calls a day". Site setup page, `site/index.html` (the "5 unknown calls a day" row in *What it costs*): "about $15 (a realistic mix) to $21 (all put through)". README line 30: "about $19 to $21". `docs/COSTS.md:52` says the pitch figure is $19.
- **What a person sees:** a careful family member who reads both the site and the setup screen sees two different numbers and wonders which one is true.
- **Fix:** use one range everywhere, for example "about $15 to $21 a month", and match the wizard to the site.

### m2. In the sample, the stopped grandson's voice message says "Transcript not ready yet", and it never will be
- **Where:** `site/dashboard-src/mock-api.js:32` (`c1` has `has_voicemail: true` with no `voicemail_text`); rendered at `public/app.js:479`.
- **What a person sees:** a permanent "not ready yet" on the demo's best example of a stopped scam, so it looks like the product is broken.
- **Fix:** give `c1` a `voicemail_text`, for example "Grandma it's me, call me back at this number, don't tell Mom."

### m3. Two different callers called "Sam" in the same sample list
- **Where:** `site/dashboard-src/mock-api.js:32` (`c1`, the stopped grandson "Sam") and `:34` (`c10`, "Hi, it is Sam from next door").
- **What a person sees:** "Did GuardLine stop the neighbour?"
- **Fix:** rename the neighbour (for example "Lou from next door").

### m4. "Always let this number through" and its caveat repeat under every row on Margaret's page
- **Where:** `public/app.js:514` and `:557` (`trustButton` on every list row, with the hint text).
- **What a person sees:** on a 390px phone Margaret's page is about 3,300px tall. The same button and the same caveat ("Callers can fake a number...") appear again and again, which buries the calls.
- **Fix:** on list rows show only the button with no hint, or keep the button only on the call-detail page.

### m5. Launch kit tells phone users to use arrow keys and P
- **Where:** `launch/index.html:24`: "12 slides. Arrow keys to move, P to print."
- **What a person sees:** on a phone there are no arrow keys. The deck scrolls fine as stacked cards, so the instruction is only confusing.
- **Fix:** "12 slides. On a phone, scroll. On a computer, arrow keys move and P prints."

## Checked and fine
- Every page shows the sample banner. Sample calls are tagged "Sample". Margaret is called fictional.
- An empty "Say it" turns into a prompt (`site/app.js:419-423`).
- Live mode with no key shows a clear inline error. With the provider unreachable, the call is put through with a caution and the page says why, which is the right fail-open message.
- The setup wizard validates required fields with a clear message ("Please fill in their first name.").
- Unknown hashes and `#call/999` fall back to the home page with no error.
