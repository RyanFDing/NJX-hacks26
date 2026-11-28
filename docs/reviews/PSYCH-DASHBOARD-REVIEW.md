VERDICT: CHANGES (22)

# Psychologist review: family dashboard, setup wizard, and every spoken or pushed line

Mode: review. Written 2026-11-28 (PST, before the 19:00 deadline). Reviewed: `public/index.html`, `public/app.js`, `public/style.css`, `src/core/lines.ts`, `src/alerts.ts`, `receptionistInstructions()` in `src/realtime.ts`, plus `src/twiml.ts` `whisper()` where it decides what she hears. Screens seen as PNGs from `scripts/check-dashboard.mjs` (home, step 1, 4 trial, 5, 6 empty, 8 waiting, 8 no, 9, fridge card); the rest I read in code. Not seen: dark mode, desktop width, the live phone audio. Nothing was heard on a real phone call.
Labels: **measured**, **reported**, **my inference**. Nothing here is measured on real users; every "reported" points to my earlier files (`docs/PSYCH-RESEARCH.md`, `docs/reviews/PSYCH-SPEC-AUDIT.md`).
Count: 2 BLOCKER, 11 MAJOR, 9 MINOR.

## Arrival state

Dana, 45, at 9:50 pm, two hours from her mother Margaret. Her mother "gave a man some numbers" last week. Dana has about 20 minutes of attention. She is not an engineer. She is afraid of two things: another scam, and that her setup makes her mother miss a hospital call. She is also a little ashamed that she is about to put a machine on her mother's phone. Margaret, 78, will meet this only as three voices on her phone: the caution, the press-1 question, and (maybe) a fridge card. In week two Dana returns only when a push arrives, or to check "is it still working?".

## The hard part, said plainly

The team wants setup to end with "set up, protected". Dana wants that too. The honest truth is that the product's two riskiest moments, the first time Margaret hears it and the moment Dana turns it off, are the ones the screens describe best-case. Three of the findings below (B1, B2, M6) are places where a screen says something kinder than the product does.

## Did the dashboard implement the audit's fixes? (checked in code and screenshots)

| Audit item | Status |
|---|---|
| B1 step 5 two routes, phone silence setting, "GuardLine call" contact, step 8 test on real number | Done (step 5, step 8). Pause instructions not updated: see B2. |
| B2 emergency claim never blocked | Done in `SOURCE.emergency_claim`; the whisper is not changed: see M9. |
| B3 caution whisper to her | Done in `lines.ts`. Wording and stacking issues: M2, M9. |
| M3 consent by her own press 1, header "Not confirmed by her yet", visibility shown, fridge card | Done in form, but it has no "no" and the prompt is shorter than the audit's: B1, M2, M4. |
| M4 voice message, high push, play/trust on dashboard | Done. No "call her" action: M1. |
| M5 high push for caution | Done. Wording: m6. |
| M6 step 1 honest about an hour; trial account stops setup | Hour: done. Trial: shown but does not stop: M5. |
| M7, m8 demo | Out of scope (not in these files). |
| m5 no raw score | Done ("GuardLine was sure / not sure"). The wording itself needs a change: M7. |
| m7 week-two line | Done. One sentence overclaims: M7. |
| m1, m2 disclosure and "still checking" | Done. "Under a minute" is not yet backed by a measurement: m7. |
| m6 data claims, delete includes recordings | Done. Button label understates: m5. |

---

## BLOCKER

### B1. Consent prompt (what Margaret hears) and "Confirmed by her" (dashboard): the only answer is yes, so the record claims a consent she could not refuse

- **What the person experiences.** Margaret picks up the first screened call. She hears: "GuardLine is now answering calls from numbers you have not saved. If that is all right with you, press 1." There is no "press 2 if it is not". If she says nothing the call connects and screening carries on, so GuardLine is already running whatever she thinks. If she presses 1 because Dana is standing next to her on the test call, the dashboard says "Confirmed by her on her phone." Dana reads that as "my mother agreed". Margaret cannot tell the machine, or Dana, "no". The prompt also does not say who set it up, so a 78-year-old on the line with an unknown caller hears a stranger's machine announce itself.
- **Evidence.** My own earlier finding was that consent should be "something Mom sees or says, not a checkbox Dana controls" (**reported**, `PSYCH-RESEARCH.md` backfire table). Adult children favour monitoring more than their parents and underestimate their objections (**measured**, Berridge & Wetle 2019, small sample, trackers and sensors, not phones). A yes-only question that proceeds either way is a checkbox on her phone instead of Dana's. That a one-option prompt gets a "yes" from most people who are being watched by their daughter is **my inference**.
- **Fix.** Words Margaret hears (`WHISPER.consent`, takes the family name):
  > "{Dana} set up GuardLine to answer calls from numbers you have not saved. If that is all right, press 1. If you do not want it, press 2 and {Dana} will be told. To hear this again, press 3."
  Press 2 records `declined_at`, sends Dana a high-priority push ("{Mom} said she does not want GuardLine. Please talk to her before going on."), and the dashboard header shows a red notice: "She said no on her phone. Talk to her before using GuardLine." Pressing nothing records nothing and the question is asked again on the next screened call, at most 3 times. Dashboard words: "Confirmed by her on her phone" stays only for a press 1; for no press show "She has not answered yet" (not "Not confirmed by her yet", which reads as a to-do against her). If press 2 cannot be built before the deadline, the minimum is: remove "If that is all right with you, press 1", say "{Dana} set this up. To turn it off, call {Dana}.", and rename the dashboard field "She heard the notice on her phone". Do not keep the word "confirmed" over a yes-only prompt.
- **Test.** Five parent and adult-child pairs walk the test call separately. Ask the parent, in their own words: "What would you do if you did not want this?" Pass: at least 4 of 5 name a working way (press 2 or call Dana). Number to watch: parents who press 1 only because the child is present.
- **Backfires for.** Dana, who now gets a "no" and has to deal with it. That is the point. Also a parent with dementia who presses 2 by accident: a push to Dana, nothing is turned off, so the harm is a phone call.

### B2. Step 9 "How to pause GuardLine", fridge card, Settings "Remove this person": turning forwarding off does not make her calls "ring as normal", because the phone is still silencing unknown callers

- **What the person experiences.** Dana, or Margaret with the card in hand, follows the only off instruction: dial `*73` ("turn call forwarding off"). Step 9 promises "Her calls then ring her phone as normal." But under route A, step 5 had her turn on "Silence unknown callers". That stays on. Her doctor's office, the hospital and her grandchild on a new phone now go to voicemail, silently, and nobody knows why. The card says "You can turn this off any time", and the red-bordered card is the one Margaret will actually read. The Settings "Remove this person" text has the same gap: "Turn forwarding off on her phone first".
- **Evidence.** Step 5 itself says "Her phone must silence callers who are not in her contacts. Then unknown callers never ring her first" (`app.js` step5). Silencing is a phone setting separate from carrier forwarding (**reported (research file)**, `MARKET-CARRIERS-LEGAL.md` §1, iOS Screen Unknown Callers). That a daughter and a mother will find the second setting without being told is **my inference**; the fear Dana carries is exactly this one (missing a hospital call).
- **Fix.** Step 9 "How to pause GuardLine" (route A):
  > "To pause GuardLine, do both of these on her phone. 1. Turn call forwarding off (dial {off code}). 2. Turn Screen Unknown Callers back to Off (iPhone: Settings, Apps, Phone, Screen Unknown Callers, Off) or turn off blocking of numbers not in contacts (Android). Until you do both, calls from numbers she has not saved will not ring her."
  Fridge card, route A: replace "To turn call forwarding off, dial *73 ..." with two short numbered lines (the code, then "Settings, Apps, Phone, Screen Unknown Callers, Off"), and add a line "If you cannot do this, call {Dana} at ____ and say you want it off." Settings "Remove this person": "Turn off forwarding and the unknown-caller setting on her phone first." Same change for the "Remove" text and the `rec.route==='B'` card line stays as is.
- **Test.** On one iPhone with route A set up, follow only the card to turn it off, then call from an unknown number. Pass: the phone rings. Also: five adults over 70 read the card and say aloud what they would press; pass at least 4 of 5 mention both steps.
- **Backfires for.** Nobody. The card gets longer, which is the cost of telling the truth; keep it large type.

---

## MAJOR

### M1. Home screen (`viewHome`): the alert said "it may be happening now", and the call is the 6th thing on the page, with nothing to do about it

- **What the person experiences.** Dana taps the high-priority push at lunch: "GuardLine put a call through to Mom with a caution. It may be happening now." She lands on a heading, a summary line of counts, a yellow "Not confirmed by her yet" box, a red "finish setup step 4" box, a grey line, then "Voice messages", "Callers who hung up", and only then "All calls", where the caution call is a row among eight. Nothing says "call her". Fear plus a page about setup chores, at the moment her mother may be reading out a card number.
- **Evidence.** The summary is the first row of the screenshot `03-home.png`; the caution rows sit at y≈1330 of 2000 in the downscaled image, below three other sections. A parent in the middle of a scam wants the loud, direct path (**reported (research file)**, backfire table, quiet alerts). That a worried person goes for the first thing that looks like an action is **my inference**.
- **Fix.** Add a first block when any `held` call arrived in the last 24 hours:
  > Heading: "A call came through with a caution"
  > Body: "{Caller number or 'Unknown number'}, {time}. If {Mom} may still be on the phone, call her now." Button (large): "Call {Mom} now" (`tel:` her real number). Then "See what was said" and "Always let this number through".
  Order the page: caution block, voice messages, setup notices (collapsed into one line "2 setup steps are not finished" that opens them), summary, hung up, all calls.
- **Test.** Five family members given the push text and the page. Seconds from opening to tapping "Call". Target under 15 s, none says "I looked for a way to call her".
- **Backfires for.** A parent who is annoyed at being rung in the middle of a real call. The button is a choice, not an automatic call.

### M2. Whisper on a held call: the caution is followed by the consent question, and the consent question is the one thing she remembers

- **What the person experiences.** `whisper()` plays the caution, then a `Gather` for the consent text, when `consent_at` is not set. On the first screened call, which may well be a real scam that GuardLine "could not check", she hears "Careful ... call Dana." and, seconds later, "GuardLine is now answering calls ... press 1." with the caller waiting on the line (and perhaps already talking). The caution gets buried under a settings question, and the caller waits up to 6 s more for silence.
- **Evidence.** `src/twiml.ts` lines 82 to 92: `say(line)` then `Gather ... timeout="6"` with `WHISPER.consent`. How long a stranger waits in silence before hanging up is the measured thing to watch (audit B3 test: "caller waits during the whisper, target under 8 s"). That older callers treat the last thing they hear as the instruction is **my inference**.
- **Fix.** Ask for consent only when the outcome is `forwarded` (a calm call) and never on `held`, `emergency_claim`, `timeout` or `error`. For `held`, play the caution only. Keep the press-1 question for the first call that is `forwarded`, and for the test call in step 8 if it is `forwarded`.
- **Test.** Record two calls: held with consent pending, held without. Seconds of whisper before the legs join, target under 8; and five people over 70 recall what they must do after the held whisper. Pass: at least 4 of 5 say "hang up and call my daughter".
- **Backfires for.** Dana, because the press-1 may not happen on the test call if the test lands as `held` (see M3). Step 8 below fixes that with a clear script.

### M3. Step 8 "Test call": Dana is told to "answer as a stranger would", so the test will probably end as a caution, and Margaret hears "Careful ... hang up" on the call her daughter is making

- **What the person experiences.** The step-8 screenshot with the "No" answers shows the test call landing as "Put through with a caution". Margaret's phone rings and says "Careful. GuardLine could not check this caller. If they ask for money, gift cards or bank details, hang up and call Dana." The caller is Dana. Margaret is confused, hangs up, and press 1 never happens. Dana then sees a yellow box saying "the likely causes are ... she did not hear the question", which blames Margaret's hearing.
- **Evidence.** `app.js` step8 list item 3 and `q.addEventListener` causes list; screenshot `13-step8-no.png`. An unknown test caller who gives a made-up name is the shape of the thing the screener holds (**my inference**, from the decision rules in `docs/SPEC.md`; not run).
- **Fix.** Replace step 8 item 3 and the intro with:
  > "Tell her what she will hear: 'The phone will ring and a voice will say who it is. It might say Careful. That is only the test. It is me calling.' Then call. When GuardLine asks, say your real name and 'I am testing GuardLine for Mom.' If her phone rings, she should answer."
  In the "did not press 1" list, delete "She did not hear the question, or pressed too late" as the first cause; put "This test call was put through with a caution, and GuardLine only asks the press-1 question on calm calls. Call again and answer the questions plainly." first (matches the M2 fix). Add under the intro: "If she does not want to do this, stop here. Nothing is wrong."
- **Test.** Five non-engineers run step 8 with a stand-in for Margaret. Pass: all 5 say what she will hear before calling, and none ends with Margaret hanging up on the whisper.
- **Backfires for.** Nobody.

### M4. Step 2 "Talk to her first": no way out if she says no, and the three sentences leave out what makes it her decision

- **What the person experiences.** Dana reads three sentences to Margaret. They say strangers will hear a machine, friends will not be asked, she can turn it off. They do not say that what strangers say is turned into text and processed by outside companies, that Dana gets alerts and can read what strangers said, or that it will not stop every scam. Then the screen asks Dana to pick "what should the family see?" for her mother. Nothing says what to do if Margaret says "I do not want this." The Next button is the only way forward.
- **Evidence.** `app.js` step2: blockquote, `vis` radios, one sentence "There is no box to tick for her." Consent that does not name what is shared is not informed (**my inference**; I am not giving legal advice, see `docs/LEGAL-NOTES.md`). Parents expect to be told and to be able to refuse (**reported (research file)**, `PSYCH-RESEARCH.md`).
- **Fix.** Add a fourth line to the quote and a stop line after:
  > "When a stranger calls, what they say is written down and checked by computer programs from other companies. I will get an alert when something looks wrong, and I can read what the stranger said. It will not catch every scam."
  > Below the radios: "If she says no, stop here. Nothing has been set up yet, and you can ask again another day."
  Change the legend to "Ask her: what would you like me to see?" Replace "Strangers will hear a machine ask who they are before the phone rings" with "When a stranger calls, a machine answers first and asks who they are and why. If it is all right, your phone then rings." (truthful for route A, where she does not ring first).
- **Test.** Five parents hear the four lines read aloud by their adult child. Ask, "What happens to what a stranger says?" Pass: at least 4 of 5 answer correctly, and none says they have to go along.
- **Backfires for.** A parent who then says no, and a daughter who is hurt. That outcome is better than a hidden "yes".

### M5. Step 4 "Her GuardLine number": a Twilio trial account is shown but does not stop her, and the "fallback" is a four-jargon chore the spec said would be one click

- **What the person experiences.** In the screenshot `09-step4-trial.png` a red "Upgrade your Twilio account first" sits above a green "The number is connected", and "Next" is blue and live. Dana, tired, goes on. Every innocent caller then hears Twilio's trial announcement and may hang up. The orange box then asks her to "create a TwiML Bin named GuardLine fallback, paste this, and choose it as 'Primary handler fails' on the number." None of those words is explained. The home screen then shows a red banner until she does it.
- **Evidence.** The spec says "a trial account must be upgraded first" and "One click points the number at the server and sets the fallback URL" (`docs/SPEC.md`, walk-through step 4). `nextB.disabled = false` runs after any connect (`app.js` step4). Each Twilio console task is a likely drop-off point (**my inference**, `PSYCH-RESEARCH.md` journey table).
- **Fix.** (1) Keep "Next" disabled while `twilio_account` is `trial` or `unknown`, and show under the red box: "How to upgrade: in the Twilio Console, open Billing and add a card and about $20 of credit. Then press 'Check again'." (confirm the Console wording before shipping; I did not open Twilio's pages). (2) Set the fallback through the Twilio API in "Connect this number" as the spec says; if that cannot be done, replace the box with numbered plain steps: "1. In Twilio, open Develop, then TwiML Bins, then Create. 2. Name it GuardLine fallback. 3. Paste this. 4. Save. 5. Open your number, find 'If the primary handler fails', choose the bin, and Save." plus one sentence: "This makes her calls ring straight through if GuardLine ever stops working." (3) Rename the status line "The fallback is not set yet" to "Not finished: her calls would not reach her if GuardLine stopped working."
- **Test.** Five non-engineers with a Twilio trial account. Count who moves past step 4 with a trial account (target 0) and minutes spent on the fallback (target under 5).
- **Backfires for.** Anyone who stops at the upgrade. The audit already accepted that cost.

### M6. Step 9 "Done" and "What happens on the next scam call": the page says things the product does not promise

- **What the person experiences.** The title is "Done" and the lead is "GuardLine is set up for Margaret", even if she skipped the fallback, the saved numbers and the test call. The heading "What happens on the next scam call" followed by "If it is a likely scam, GuardLine stops the call" tells Dana scams are stopped. The spec's own tension: skilled scams are mostly put through with a caution, and blocking needs near-certainty plus a named red flag.
- **Evidence.** `docs/SPEC.md` "The tension, said plainly" and rules 5 to 7; "Claims we may not make" (no percentage of scams stopped). `app.js` step9 lines 3 to 4 of the list.
- **Fix.** Title "Setup finished" only when fallback set, test call done and consent heard; otherwise "Setup is not finished" and a checklist with the missing items as links ("Backup if GuardLine stops: not set", "Test call: not done"). Rename the section "What happens when a stranger calls". Replace the second bullet with: "If the caller sounds like a scam and GuardLine is very sure, it stops the call. The caller can leave a message, and you get an alert." And add a last line: "GuardLine does not catch every scam. When it is not sure, her phone rings and she hears a caution."
- **Test.** Five family members read step 9 and say: "Out of ten scam calls, how many will it stop?" Pass: none says "all" or "most".
- **Backfires for.** The pitch. The spec already says the promise must not lean on "blocked".

### M7. Home and call rows: "GuardLine was sure" on a put-through call, and "No calls from unknown numbers this week" when forwarding may simply be broken

- **What the person experiences.** A row reads "Put through ... GuardLine was sure". That sounds like "GuardLine is sure this was a safe call", which GuardLine cannot know, and Dana relaxes. In week two a quiet week reads "No calls from unknown numbers this week." If the forwarding code was undone by a carrier change or a phone update, Dana reads this as good news and nobody checks.
- **Evidence.** `sureText()` is shown for every outcome (`app.js` callRow, viewCall); `summaryLine()` returns the quiet-week sentence from counts alone. A quiet week looking like a broken product was the audit's m7, and the fix swapped one false comfort for another (**my inference**).
- **Fix.** Show "GuardLine was sure" only on `Stopped`; on `Put through` show "No warning signs found"; on `Put through with a caution` show "GuardLine was not sure" (as now). Quiet week: "GuardLine has not answered any calls this week. Last working check: {date of last test call or last screened call}." Add one line under it: "If you think calls are missing, make a test call (setup step 8)."
- **Test.** Five family members shown the quiet-week page with a broken forward behind it. Pass: at least 3 of 5 say they would do a test call.
- **Backfires for.** Nobody.

### M8. "Her", "she" and "Hospital ... her" everywhere; and the caller line "She isn't able to answer right now."

- **What the person experiences.** Dana sets up her father, with label "Dad". Every screen says "her phone", "she chose", "Delete all of her call history", "Not confirmed by her yet". A caller who comes back from the loop guard is told "She isn't able to answer right now", which tells a stranger that a woman lives here, and tells a scammer the person did not pick up.
- **Evidence.** `app.js` (about 40 uses of her/she); the spec says "Never gives out any information about them" for the voice assistant, `receptionistInstructions()`; `LINES.notAvailable`.
- **Fix.** Use the label Dana typed in step 3 ("Mom's phone", "Dad's calls", "Delete everything about Dad's calls") or "their" where a label would be clumsy. For callers: `notAvailable: "They are not able to answer right now. Please leave your name, your number and what it's about after the tone, and it will be passed on."` Check the test in `NEVER_SAY` stays green.
- **Test.** Walk the wizard with label "Dad". Grep the built page text for `\b(her|she)\b`: 0 hits outside a user-typed value.
- **Backfires for.** Nobody.

### M9. Caution whisper is the same words for a bail scam and for a real hospital

- **What the person experiences.** A nurse calls from the hospital's switchboard, which is not on the list. The call is `held` with `emergency_claim`. Margaret hears "Careful. GuardLine could not check this caller. If they ask for money, gift cards or bank details, hang up and call Dana." The nurse does not ask for money. Margaret has been told to be careful of a call about her son in an accident and is left with no way to check it. Also "could not check" is not accurate for `held` calls where GuardLine did check and was unsure.
- **Evidence.** `WHISPER.held` is the same for every `held` source (`docs/SPEC.md`, whisper table). The FTC's advice for family emergencies is to hang up and call back on a number you know (**reported**, via research file).
- **Fix.** Pass `decision_source` to `whisper()`. For `emergency_claim`: "Careful. This caller says there is an emergency, and GuardLine could not check it. Before you send anything, hang up and call {Dana} or the hospital yourself." For other `held`: "Careful. GuardLine is not sure about this caller. If they ask for money, gift cards or bank details, hang up and call {Dana}."
- **Test.** Five people over 70 hear each line after a scripted scam call and a scripted hospital call. Pass: at least 4 of 5 say they would call someone they know, and none says the hospital line makes them hang up on a real hospital.
- **Backfires for.** A hard-of-hearing parent: the emergency line is longer. Keep it under 9 s and test at her phone's volume.

### M10. Visibility promise vs the list Dana sees

- **What the person experiences.** In step 2 Dana tells Margaret "I will not see your friends' calls unless you say so". The home page says "She chose: you see stopped calls and calls put through with a caution", yet the "All calls" list in the screenshot shows "Put through ... Pat from the clinic, (555) 555-0203, Said it was about: appointment" and "Saved number ... (555) 555-0204". The default choice is being broken on the face of the page, and the line she was told is not what Dana sees.
- **Evidence.** `call-flow.ts` line 196 drops the transcript for clean calls under `concerns`, but the row, number, name and stated purpose remain; the fixture list shows them. The "Settings" radio says "Calls put through cleanly are not kept." (**measured** in the screenshot; whether the live API returns those rows I did not check).
- **Fix.** Under `concerns`, do not return `forwarded` and `whitelisted` rows to the family list at all, only the counts in the summary line; or change the sentence to "She chose: clean calls show only the time." and drop the number, name and purpose for them. Either way, make step 2, Settings and the home line say the same thing.
- **Test.** Set `concerns`, place a clean call, open the dashboard. Pass: no number or name for that call appears.
- **Backfires for.** Dana, who wanted to see "that it worked". The summary count still shows it.

### M11. Error and form messages appear at the top of the page, far from the button she pressed

- **What the person experiences.** On step 5 with a long page, Dana taps "Next" at the bottom. The message "Choose her carrier first, or choose route B." appears at the top, off screen. Nothing seems to happen. She taps again. In the screenshot `10-step5.png` the red banner is at the top while Next is about 2200 px lower, and it is still showing after she has chosen Verizon.
- **Evidence.** `showError` writes to the single `#alert` element in the header (`index.html`); it is only cleared by `clearError()` on the next action; screenshot `10-step5.png`. That people do not look back up the page after tapping is **my inference**.
- **Fix.** After `showError`, scroll the alert into view and move focus to it (`alertBox().scrollIntoView({block:'center'}); alertBox().focus()` with `tabindex="-1"`), and clear it on any `change` or `input` event in the form.
- **Test.** On a phone-width screen, trigger the step 5 and step 3 errors. Pass: the message is visible without scrolling, and gone after she fixes the field.
- **Backfires for.** Nobody.

---

## MINOR

### m1. Step 1 is called "Cost" and opens with money
Dana's feeling is fear, not budget. Retitle "What it costs", and open with one line of what she gets: "GuardLine answers calls from numbers your mother has not saved and asks who is calling and why." The "$19 ... prices not yet checked" box is honest, keep it. Test: five people say, after step 1, what GuardLine does. Pass: 4 of 5.

### m2. "A: Keep her number" and "B: Give her a new number"
Letters mean nothing. Use "Keep her number (recommended)" and "Give her a new number", and keep the A/B only in code. Same in the step 5 error "or choose route B": say "or choose 'Give her a new number'".

### m3. Step 5 phone instructions are partly guesses, and one is unordered
"Open Blocked numbers (the name varies by phone)" is a hunt for a non-engineer. Add "These steps are for iOS 18 and newer; on older iPhones: Settings, Phone, Silence Unknown Callers." and for Android "Tell us the phone make and we will add the exact steps" or link to the maker's help. Put "Save the GuardLine number in her contacts as GuardLine call" before the silence setting, since silence is what stops the call. Test: five people on a real phone; time to finish step 5, target under 8 minutes.

### m4. Step 6 asks for numbers twice, in two places, without saying why
"Take them from her own phone's contacts, and add them to her phone's contacts too." For route A her phone's contacts are what ring; GuardLine's list only matters for route B and for the hospital list. Say: "Her phone rings these people straight away because they are in her contacts. GuardLine also keeps the list so they are never asked questions." Also the form legend "Which list" needs a hint under "Hospital and emergency": "Calls that mention an emergency are never stopped; numbers here ring through at once."

### m5. Settings "Delete all of her call history" also deletes saved numbers and facts
The dialog says so; the button does not. After pressing it her pharmacy is screened again. Rename the button "Delete everything GuardLine has kept about her", and add to the dialog: "After this, the pharmacy and doctor will be asked questions again until you add them back." (Mom's label instead of "her" as in M8.)

### m6. Alert texts
`held`: "It may be happening now" is true for minutes, not hours. Use "GuardLine put a call through to {Mom} with a caution. If she is on the phone now, call her. Open to see." The title stays. Add no time or number to the push (spec: nothing personal). `voicemail`: the spec's "at most one message push per caller number per day" is not enforced in `buildAlert`; confirm it is enforced where it is sent. `hung_up` has no `{Mom}`; with several people protected, Dana cannot tell whose: add `${who}`. Test: send the four pushes to five people with the lock screen visible; each says what to do next.

### m7. Disclosure line "It takes under a minute"
The audit said to keep it only if the measured p90 time to decision is under 60 s; the whole-call deadline is 75 s, so the line can be false. Either measure it (p90 of `screening_ms` over the 20 legitimate scripts) or say "It only takes a moment." Same for `stillChecking`: fine as is.

### m8. "Always let this number through"
It is the only action on a stopped voice message, and callers can fake numbers. Add under the button "Callers can fake a number, so use this only for someone you know." and an "Undo" link after saving, to Saved numbers. Test: five family members, "What happens if a scammer fakes this number?" Pass: 4 of 5 get it.

### m9. Small words
"Facts" in the main nav and "One fact" as the label: rename the nav item "Family-only fact" and label "A fact only close family would know (for example, her first dog was called Biscuit)". Fridge card: "Write the family member's phone number on the line": add an optional "Your phone number" field in step 3 and print it on the card and say it in the caution only if the family wants. "Loading" has no dots; add "Loading..." Home banner "if GuardLine is down: finish setup step 4": "Not finished: if GuardLine stops working her calls will not reach her (setup step 4)". Block line: add "right now" as the audit asked: "I'm not able to put this call through right now."

---

## What not to change

Plain wording on call rows ("Stopped", "Put through with a caution"); no raw score; "She chose" shown on the home page; Cancel focused in dialogs; type-the-name to remove a person; 48 px buttons and 18 px base type; the push texts carrying no name, number or transcript; the disclosure and "never say" list; `receptionistInstructions()` (three questions, never accuses, never names her, one short sentence). I found nothing in it that accuses, shames or invents urgency, apart from "may be happening now" (m6).

## Answers to the brief's questions

- **Setup 1 to 9 for Dana:** the load is steps 4 and 5 (Twilio console, carrier code, phone settings, saved contact), all needing Margaret's phone or Twilio's site. It cannot be done in 20 minutes of attention by a non-engineer without M5 and m3.
- **Week two:** she comes back on a push (M1) or to check it is alive (M7). Today the page cannot tell her if forwarding broke.
- **Does anything claim more than the product does:** B1 ("Confirmed by her"), B2 ("ring as normal"), M6 ("Done", "stops the call"), M7 ("sure", "No calls from unknown numbers"), M10 (what the family sees).
