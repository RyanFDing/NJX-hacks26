VERDICT: CHANGES (7)

Psychologist review of the redesigned public demo site (site/index.html, site/app.js; all views; screenshots at 390 and 1280, light and dark), project GuardLine, for "finish: make the public site read as a real, trustworthy product". Earlier reviews are not repeated. Evidence labels: my inference unless stated. Checked 06:05 PST 2026-11-28, deadline 19:00.

Arrival state. Dana, 46, opens the link at 11 PM from a group chat, tired and guilty after reading about a scam. She has one thumb and about a minute to decide whether this is real. A friend or judge has 30 seconds. Margaret, 78, may be shown it; she must not feel watched. A stopped innocent caller arrives annoyed and a little ashamed.

Overall: it now reads as a calm, real product. No price on the landing page, no urgency, no guilt, no dark patterns found. The three-panel section and the call log are the strongest parts. Every PRO-BAR line below is present as worded. The remaining problems are three sentences that say more than the product can prove, plus polish.

## PRO-BAR line check (implemented as worded)
- B1 "Your parent says yes first": present (home promise, "She says yes first" panel, setup page). Wording matches the setup-call flow. But see MAJOR 2: it is stated as absolute.
- B2: exact words, home and How it works. See MAJOR 1 (untested, presented under "What you can count on").
- M6: both lines exact ("Delete her call history from GuardLine any time." and "A caller who says it's an emergency is always put through, with a warning to her."). Public emergency word list is gone from the page.
- M1: "Set it up for a parent" plus "Today you need about an hour and two accounts (phone and AI)." exact. It is an outlined button in a card three screens down, not in the hero; right for the order (hearing a call comes first). Fine.
- M2: no price, no dollar figure on home. Costs live on #setup with provider links and an honest "Estimate, not yet checked" tag. The bill-flood answer is plain: "There is no cap on screened calls today." Good.
- M3: clean rows read "Put through. No details kept (her choice)." with no transcript. See MINOR 5.
- M4: "Call Mom" with "Ask how she is first." appears only on caution calls (isHeld). Not on stopped, clean or saved. Correct.
- Stopped-caller line: exact, bold, under the H1.
- Menu sheet: labelled, focus trap, Escape, aria-expanded. Fine.

## MAJOR

### MAJOR 1. The site never says GuardLine has not yet taken a real call, and calls the demo "the finished product"
Where: footer, `.foot-brand` caption ("This is the free demo of the finished product."); home band title "What you can count on".
What the person experiences: Dana reads "finished product" and "What you can count on" and takes the four lines as tested guarantees. The deck says "it has not yet taken a real call"; VERDICT.md says the same; DECISIONS.md lists the server-down fallback as never tested on a real telephony account. Only the deck says so, and Dana does not open the deck. Rule 8 (honesty) and PRO-BAR B2 both ask for this.
Evidence: reported (the repo's own docs); my inference that nobody reads the deck first.
Fix, exact words:
- Footer: "GuardLine won first place at the NJX × 1435 Capital hackathon in April 2026. This is a free demo with fictional calls. It has not yet answered a real phone call."
- Home promise heading: "What GuardLine is built to do"
- Under the server-down line, a caption: "Not yet tested on a live phone line."
Test: five people read the home page and the footer, then answer "Has this answered a real call yet?" Pass: 5 of 5 say not yet. Backfires for: a judge who wants confidence; the honest line costs a little shine and protects the trust of everyone who reads the repo afterwards.

### MAJOR 2. "Her number goes live only after she presses 1" is stronger than the code
Where: home promise 1; "She says yes first" panel; setup page ("Then, during setup, GuardLine calls her once... Her number goes live only after she presses 1.").
What the person experiences: Dana believes consent is impossible to skip. src/api.ts still accepts `without_consent: true` on go-live, and the old first-call consent prompt still exists as a fallback (PRO-BAR B1 says it stays as fallback). So "only" is false.
Evidence: reported (src/api.ts go-live route, 409 unless `without_consent`).
Fix: either remove the `without_consent` path from the family setup screen (best, engineers), or word the public line: "GuardLine calls her during setup, with you beside her. Unless you choose to skip it, her number goes live after she presses 1." Do not keep "only".
Test: grep the dashboard for any UI that sends `without_consent`; if there is none, "only" holds for the product and the page can keep it. Backfires for: no one if fixed in code.

### MAJOR 3. How it works says the doctor and pharmacy are "never questioned"
Where: How it works, step 2, "Family, the doctor and the pharmacy are never questioned."
What the person experiences: Dana thinks the doctor's office is safe by role. It is safe only if the number is saved. Pharmacies and clinics often call from unsaved numbers; they would be greeted by a robot and may hang up, and Margaret misses a refill call. This is the exact false stop the page warns about elsewhere.
Evidence: my inference; the sample call log itself shows "Tasha, Dr. Lee's scheduler" and "Priya, Oak Street Pharmacy" being screened.
Fix, exact words: "Numbers she has saved, such as family and her doctor, ring straight through. Everyone else is asked who they are, so save the numbers that matter."
Test: five people read it and answer "Will her pharmacy be questioned?" Pass: 5 of 5 say "only if not saved". Backfires for: none.

## MINOR

### MINOR 4. The stopped-caller page can say something false to a caller who hung up
Where: #stopped lead and the card ("If you left your name and number after the tone, her family has it.").
What the person experiences: the bold line "Your message was passed to her family" is shown to everyone who finds the page, including a caller who hung up before the tone or never reached the message step. The line itself is mandated by PRO-BAR; keep it. The card needs one more line, and the page says nothing about what happened to their words.
Fix, exact words, add under the lead: "If you hung up before the tone, nothing was passed on. Call again, or reach her another way. What you said was transcribed, and her family can delete it."
Test: 3 people play the role of a stopped caller who hung up; ask "Did anyone get my message?" Backfires for: none.

### MINOR 5. Clean call rows truncate on phone, and "No details kept" sits next to a shown number
Where: calls list at 390px ("No details kept (her ch…", "Rang straight through,…" ellipsised, see calls-390-light.png); clean call detail ("No details kept (her choice)" yet the number is shown).
What the person experiences: cut-off text looks unfinished on the screen a judge sees first. "No details" is also not quite true when the number row is right under it.
Fix: let `.row-reason` wrap (remove ellipsis for these two kinds) and in the detail verdict use "Put through. No transcript, name or reason kept (her choice)." Keep the list row as the PRO-BAR M3 wording but wrapped.
Test: screenshot at 390 and 320; no ellipsis on any row except the quoted reason. Backfires for: none.

### MINOR 6. "Hear a scam call get stopped" plays silent text
Where: hero primary button; #play view.
What the person experiences: Dana at 11 PM taps "Hear", gets text bubbles, no sound; "Read it aloud" is off and is a browser voice. Not a lie, but a small mismatch for the 30-second judge.
Fix: keep the PRO-BAR wording; under the player title add "Playing as text. Tick Read it aloud to hear it." (the checkbox is already there; move it above the first bubble and label it so).
Test: first-time tap test with 5 people; count how many say "no sound" aloud. Backfires for: someone in a quiet room, which is why it stays off by default.

### MINOR 7. The demo shows exactly which phrases fire the keyword rules to anyone, including scammers
Where: hero decision card and call detail chips ("asked to keep it secret, mentioned arrest, warrant, bail or jail"); How it works step 4 list; "Type your own" no-model mode returns labels for any typed phrase.
What the person experiences: nothing, but a scammer can tune a script on the public page. PRO-BAR already treated the emergency word list this way. Keyword labels do not stop calls on their own, so the risk is small.
Fix: on sample calls keep the chips (they are the product's best proof); in "Type your own" show only "Keyword checks: n found", not the labels, and cut step 4 to "It looks for the signs of a scam, such as requests for money, codes or secrecy."
Test: none needed beyond reading the page as a scammer would. Backfires for: judges who like seeing the rules; they still see them on sample calls.

## What works, do not change
- Three panels with exact words (the caller hears / Mom hears / you see), including the whisper in the warning colour and the push text.
- "Ask her first" script on #setup, and "Today this works for technical helpers" with the mail-a-helper button: honest, no shame.
- Cost page: tag, links, the flood answer, no "limited time" anywhere.
- Call Mom with hint, only on cautions; clean rows with no transcript. The dashboard no longer teaches surveillance.
- Dark mode and desktop layouts read consistently with light/phone.

## Open questions
- Does the stopped caller actually get a tone and a recorded message in the live flow? The hero preview says so; the page should be checked against src/twiml.ts by an engineer.
- Do the hero and panel sections need a "set it up" path for Dana before the third screen? Not changed here; check with five people whether they find #setup in 30 seconds.
