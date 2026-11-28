Polish review: 25 findings (0 blocker, 8 major, 17 minor)

VERDICT: CHANGES (25)

Psychologist review (product polish), branch `finish` at d24a341. Question asked: does GuardLine look like a real consumer product (Aura, GrandPad, Robokiller, Pixel Call Screen), or like something vibecoded?

**How it was checked.** `npm run build:site`, `site/` served under `/NJX-hacks26/`, Playwright Chromium at 390x844 and 1440x900, light and dark. Pages walked: landing, Sample calls, call detail, Be the caller (scripted, and typed with no key), How it works, What setup takes, #parent, #stopped, dashboard home, call detail (stopped and cautioned), Settings, People, Saved numbers, the fridge card, setup steps 1 to 9, and the deck (12 slides, left to settle after each arrow key). 125 full-page captures plus 214 slices are in `/tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/polish/` and `.../scratchpad/slices/`. Names below are `<page>-<m|d>-<light|dark>.png`. No console errors, no failed requests, no horizontal scroll.

**Evidence labels.** Unless marked otherwise, every finding is **my inference** from the screenshots and the code. Nothing here was user-tested. Three fixes were tried live in the browser and are marked **verified in browser**. Findings already fixed in earlier reviews (`docs/reviews/*.md`) are not repeated. Truthfulness: no fix below adds a claim. Where a fix removes a repeated disclaimer, one copy stays on every page (the top banner).

**Overall.** The public site is close to product grade. Its type scale, spacing, call-log rows, verdict card and three panels hold up next to Aura or GrandPad. Three things still give it away:
1. **Engineer words on family screens:** "model", "keyword checks", "Matched a rule", "Code, not the model, decides".
2. **Too many sample notices:** "sample" or "fictional" appears up to five times on one page.
3. **The dashboard looks like a second product:** different header, nav, logo, chips and labels. It is the screen the main button leads to.

## The two changes that would raise perceived quality most

1. **One vocabulary sweep** (MAJOR 1 and 2). Swap "model / keyword check / rule" for "AI / warning sign" on every family-facing surface. The dashboard already says "Warning sign: gift cards". Show only the verdict line in the hero, not the debug table. This is about 15 string edits and needs no layout work.
2. **Make the dashboard header match the site** (MAJOR 4). Three CSS lines and one SVG path. Then the move from "See the family dashboard" to the dashboard feels like one product, not a hand-off to a different app. **Verified in browser:** the six-link nav fits on one row at 1440 and at 1024.

The cheapest single change is one CSS line, `text-wrap: balance` (MINOR 9). It removes the one-word last lines in the hero ("dad.") and on deck slide 1 ("mom."). Those widows are the first thing a design lead's eye catches.

---

## MAJOR

### MAJOR 1. Engineer vocabulary on family-facing screens
- **Screens:** `03-call-d-light` (transcript), `05-play-d-light` (bubbles and decision card), `06-own-m-light` (result), `07-how-d-light` (steps 4 and 5), `04-try-d-light` (captions).
- **What Dana experiences.** She arrives from "Hear a scam call get stopped" and reads "Matched a rule: asked to keep it secret…", then "1 keyword check matched". A table follows: "Model: stop (sure) · Keyword checks: 3 found". How it works then says "A second model reads the conversation" (there was never a first one) and "Code, not the model, decides". To a 46-year-old non-technical buyer this reads as a developer's debug view, not a service for her mother. The dashboard, the real product, already uses the right words: "Warning sign: gift cards" (`21-dcall-d-light_1`). So the two surfaces also disagree.
- **Evidence.** **My inference** from the screenshots. Supporting point (**reported** in PRO-BAR Part 2, row 8): Pixel shows "how the caller responded" in plain words, not "model output".
- **Fix (exact strings):**
  - `site/app.js:104`
    - Typed calls (`you`): `${hits.length} warning sign${hits.length === 1 ? '' : 's'} heard`
    - Scripted calls (else branch): `Warning sign: ${esc(hits.map(h => h.label).join(', '))}`
  - `site/app.js:116`: the head becomes `Stop (sure)` instead of `Stop · sure`. Replace `` ` · ${sure(d)}` `` with `` ` (${sure(d)})` ``.
  - `site/app.js:122`, row label: `offline ? 'Keyword check only (no AI)' : 'AI check'`.
  - `site/app.js:123`, row label: `Warning signs heard`. Value: `${n}`, with no "found".
  - `site/index.html:218`, heading: "A separate AI reads the conversation".
  - `site/index.html:219`
    - Heading: "Fixed rules make the final call"
    - Body: "A call is only stopped when the AI is near-certain and names a reason. A caller who says it's an emergency is always put through, with a warning to her."
  - `src/core/simulate.ts:82,86,88`: replace "Offline keyword rules:" with "Keyword check only:". At :82, replace "With no model to judge" with "With no AI to judge".
  - `site/index.html:147`: "Margaret is fictional. Scripted callers and pre-written AI answers, decided by GuardLine's real rules."
  - `site/index.html:162`: "Scripted calls: the caller's lines and the AI's answers are written in advance. What happens next is decided by GuardLine's real rules."
  - `site/index.html:167`: "Without an AI key, GuardLine's real rules can only put your call through or add a caution. Warning signs alone never stop a call. In the real product, an AI decides too."
  - `site/app.js:407`: "No AI: keyword check only, so the most that can happen is a caution. The rules are GuardLine's real ones."
  - `site/app.js:310`: "Scripted call: the lines and the AI's answers are written in advance; the rules are the real ones." Keep the read-aloud tail.
  - Leave the deck alone. Slide 7, "The model proposes. Code decides.", is right for judges.
- **Test.** Five-second test with five non-technical adults on the player result. Ask "who decided to stop this call?" Prediction: at least 4 of 5 answer "the AI" or "GuardLine" after the change. Before it, expect answers like "a rule" or "the code" from 2 or more.
- **Backfires for:** technical judges, who lose the "model vs code" split on the public site. They keep it on deck slide 7 and in How it works step 5's new heading.

### MAJOR 2. The desktop hero visual is a debug panel, with a fourth "sample" label
- **Screen:** `01-home-fold-d-light` / `-dark`.
- **What she experiences.** The first visual on the page is a red "Matched a rule…" line and a three-row table (Model / Keyword checks / Emergency mentioned), under a yellow "Sample call" pill. Aura and Robokiller heroes show one clean outcome. Here, the visual competes with the H1 and asks her to parse a table before she knows what the product does.
- **Evidence.** **My inference.** The decision card was built for the player (PRO-BAR gap 9, "Be the caller"). The hero reuses it.
- **Fix.**
  - `site/app.js:146`: call `decisionHtml(finalRound, { compact: true })`.
  - In `decisionHtml` (`site/app.js:110-127`): when `compact`, return only the `decision-head` line, with no `<dl>`.
  - `site/app.js:145`: delete `<span class="tag sample">Sample call</span>`. The site-wide banner already says it.
  - The bubble's "Matched a rule" text is covered by MAJOR 1.
- **Test.** Five people, 5 seconds on the desktop fold. Ask "what does this product do?" Prediction: more than 3 of 5 say some version of "answers/screens calls for a parent". Watch whether anyone mentions "rules" or "model".
- **Backfires for:** nobody in the audience. The full card stays in the player.

### MAJOR 3. "Sample / fictional / demo" is said up to five times per page
- **Screens:** `01-home-d-light` and the footer on every page.
- **What she experiences.** On the landing page:
  1. the banner ("Demo with sample data…")
  2. the hero caption ("Free demo with fictional calls")
  3. the "Sample call" pill
  4. the footer blurb ("This is a free demo with fictional calls")
  5. the footer note ("Demo with fictional sample data")

  Calls pages add the "Sample" tag plus a "Margaret is fictional…" caption. Repetition like this reads as nervous and makes the product feel like a mock-up. PRO-BAR gap 5 asked for exactly one banner and one tag.
- **Evidence.** **Measured** (counted on screen). The effect on perception is **my inference**.
- **Fix** (the top banner stays on every page, so nothing becomes less true):
  - `site/index.html:72`: "Nothing to install on her phone." (drop "Free demo with fictional calls.")
  - `site/app.js:145`: drop the pill (see MAJOR 2).
  - `site/index.html:349`: "GuardLine won first place at the NJX × 1435 Capital hackathon in April 2026. This version has not yet answered a real phone call." (drop the middle sentence)
  - `site/index.html:360`: "If you enter an OpenAI key, it never leaves this tab except to go to OpenAI (api.openai.com)." (drop "Demo with fictional sample data.")
- **Test.** Ask five visitors after 30 seconds on the landing page: "are the calls on this site real?" Prediction: 5 of 5 still answer "no", from the banner alone. If anyone says "yes", restore the footer note.
- **Backfires for:** a visitor who scrolls past the banner on a deep link. The banner is on every view, so the risk is low.

### MAJOR 4. The dashboard looks like a second product
- **Screens:** `20-dhome-d-light_0` vs `02-calls-d-light_0`; `23-dpeople-d-light` vs `20-dhome-d-light_0`; `21-dcall-d-light_0` vs `03-call-d-light_0`.
- **What she experiences.** She presses the landing page's main secondary button, "See the family dashboard", and lands somewhere that looks different:
  - **Nav position.** The nav drops to a second row under the logo. On People (2 links) it sits on the right of the logo, so the header changes shape between pages.
  - **Nav style.** Links are bright blue with an underline for the current page. The site uses dark text with a tinted pill.
  - **Logo.** The dashboard logo is a plain shield. The site's has a check mark.
  - **Chips.** Warning-sign chips are amber on a red "Stopped" block, while the site uses neutral chips.
  - **Verdict.** It is a filled red slab. The site uses a white card with a red top bar.

  A real product's marketing site and app share one header and one logo.
- **Evidence.** **My inference.** Both stylesheets already share tokens (`public/style.css:1-25` vs `site/style.css:1-45`), so this is a few values, not a redesign.
- **Fix:**
  - `public/style.css:60` (`.top`): change `calc((100% - 760px) / 2 + var(--s4))` to `calc((100% - 1040px) / 2 + var(--s4))`. **Verified in browser:** all six links sit on one row at 1440 and 1024 (`polish/fix-dash-header.png`, `fix-dash-header-1024.png`).
  - `public/style.css:61`: add `.top nav a, .top nav .linkbtn { color: var(--text); }` and `.top nav a[aria-current="page"] { color: var(--brand); }`.
  - `public/index.html:15`: add the check path the site uses:

    ```
    <path d="m13 23 5 5 9-10" fill="none" stroke="var(--brand-text)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    ```

    `--brand-text` is already defined in `public/style.css`, so the tick shows in light and dark. Keep the shield's `fill="currentColor"`.
  - `public/style.css:142` (`.chips li`): `background: var(--note-bg); color: var(--text); border: 1px solid var(--line);`
- **Test.** Click-through with five people from the landing page to the dashboard. Ask "is this the same product or a different site?" Prediction: 5 of 5 say "same" after the change. Before it, expect at least 1 "different".
- **Backfires for:** nobody. A real deployment shows the same header.

### MAJOR 5. Dashboard home: button soup, and the weekly summary is buried
- **Screens:** `20-dhome-d-light_0/1`, `20-dhome-m-light_0/1`.
- **What she experiences.**
  - **Button soup.** On the first phone screen there are 4 full outlined "Always let this number through" buttons, plus "Call Mom", a "See what was said" link and 2 "Play voice message" buttons. On a 390px screen they wrap to two lines.
  - **Mixed styles in the caution card.** Its three actions are stacked in three styles: a brown-text button, an underlined link, a blue button.
  - **Buried summary.** "This week: 7 checked, 2 stopped…" is a bold run-on sentence halfway down. It sits between two grey captions ("Mom said yes…", "Mom chose…"). This is the line that answers "is it working?", the reason to open the page a second time.
  - **Missing caution.** The caution-card copy of "Always let this number through" hides the "Callers can fake a number" hint (`trustButton(..., false)`), which the call page shows.
- **Evidence.** **My inference.** PRO-BAR Part 2 gap 7 asked for the week as one line or as tiles; the site does tiles.
- **Fix:**
  - `public/app.js:599-601`: put `Call ${L}` and "See what was said" in one `cta-row`, the second as `class: 'btn'`. Delete `trustButton(rid, c, undefined, false)` from the caution card. It stays on the call page with its hint.
  - Lists (`callList`, called at `public/app.js:603,605`): render the trust action as a text button. In `trustButton` (`public/app.js:480`), accept a `quiet` flag and use `class: quiet ? 'linkbtn' : 'btn small'`. Pass it from the lists.
  - Move `summaryBlock(summary, rec)` (`public/app.js:609`) to just before `recent.length && …` (`:594`), so the week sits right under "Updated…".
  - Move the consent line (`:608`) and the "Mom chose…" caption (`:610-612`) below the "All calls" heading (`:613`) as one caption.
- **Test.** Five people, dashboard home on a phone. Task: "Is GuardLine working this week, and how many calls did it stop?" Prediction: median time to answer under 5 s after the change. Today you have to scroll past two lists. Watch also for mis-taps on "Always let…".
- **Backfires for:** a family member clearing a wrongly stopped caller. The trust action is now a link and slightly less visible. It stays one tap and stays on every row.

### MAJOR 6. Public call detail shows a button that "does nothing"
- **Screen:** `03-call-d-light_0`.
- **What she experiences.** She sees a greyed "Always let this number through" button, captioned "Sample: these buttons work in the family dashboard. Here they do nothing." There is only one button. A visible dead control with an apology is something no shipped product has.
- **Evidence.** **My inference.**
- **Fix:** replace `site/app.js:191-192` with:

  ```
  <p class="caption">In the family dashboard you can let a number like this always ring through. <a href="dashboard/#/p/r1">Open the sample dashboard</a>.</p>
  ```

  Then drop `trust` from wherever it is inserted.
- **Test.** On the call page, ask five people "what can you do about this caller?" Prediction: at least 4 find the dashboard link. Nobody tries to press a dead button.
- **Backfires for:** nobody.

### MAJOR 7. Settings: the "Advanced" disclosure lists sections that are not inside it
- **Screen:** `22-dsettings-d-light_2`.
- **What she experiences.** A full "Server check" card with "A copy of your data" sits just above a closed box labelled "Advanced: server check, copy of your data, family access, remove". She reads the same things twice and can't tell which is real. It looks like a bug, and it is one.
- **Evidence.** **Measured:** `public/app.js:1019` cuts `kids` at index 7 by count, and the summary text is hard-coded.
- **Fix:** at `public/app.js:1019`, cut at the server-check card instead of by count:

  ```js
  const at = kids.findIndex((k) => k && k.getAttribute && k.getAttribute('aria-labelledby') === 'srv-h');
  if (at > -1) { const rest = kids.splice(at); kids.push(h('details', { class: 'card advanced' }, h('summary', {}, 'Advanced: server check, copy of your data, family access, remove'), ...rest)); }
  ```

  For a family member (no server card), cut at `adm-h` instead, with summary "Advanced: family access, remove".
- **Test.** Open Settings as admin and as family. The summary text must list exactly the sections inside it.
- **Backfires for:** nobody.

### MAJOR 8. One thing, several names
- **Screens:** `02-calls-d-light_0`, `20-dhome-d-light_1`, `22-dsettings-d-light_0`, `01-home-d-light_2`, `36-dsetup6-d-light_0`, `25-dcontacts-d-light_0`.
- **What she experiences.** She has to learn several names for each concept:
  - **The middle outcome** is "Caution" (site rows), "Put through with a caution" (dashboard rows), "came through with a caution" (dashboard card) and "with a warning" (Settings presets).
  - **The page for stopped callers** is "If GuardLine **answered** your call" on the landing card and "If GuardLine **stopped** your call" everywhere else.
  - **GuardLine's own list** is "Saved numbers" in the nav, "People who always get through" as the setup step 6 title, and "Saved" vs "Saved number" as row labels.
  - **The facts feature** is "Secret question" in the nav, "A secret question" as the page title, and "a fact only close family would know" in step 6.
- **Evidence.** **My inference.** In consumer apps, one feature has one name everywhere.
- **Fix:**
  - **Outcome labels** (`site/app.js:13,15`): `label: 'Put through with a caution'` and `label: 'Saved number'`, the dashboard's words. They fit at 390 on one line. The short "Caution" can stay in the stat tiles.
  - **Presets** (`src/core/decision.ts:27,29`): "Doubtful calls ring through with a caution." and "Doubtful calls come with a caution." Keep the preset *names* (PRO-BAR M5). The parent page and fridge card can keep "warning", which is the parent's word.
  - **Stopped-caller page** (`site/index.html:138`): `<strong>If GuardLine stopped your call</strong>`.
  - **Setup step 6** (`public/app.js:1078`): step 6 title becomes `'Saved numbers'`.
  - **Facts** (`public/app.js:1352`): "Optional: add a secret question only close family can answer". And `public/app.js:798`: page title `'Secret question'`, matching the nav.
- **Test.** After the change, grep for "with a warning" on family-facing pages (the parent page and fridge card are allowed) and for "answered your call". Zero hits.
- **Backfires for:** nobody.

---

## MINOR

### MINOR 9. One-word last lines in big headings
- **Screens:** `01-home-fold-d-light` ("dad."), `40-deck1-d-light` ("mom.").
- **Fix.** Add `text-wrap: balance;` in three places:
  - `site/style.css:101` (`.display`)
  - `site/style.css:103` (`.title, .h-title`)
  - `launch/deck/index.html`, the `h1` and `h2` rules (lines 30-31)
- **Verified in browser.** The hero becomes 3 even lines (`polish/fix-balance.png`).

### MINOR 10. Straight quotes in visible text
- **Where:**
  - `src/core/scenarios.ts:11,18,25,80`: `The "grandson in jail" call`
  - `site/index.html:268`: the ask script
  - `site/index.html:325-326`: the parent page
  - the deck (`launch/deck/index.html`) and the dashboard scripts (step 2, step 8)
- **What she sees.** The site's own quotes are curly ("…"), so these look pasted.
- **Fix.** Use “ ” and ’, for example `The “grandson in jail” call`.

### MINOR 11. On the public site the "Advanced" summary looks like a heading, not a control
- **Screen:** `04-try-d-light_1`.
- **Cause.** `display: flex` on `summary` removes the disclosure triangle (`site/style.css:365`). The dashboard's summaries keep it.
- **Fix.** Add `details summary::before { content: "▸"; margin-right: 8px; } details[open] > summary::before { content: "▾"; }`.

### MINOR 12. Scenario cards in one row start at different heights
- **Screen:** `04-try-d-light_0`. "The pharmacy" sits 11px lower than "The doctor's office".
- **Fix.** `site/style.css:346`: change `align-content: center` to `align-content: start`.

### MINOR 13. Self-labelled honesty
- "Honest limits" (`site/index.html:230`) and "Honest status:" (deck `launch/deck/index.html:261`). Real products don't announce that they are honest; it reads as defensive.
- **Fix.** Use "Limits" and "Status:". The content stays.

### MINOR 14. Landing bottom: two routes to the same page, and the main ask is outlined
- **Screen:** `01-home-d-light_2`. The "Set it up for a parent" button and the "For families" card both go to `#setup`.
- **Fix:**
  - `site/index.html:131`: use `class="btn primary"`.
  - Delete `site/index.html:136` (the For families card).
  - `site/style.css:433`: change `grid-template-columns: 1fr 1fr 1fr` to `1fr 1fr`.

### MINOR 15. "What setup takes" ends on "Ready?" with two equal link cards
- **Screen:** `08-setup-d-light_2`. There is no primary next step.
- **Fix.** Replace `site/index.html:292-296` with:

  ```
  <div class="cta"><a class="btn primary" href="…README.md#protect-someone">Read the setup guide</a><a class="btn" href="dashboard/#/p/r2/setup/1">See the setup screens</a></div>
  ```

- Also `site/index.html:285`: replace "Arithmetic: COSTS.md" with "How we worked it out" (same link). A raw `.md` filename on a consumer page reads as a repo.

### MINOR 16. The stopped-caller page says "reach her another way" twice
- **Screen:** `10-stopped-d-light`.
- **Fix.** The first line is PRO-BAR wording; keep it. Change `site/index.html:303` to: "If you hung up before the tone, no message was left. Her family can still see that you called and what you told the assistant, and can delete it."

### MINOR 17. The "Mom hears" panel repeats the consent promise
- The "She is asked first" note (`site/index.html:96-99`) repeats the first promise card (`:115`), with the same parenthetical. It also makes the three panels uneven (`01-home-d-light_1`: big gap under "You see").
- **Fix.** Delete `site/index.html:96-99`. The panel is about what she hears.

### MINOR 18. The alert copy is ambiguous
- "If Mom is on the phone now, call. Open to see." (`src/alerts.ts:44`, mirrored in `site/app.js:155`). "Call" whom, and why?
- **Fix.** `GuardLine put a call through to ${who} with a caution. If ${who} may still be on that call, phone ${who} now. Open for details.`
- **Caution.** This is a real alert line. Run it past the psych review per HANDOFF rule 10 before shipping.

### MINOR 19. Settings shows an orphan sentence
- "It's late for a call. Try after 9 AM." (`public/app.js:883`) appears with no button or context (`22-dsettings-d-light_0`).
- **Fix.** `` `To ask ${L} on the phone about sharing every call, come back after 9 AM.` ``

### MINOR 20. The desktop nav leaves out the family dashboard
- Today it is reachable only from the hero button and the phone menu (`site/index.html:31-36`).
- **Fix.** Add `<a href="dashboard/#/p/r1">Family dashboard</a>` after "Be the caller", and the same link to the footer list (`:353`).

### MINOR 21. The dashboard sample banner is four sentences
- **Screen:** `20-dhome-m-light_0`. It takes 4 lines and about 100px on a phone before the product.
- **Fix.** `scripts/build-site.mjs:20`: `<strong>Sample dashboard · fictional data.</strong> Nothing here calls a phone; changes stay in this tab. <a href="../">Back to the demo</a>`

### MINOR 22. Setup step 5: the code pills sit above the text line
- **Screen:** `35-dsetup5-d-light_0`.
- **Fix.** `public/style.css:167` (`.code`): add `vertical-align: middle;`.
- **Verified in browser** (`polish/fix-code-pill.png`).

### MINOR 23. Deck jargon
- **Slide 8** (`launch/deck/index.html:208`): "Twilio rings her (the <Dial> after the stream)" becomes "Twilio rings her phone directly". At `:202`, change the kicker "Fail open" to "When things break".
- **Slides 9 and 10** (`:223`, `:237`): replace "docs/REDTEAM.md" with "Method and scripts on GitHub", and "arithmetic in docs/COSTS.md" with "arithmetic on GitHub".
- **Slide 1** (`:92`): keep the "since then" story (DECK-CRITIC #4), but say it plainly: "Won first place at NJX × 1435 Capital, April 2026. Since then we audited our own winning build, fixed what the audit found, and made screening failures ring her phone. This deck describes the finished product; it has not yet taken a real call." This is less specific than the current line (CLAIMS-AUDIT line 32), so it makes no new claim. Say "open dashboard and forgeable webhooks" aloud if a judge asks.

### MINOR 24. Dashboard call page: the back link sits under the H1 and uses a text arrow
- **Where:** `public/app.js:661`. It shows "← All calls", underlined, under the title. On the site it is a chevron link above the title.
- **Fix.** Use `class: 'back'` with no underline (`text-decoration: none`). Insert it before the H1: let `page()` (`public/app.js:278-283`) accept an optional `back` node and render it first.

### MINOR 25. The hero lead says "puts … through" twice
- **Where:** `site/index.html:67`.
- **Fix.** "When a number your parent hasn't saved calls, GuardLine answers first and asks who is calling and why. Real callers are put through, doubtful ones come with a spoken caution, and likely scams are stopped. Saved numbers ring straight through." These are the og:description's own claims, so nothing new.

---

## Where the team's wish and the person's need pull apart

The team wants every page to prove the demo is honest. That explains the repeated "sample", "estimate", "not yet checked", "pre-written model answers" and "Honest limits". Dana needs to understand in one read what her mother will hear and what she will see.

Every caveat is true. Said five times, though, the honesty stops reading as candour and starts reading as an unfinished product. Say each caveat once, where it matters:
- the banner, for "sample"
- the setup page, for cost and testing
- the "Type your own" card, for "no AI"

Nothing on these screens works against her. No manipulation found.

## Not checked
- Print layouts (fridge card, deck PDF).
- The sign-in page in a real deployment.
- Screen readers. A11Y-REVIEW-2 covers them.
- Every dark-mode slice. Spot checks on home, the dashboard and the deck showed the same issues as light mode, plus nothing new.
