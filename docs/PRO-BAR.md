# PRO-BAR: make GuardLine read as a real product

Added 2026-11-28 by Ryan's local session. Everything here is a decision unless marked **OPEN**. All hard rules in `HANDOFF.md` still apply.

## Ryan's instruction, word for word

> "ok try to make it better and more professional though, like an actual product not some vibecoded crap. like use reverse engineer anything skill on multiple top products (just look up top products and draw from them, or take it from a tier list ranking on x reddit any user based opinions to get some good refernces) and take features, like gui, inspiration, etc."

## How this was made, and how far to trust it

- His local session ran the reverse-engineering tool on the live demo (captured about 05:00 to 05:30 PST on 2026-11-28, so **recheck each row against the current build first**) and on the public, signed-out pages of Aura, Robokiller, GrandPad, and the public descriptions of the call screening built into Pixel and iPhone.
- Limits: the dashboard, people and setup screens sit behind the demo's sign-in and were not seen (those notes come from the app's own text); no reference was captured at desktop width; user-opinion evidence is review sites and store ratings, with no direct forum threads; Robokiller's rating count is its own claim.
- Then Ryan's product psychologist audited the plan, reading the code at `origin/finish` 8bf64e0. **Part 1 is the result of that audit and wins wherever it disagrees with Part 2.**
- Take patterns and quality bars, never another product's assets, wording or look.

## Part 1: what to build, in this order

The person to build for: Dana, 46. Her mother Margaret, 78, nearly wired "bail" money last month. Dana read about it at 11 PM, feeling guilty. She is not technical and has about 20 minutes. Margaret must never feel watched, stupid, or cut off from real callers.

### Order

1. **Make the promise lines true** (B1, B2, M6 below). This decides whether anyone trusts it.
2. **One button, "Hear a scam call get stopped", and the three panels**: the caller hears / Mom hears / you see (gaps 2 and 3).
3. **Cut the "Sample" noise and show a real call log** (gaps 5 to 7).
4. **The sample dashboard opens without sign-in**, with data that mirrors the default visibility (gap 4, M3).
5. **A section for callers who were wrongly stopped** (gap 12, worded as in the minor notes).
6. **An honest "What setup takes" page**, with the cost there (M1, M2).
7. **The decision card** (gap 9).
8. **Concern-only alerts and a weekly summary** (the reason to open it a second time).
9. Presets later (M5). Then nav, deck, motion.

### Fixes to the plan (these override Part 2)

**B1. "Your parent says yes first" must be true before it is said.** Today consent is asked on the first cleanly put-through call, so calls have already been screened without her yes; she gets a three-key menu while a real caller waits; and her "no" is phrased "…and {family} will be told." Fix: consent is taken on a setup test call to her phone, with the family member beside her, before the number goes live. The live first-call prompt stays only as a fallback. The no-branch says: "…Your phone will ring as it always did. {family} will get a note that it's off." Do not print the promise line until the flow matches it. Test: the number cannot go live until consent from the setup call is recorded.

**B2. "If GuardLine is down, the call rings" is not verified yet.** The fallback flow has never been tested on a real telephony account (`docs/DECISIONS.md` says so). Until that test passes the wording is: "If GuardLine's server is down, calls ring straight to her once the backup is on. Your dashboard shows whether it is." Keep the real-call test at the top of "Needs Ryan".

**M1. The main button must not promise what the page cannot deliver, or talk down to the parent.** "Protect your mom or dad" leads to a self-hosting kit, which feels like bait, and "protect" tells Margaret she cannot cope. Primary button: "Set it up for a parent". Under it: "Today you need about an hour and two accounts (phone and AI)."

**M2. No price on the landing page.** A cost block before any value has been shown is the wrong order, and every figure must come from a provider's current pricing page with the link (rule 8). Put the cost on the setup page, link each provider price, and answer plainly "can a flood of scam calls run up my bill?": state the cap, or say that none exists.

**M3. The sample dashboard must not teach surveillance.** The real default keeps nothing for calls that went through cleanly, so sample rows for clean calls read "Put through. No details kept (her choice)." and show no transcript. Widening what the family can see to everything needs the parent's own key press on a call, not just the family admin's setting.

**M4. "Call Margaret" only where it helps.** She never heard a stopped call, so calling her about it tells her she is being watched. Show the action only on calls put through with a caution, as "Call Mom", with the hint "Ask how she is first."

**M5. Preset names, when the rules exist:** "Stop only clear scams (recommended)" · "Warn on more calls" · "Never stop a call, only ask who's calling". (Careful and Cautious are synonyms, and "Careful." is also the first word of her warning whisper.)

**M6. Two promise lines overclaim.** Transcripts also go to the AI provider under that provider's rules, and emergency detection is a keyword match. Use: "Delete her call history from GuardLine any time." and "A caller who says it's an emergency is always put through, with a warning to her."

**Minor.**
- The public How-it-works page lists the exact words that are never stopped ("accident, a hospital or the police"): that is a recipe for scammers. Use the M6 emergency line instead and take the word list off the public site.
- The page for stopped callers says only: "Your message was passed to her family. If you know her, reach her another way."
- The warning whisper ends by naming the family member; the fridge card must carry the same name.
- Do not build a "Screening a call for Mom" notification before each result: at five unknown calls a day that is about 70 pushes a week.

### What the plan was missing (build these)

- **The ask.** Give the family member a script on the setup page: "Mom, there's a receptionist for numbers you don't know. Friends and the doctor you've saved ring straight through. I only hear about the scam ones. One button press turns it off. Try it for a month?"
- **The first call from a real friend.** She gets three questions and about 40 seconds. Afterwards the family member sees "Put through: said Linda, from church → [Always let through]". Later: the parent can do the same herself with a key press during the call (write it up under `docs/next/`).
- **The first false stop.** The caller's message goes to the family, not the parent. Alert: "A stopped caller left a message. Listen in case it's real." Put "callers who hung up on the assistant" at the top of the dashboard.
- **From "I want this" to "it's on".** Today that works only for technical children. Say so on the page, offer [Send the guide to someone technical], and list under "For Ryan to review" the suggestion that he sets it up by hand for 3 to 5 families first.

### Feature shortlist, decided

| Feature (Part 2 shortlist) | Decision |
|---|---|
| 1. Caller page and wrongly-stopped section | Now |
| 2. Three-audience landing | Now. The parent's page matters most. |
| 3. Dashboard without sign-in in the demo | Now, mirroring the defaults (M3) |
| 4. Promise block | Now, true lines only. Cost block later, on the setup page. |
| 5. Presets | Later, renamed (M5), once the rules exist |
| 6. Screening notification | Never |

Also from Part 2: the deck says "Built by [team names]." Ryan has to supply the names; until then remove the line instead of shipping a placeholder, and list it under "Needs Ryan".

Run your own psychologist review on each screen and each spoken line you change (`HANDOFF.md` rule 10); this audit judged the plan, not your implementation.

---

## Part 2: the teardown report (reference; Part 1 wins where they disagree)

File names like `guardline-390x2200-….png` refer to captures on Ryan's Mac that are not in this repo. Each row is written to be actionable without them.

### Verdict
1. It reads as an honest project demo, not something a daughter could buy tonight. Home says "to protect a real person you run it with your own Twilio and OpenAI accounts", and How it works says "About an hour the first time".
2. The first screen asks the buyer to choose between 4 buttons of 4 widths before showing a single call. "Sample" appears 15+ times on the calls page (a SAMPLE badge on each of 12 cards).
3. The best screen, the family dashboard, opens on a fake sign-in ("Sample: any password works"). The deck ships "Built by [team names]."
4. **Change 1:** one clear path, "Protect your mom or dad", with a page for each of the three people: parent, family, caller.
5. **Change 2:** the sample dashboard opens straight away, and the call list reads as a real call log. **Change 3:** the tokens below plus a decision card. Fix the deck placeholder today.

### Gap list (most important first)

| # | GuardLine now (evidence) | Best reference | Exact change |
|---|---|---|---|
| 1 | No buy or set-up path; self-hosting is the only route (`guardline-390x2200-9118fb71-01-home.png`, #how) | Aura pricing: "$20/mo… billed annually, or $45 billed monthly", 14-day trial, a phone number (`aura-…-03-pricing-settled.png`) | Primary button "Protect your mom or dad" → `#start`: what you need (her number, 15 minutes with her), the cost block and the next step. Cost block shape: "About $15–21 a month in phone and AI costs, for 5 unknown calls a day (estimate)". "Run it yourself" becomes a secondary section. Any managed price is Ryan's call; no numbers invented here. |
| 2 | 4 CTAs at ~277/270/136/326px wide; on desktop they wrap to 2 uneven rows | Robokiller: one promise and one button | Keep one filled button "Hear a scam call get stopped" and one outlined "See the family dashboard", both full width on phone and 280px min on desktop. "Be the caller" and "Sample calls" move to the nav. |
| 3 | No picture of the product or the people (`…01-home.png`) | GrandPad "For Seniors" / "For Families"; Pixel and Apple explain caller vs user | Under the hero, 3 panels: **The caller hears** (the disclosure line plus 3 questions), **Mom hears** (the caution whisper, "press 1 to keep it"), **You see** (an alert and a call row). Each panel shows real UI or the exact words. ≥960px: 3 columns. |
| 4 | Dashboard sign-in wall in the demo (`…7d13d945-01-dash.png`) | GrandPad: "No passwords. No setup." | When the site runs as a sample, `dashboard/` opens signed in, with a top strip "Sample dashboard · fictional data". Real deployments keep the password and family code. |
| 5 | SAMPLE badge on all 12 cards, plus a tag, a paragraph and a banner (`…03-calls-settled.png`) | — | One global banner and one "Sample" tag next to the H1. Remove the per-card badges. |
| 6 | Card titles are editorial ("The "grandson in jail" call"); the number shows only in muted text on the detail page; the time wraps under the badge on caution cards (`.call-card .when`) | Pixel: "shows you how the caller responded" | Row = outcome icon and label (Stopped / Caution / Put through / Saved) · caller as given ("Said: grandson, no name" or "Dr. Lee's office") · their reason in quotes, 1 line · time on the right. Group rows under day headers. Use a grid `grid-template-columns:auto 1fr auto` so the time never wraps. |
| 7 | Stats are 3 stacked boxes on phone; "7 put through" includes the 2 unscreened saved numbers | — | One line: "This week: 3 stopped · 2 with a caution · 5 put through · 2 saved numbers rang". On desktop: 4 inline stat tiles. |
| 8 | Call detail: a small outcome badge, warning signs as a run-on comma list, trigger lines not marked, no actions on the public demo (`…05-call-detail.png`) | Pixel: replies show the exact words | Verdict block first: outcome (24/30 700, status colour), then one sentence of why, then warning signs as chips. In the transcript, the caller lines that matched get a 3px stop-coloured left bar and a label (e.g. "bail money"). Actions: [Call Margaret], [Always let this number through] (copy exists in `dashboard/app.js`), [Play message]. |
| 9 | The decision moment is a dashed grey "Behind the scenes" note (`…10-play-15s.png`) | — | A decision card: "GuardLine decided: Stop · sure" with the 3 checks as rows (Model: stop (sure) · Keyword checks: 4 found · Emergency mentioned: no). Surface colour, 1px line, 16px radius, slides in over 200ms. |
| 10 | Deck: "Built by [team names]."; `/favicon.ico` 404 | — | Replace the placeholder (Ryan supplies the names) and add an inline SVG favicon to the deck. |
| 11 | Nav wraps to 2 lines at 390px; header edges don't match the 760px content column (`…98438c91-01-home.png`) | — | Phone: logo plus one text button "Menu" (sheet). Desktop: header inner `max-width:1040px; margin:auto`, the same as the landing grid. |
| 12 | Innocent caller: the stopped message exists, but there is no page for a wrongly stopped caller | Robokiller "Request a blocklist exception… If your number… was incorrectly flagged" (`robokiller-…-03-exception-settled.png`) | Add a public "If GuardLine stopped your call" section: what happened, that the message went to the family, and how to reach them. The family dashboard's "Always let this number through" stays the fix. |
| 13 | Setup choices are not shown publicly | Pixel presets "Maximum / Medium / Basic protection"; iPhone "Never / Ask Reason for Calling / Silence" | Setup offers 3 named presets with one-line meanings, the default marked: "Careful (recommended): stop only near-certain scams" · "Cautious: caution on anything unclear" · "Ask only: never stop, just screen". The underlying rules must exist first; these names are proposals. |
| 14 | Trust facts are a bullet list in the middle of the page | Aura's "The Aura promise" block | A 4-item promise block: "Emergencies always ring." "If GuardLine is down or unsure, the call rings." "Your parent says yes first." "Delete everything any time." |
| 15 | No motion; bubbles and outcome snap in | Aura/Rallly ease `cubic-bezier(.23,1,.32,1)` | Bubble enter 200ms (opacity plus 4px rise). Outcome card 300ms. None under reduced motion. |

### Design tokens (keeps the 18px base, system font, brand #1f5fbf, outcome colours, dark mode)
- **Type:** display 34/40 700 −0.015em (phone 30/36); title 24/30 700; heading 20/26 600; body 18/28 400; body-strong 18/28 600; label 16/22 600; caption 15/22 400 muted, the floor for older readers. Retire 13.5, 14.4, 16.2, 18.9, 20.7, 21.6, 22.5, 27, 31.5, 32.4 and weights 500 and 800 (800 stays for the wordmark only).
- **Spacing:** 4 · 8 · 12 · 16 · 24 · 32 · 48. Card padding 16/24. List gap 8. Sections 32/48.
- **Radii:** 8 (badges, chips) · 12 (buttons, inputs; keep `--radius`) · 16 (cards, bubbles) · 24 (hero panels) · 999.
- **Colour:** keep all tokens. Add outcome icons so meaning never depends on colour alone (shield-x stop, triangle caution, check put-through, bookmark saved). Field border #767676 stays (3:1).
- **Shadow:** low `0 1px 2px rgb(27 29 33/.06), 0 4px 16px rgb(31 95 191/.06)` (blue-tinted, after Aura `0 4px 32px #2551b81f`); raised `0 12px 32px rgb(27 29 33/.12)`.
- **Motion:** 150ms fades, 200ms enters, 300ms outcome, easing `cubic-bezier(.23,1,.32,1)`.
- **Layout:** the app stays at 760px; landing max 1040px; header aligned to the same container.

### Feature shortlist (max 6)

| # | Feature | Evidence | Size |
|---|---|---|---|
| 1 | "What the caller hears" page plus a wrongly-stopped caller section | Pixel lists the exact caller lines; Robokiller has a public exception page | S |
| 2 | Three-audience landing (parent / family / caller) | GrandPad "For Seniors / For Families"; Caring.com "Overall Best Tablet for Seniors" | S |
| 3 | Sample dashboard with no sign-in, plus call-log rows | — (demo friction; baseline #10) | S |
| 4 | Promise block plus cost block | Aura (Tom's Guide "Excellent protection for the whole household") | S |
| 5 | Protection presets in setup | Pixel presets; Tom's Guide rates Pixel's automation the winner | M |
| 6 | Silent "Screening a call for Mom" then a result alert | Pixel's silent "Screening unknown number" notification | M |

**Do not build:** Answer Bots or any trolling of callers, "99%" claims, a crowdsourced number database or contact upload (Truecaller-style), countdown sales or "Save 75%", transcripts the parent must read to decide (the iPhone model), hardware.

### Screen-by-screen notes
1. **Home:** gaps #2, #3 and #14. The hackathon line moves to the footer.
2. **Sample calls:** gaps #5–#7.
3. **Call detail:** gap #8. The number shows in full on its own row with a "(fictional)" tag only in sample mode.
4. **Be the caller and player:** gap #9. Put the 10 scenarios in 3 groups (Scams / Real callers / Emergencies). Keep "Read it aloud".
5. **How it works:** turn the 7 steps into a numbered timeline. Keep "What happens when something breaks" as its own block, the cost table and "Honest limits".
6. **Dashboard and setup (inferred from `dashboard/app.js`):** the copy is already product-grade ("Card for the fridge", "Turn GuardLine back on?", "Alerts never contain names, numbers or what was said"). Feature the fridge card on the landing page.
7. **Deck:** gap #10.

### Unknowns and limits
- The dashboard, people and setup screens were not observed; notes come from source strings.
- Apple's own support page wasn't found; MacRumors was used instead. The PIRG article on iOS screening was blocked by Cloudflare.
- GrandPad's CSS loads by script and was not measured; its /pricing page returned 404.
- No reference was captured at desktop width. The deck at 390×2200 inflates slides that are sized by viewport height.
- Robokiller's "463K ratings" is its own claim. No Reddit evidence for any pick.
