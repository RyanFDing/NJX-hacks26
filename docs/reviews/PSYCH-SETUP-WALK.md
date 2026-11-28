Psych setup walk: 17 findings (2 blocker, 8 major, 7 minor)

VERDICT: CHANGES (17)

Psychologist walk of the family setup flow, end to end, on branch `finish`. Built with `npm run build:site`, served `site/` under `/NJX-hacks26/`, walked the sample dashboard in Playwright Chromium at 390x844: People, "Add another person", steps 1 to 9 (sample "Call Mom now" answers yes after about 3 s), fridge card, Mom's calls, Settings, reload. Screenshots are in `/tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/psych-setup/` (named `NN-step.png` below). Read alongside: `src/core/lines.ts` (SETUP_CALL, WHISPER), `public/app.js` (wizard, `viewCard`), `src/twilio.ts`, `src/forwarding-codes.ts`, `site/dashboard/mock-api.js`. Items fixed in earlier PSYCH reviews are not repeated. One earlier item is still open and listed as such (B2).

Evidence labels: **code** = read in this repo; **seen** = in my screenshots; **reported** = written by the team in code comments or docs; **my inference** = my judgement. No outside user research was gathered for this walk, so no finding is labelled measured.

## Arrival state

Dana, 46, at her kitchen table at 11 PM, on her phone. Last week her mother Margaret, 78, nearly wired "bail" money to a "grandson". Dana feels guilty that she had not done anything before. She already got through the accounts and deploy earlier this evening (that is how she is in the dashboard at all), so she is tired and has about 20 minutes of attention left. What she wants tonight: to know it is on, or at least that it is half done and safe to leave. What she fears: breaking her mother's phone so that the hospital or the doctor can't get through, and making Margaret feel spied on or stupid. Margaret is either beside her on the sofa, half-listening and wary of being "managed", or already asleep at home across town. The flow has to work for both, and today it assumes the first.

## Journey, in short

| Step | Dana thinks / feels | Where it goes wrong |
|---|---|---|
| 1 Cost (`02`) | "An hour? I have twenty minutes." Deflates. | Time is for the whole project, accounts included, which she has already done (M1). |
| 2 Talk (`03`) | Good script. "Mom's asleep, what now?" | No path for "Mom isn't here" (M1). |
| 3 Who (`06`) | Easy, clear. | Title says "protecting" while Mom may be reading over her shoulder (m4). |
| 4 Number (`08`, `09`) | Two blue buttons, green ticks. Relief. | Fine. |
| 5 Calls (`11`) | Hands Mom's phone, dials the code, sets silence. | Mom's phone is changed **before** Mom has said yes (B1). |
| 6 Saved numbers (`13`) | Types numbers off Mom's phone. | Fine, but the "add them to Mom's contacts too" job comes after silencing (folded into B1). |
| 7 Alerts (`15`) | "Test sent." Did it arrive? Not asked. | Her only reason to come back can silently fail (M5). |
| 8 Ask and turn on (`17`–`21`) | Reads a second pitch aloud. Mom hears 37 s of robot. Green "on" box, then a greyed "Turn on GuardLine". | B2, M2, M4. |
| 9 Done (`22`) | "Setup finished." Taps Print card. | Sample: card opens to "Not found" (M8). |
| Home (`25`) | First screen after "finished" is a yellow caution banner about her own test call. | M4. |
| Settings (`27`) | Sees "Ask Mom on the phone". | One tap rings Mom at midnight, as often as Dana likes (M6). |

---

## BLOCKER

### B1. Step 5 changes Mom's phone before Mom says yes, so a "no" (or stopping tonight) leaves her callers cut off, while GuardLine tells her "your phone will ring as it always did"

- **Screen.** Step 5 "How calls reach GuardLine" (`11-step5-verizon.png`, `app.js:1262-1263`): dial the forwarding code, save "GuardLine call", silence unknown callers. Mom's yes is only asked in step 8.
- **What Margaret experiences.** If she presses 2 in step 8, or Dana stops after step 5 because it is late, the phone stays changed. Every stranger's call reaches her only through GuardLine, shown as "GuardLine call", so she cannot see who is calling. A caller she does not answer hears "They aren't able to take this call right now, and no message can be left. Please try again later." That includes a doctor's office calling from a new number. The line she just heard on her phone said the opposite: `SETUP_CALL.consentNo` "GuardLine will stay off. Your phone will ring as it always did." (`lines.ts:61`). Dana's screen says the same: "Mom's phone rings as before. That is Mom's decision." (`app.js:393`). She said no, and GuardLine still shows on every unknown call and has taken her voicemail away. That is being watched, overruled and cut off, all three.
- **Evidence.** **Code:** when GuardLine is not live or declined, it rings her from the GuardLine number (`twilio.ts:60-62`), and an unanswered call that her carrier sends back gets `LINES.notAvailableNoMessage` (`twilio.ts:61`, `lines.ts:20`). **Reported:** the code comment at `twilio.ts:55-57` says that a call she did not answer comes back from her own carrier. **My inference:** that she would read this as GuardLine ignoring her no. Same state applies under Settings "Pause". The pause dialog (`app.js:828`) mentions "GuardLine call" but not the lost voicemail.
- **Fix (smallest).** Do the phone work after the yes.
  1. Step 5 keeps the route choice, the carrier and the codes on screen. It also keeps one phone task, "Save the GuardLine number in Mom's contacts as GuardLine call", because the setup call should show that name. Replace list item 2 and the iPhone/Android block with one line: **"You will set this up on Mom's phone in step 8, right after Mom says yes. Nothing about Mom's phone changes before then."**
  2. Step 8, between "Mom's answer" and "Then make a test call", add a section shown only once `consent_at` is set: **"3. Now set up Mom's phone (about 3 minutes)"**, with three steps in this order. (a) "Check the doctor, the pharmacy and Mom's closest people are saved in Mom's contacts." (b) "Dial {code} and press call." (c) The silence setting, with the iPhone/Android lines moved from step 5. Hide it if Mom said no.
  3. Until that ships, keep the spoken no-line true. `SETUP_CALL.consentNo`: **"Thank you. GuardLine will stay off. {Dana} will set your phone back to how it was. Goodbye."** `declinedNotice`, when route A and a carrier is set: **"Mom said no, so GuardLine is off. Undo the phone changes from step 5 now. Until you do, calls from numbers Mom hasn't saved show as 'GuardLine call', and those callers can't leave a message. 1. Dial *73. 2. Screen Unknown Callers: Off."**
- **Test.** On one real phone (route A), run steps 1 to 8 and press 2. Then call from an unsaved phone and let it ring out. Pass: the real caller ID shows and the call reaches her voicemail. Paper test: 5 adults read step 5 and say "has Mom's phone changed yet?". Pass: 5 of 5 say no.
- **Backfires for.** Families who use the "I can't call Mom now" fallback. They never see the new step-8 section. Show it after the fallback's go-live too.

### B2. Still open from PSYCH-REVIEW-6 #1: step 8's script still promises Mom "One button press turns it off", and it is a second, less honest pitch after step 2

- **Screen.** Step 8 "1. Ask Mom" (`17-step8-hears-open.png`, `app.js:1333`).
- **What Dana and Margaret experience.** Margaret has already heard step 2's honest version: "a machine answers… I can read what the stranger said… it will not catch every scam." Now, six steps later, Dana reads a second, softer pitch: "a receptionist… I only hear about the scam ones. One button press turns it off." The new small print, "The button is 'Pause GuardLine' in Settings", confirms that the button is Dana's, not Margaret's. Margaret now holds four different off stories. The script says one button. The call's yes-line (`lines.ts:59`) says "tell Dana". The card says dial *73 and change a phone setting. Step 2 says "any time". She is also asked twice in one evening, which is pressure, and "I only hear about the scam ones" leaves out the hung-up callers that the call itself discloses.
- **Evidence.** **Code** and **seen**. **My inference:** on the effect of a second ask.
- **Fix.** Replace the whole "1. Ask Mom" block and its small print with a heads-up, not a pitch. Heading **"1. Tell Mom the phone will ring"**. Quote: **"Mom, GuardLine is going to ring you now. It's a computer voice. It will explain, then ask you to press 1 to try it or 2 if you don't want it. Either is fine. If you ever want it off, just tell me."** Keep the line under it: "If Mom does not want this, stop here. Nothing is wrong." Also make step 2's script use the same name: "a computer voice called GuardLine answers first" instead of "a machine" (`app.js:1092`).
- **Test.** 5 people aged 65+ hear the heads-up and then the call. Ask "How would you turn it off?". Pass: 5 of 5 answer "tell my daughter", and none says "press a button".
- **Backfires for.** A parent who wanted a switch of her own. Then build a real one (a key press on a call). Don't promise one.

---

## MAJOR

### M1. Step 1 says "about an hour", and nothing tells Dana she can do her half tonight and Mom's half tomorrow

- **Screen.** Step 1 (`02-step1-cost.png`, `app.js:1084`) and step 2 (`03-step2-talk.png`).
- **What Dana experiences.** She has 20 minutes, her accounts are done, and the first screen says "Plan about an hour the first time". The README's own figure is 15 minutes for these screens. She closes the tab, or pushes on and stalls at step 2 because Mom is asleep. Nothing is saved before step 4 (`saveRecipient` runs first at "Connect this number"). There is no "stop here for tonight", and nothing brings her back tomorrow.
- **Evidence.** **Code**, **seen**, README "Protect someone". **My inference:** on the drop-off.
- **Fix.** Step 1, replace the last paragraph with: **"These 9 screens take about 15 minutes once your accounts are made. On your own you can do steps 3, 4, 6 (the numbers you know) and 7. Steps 2, 5 and 8 need Mom and Mom's phone. From step 4 on, your place is kept: Mom's card on the People page shows what is left."** Step 2, add a secondary button **"Mom isn't here. Do my part now"** that goes to step 3. Step 7, add a link beside Next when not live: **"Stop here for tonight"**, to People. People card: "Next: step 8, with Mom."
- **Test.** 5 non-technical adults, told "you have 20 minutes, your mother is asleep". Watch: how many quit on step 1 (target 0), and how many reach the end of step 7 (target 4 of 5).
- **Backfires for.** A family member who skips the talk because the button makes it easy. Step 8 is still the real consent, so the cost is small.

### M2. The setup call Margaret hears is now 85 words, about 37 seconds, seven sentences, before she may press anything

- **Where.** `SETUP_CALL.consent` (`lines.ts:47-56`), mirrored in step 8's "What GuardLine will say" (`app.js:1336-1343`, `17-step8-hears-open.png`).
- **What Margaret experiences.** A robot voice, in one hearing, at 11 PM, with her daughter watching her hands. By sentence five she has lost sentence two. PSYCH-REVIEW-4 M1 aimed for about 45 words, and the line has since grown. She presses whatever Dana's face suggests. That makes her yes Dana's yes.
- **Evidence.** **Code:** word count 85. ~140 wpm is my assumption for Polly. **My inference:** on what one hearing holds.
- **Fix.** Exact replacement, 6 sentences, about 64 words:
  1. "Hello {Margaret}. This is GuardLine, a computer voice, calling with {Dana}'s help."
  2. "If a number you have not saved calls you, GuardLine answers first and asks who it is."
  3. "Your saved numbers ring as always."
  4. "{Dana} sees only the calls it stops or warns you about, and callers who hang up on it."
  5. "{Dana} will see your answer."
  6. "Press 1 to try it. Press 2 for no. Press 3 to hear this again."

  Keep "with their number and what they said" in step 2's talk, where Dana can explain it. Update the `hears` list to match.
- **Test.** 5 people aged 70+ hear it once. Ask "What can your daughter see?" and "What do you press for no?". Pass: 4 of 5 answer both.
- **Backfires for.** Anyone who wanted every detail on the call. The talk in step 2 carries it.

### M3. The whisper on every clean call, "This call was checked by GuardLine.", tells Margaret the caller is safe

- **Where.** `WHISPER.forwarded` (`lines.ts:26`).
- **What Margaret experiences.** In plain English "checked" means "found OK". It is the last thing she hears before the caller's voice, on every call GuardLine let through, including the scams it missed. Step 9 itself says "GuardLine does not catch every scam." A smooth "grandson" who gets past the screener now arrives with GuardLine's approval. That is worse for her than no whisper.
- **Evidence.** **Code** and step 9 copy (`app.js:1476`). **My inference:** on how "checked" is heard.
- **Fix.** **"GuardLine spoke to this caller first."** It is true and neutral and gives no approval. Use the same words on the card (M7).
- **Test.** 5 people aged 70+ each hear one scripted "grandson needs bail" call, three ways: no whisper, the current line, the new line. Ask "How sure are you this is really him, 1 to 5?". Pass: the new line scores no higher than no whisper.
- **Backfires for.** Real callers, who get slightly less reassurance. That is acceptable.

### M4. The "it's on" moment is a greyed "Turn on GuardLine" button, and then a caution alarm about Dana's own test call

- **Screens.** `19-step8-after-yes.png`: a green "GuardLine is on" box, then "4. Turn it on" with a disabled "Turn on GuardLine" button under it. `22-step9-done.png`: a one-line lead "GuardLine is set up for Margaret." above a page of rules. `25-mom-home-after-setup.png`: the first screen after "Setup finished" is a yellow box, "A call came through with a caution… Mom heard a warning on the call. If you call, ask how Mom is first. [Call Mom]". That call is Dana's test. Nowhere on Mom's home does it say GuardLine is on.
- **What Dana experiences.** At the moment of relief she sees a dead button labelled with the thing she thought had just happened ("did it fail?"). Then an alarm, with Mom sitting next to her. She learns that the yellow box is noise on day one, so in week two she will take it less seriously. She ends the session not knowing what happens next or when she will hear from GuardLine.
- **Evidence.** **Code:** the yes on the call already sets `live_at` (`twilio.ts:180`; sample `mock-api.js:164`), so "4. Turn it on" (`app.js:1407`) only does something on the fallback path. **Seen.** **My inference:** on the effect.
- **Fix.**
  - (a) Step 8: once live, hide the "4. Turn it on" heading and button. The status line reads **"GuardLine is on for Mom since {11:14 PM}."**
  - (b) Store the id of the call shown in step 8 as the test call, on the server or with the recipient. Leave it out of the home caution banner and the week counts, and label its row **"Your test call"**.
  - (c) Home, for a live person with nothing open: a green card at the top, **"GuardLine is on for Mom. Nothing to do. You'll get an alert on your phone if a call needs you, and a count of the week's calls next {weekday} evening."**
  - (d) Step 9 lead when finished: **"GuardLine is on for Margaret. You're done for tonight. Put the card by Mom's phone."**
- **Test.** 5 people finish the sample flow. Ask "Is anything wrong with Mom right now?" (pass: 5 of 5 say no) and "When will you next hear from GuardLine?" (pass: 4 of 5 mention an alert or the weekly count).
- **Backfires for.** Nobody, provided only the test call is filtered and real caution calls are not.

### M5. Step 7 never checks the test alert arrived, and alerts are the whole reason Dana comes back

- **Screen.** `15-step7-test-sent.png`, `app.js:1305-1312`.
- **What Dana experiences.** "Test alert sent… If it did not, check you subscribed to the topic below." The topic is above, not below. She is doing this on her phone, and the https link opens a web page, not the app. The `ntfy://` link that opens the app exists only in Settings (`app.js:885`). Next is always live. If the subscription failed, nothing ever arrives. In week two a silent phone looks the same as "no scams", including during a caution call that is "happening now".
- **Evidence.** **Code** and **seen**. **My inference:** that a failed subscription goes unnoticed.
- **Fix.** Make the first button in step 2 of the list **"Open in the ntfy app"** (the `ntfy://` link), with the https link as "or in a browser". After "Send a test alert", show **"Did it arrive on your phone? Yes / No"**. On No: **"Open ntfy, tap +, type {topic}, tap Subscribe. Then send the test again."** Keep Next enabled, but if she answers No, add "Alerts are not working yet" to step 9's "Still to do". Change "below" to "above".
- **Test.** 5 people on their own phones. Count working subscriptions at the end of step 7. Target 5 of 5. Record today's count first.
- **Backfires for.** Someone who reads alerts on a different device. "No" only adds a to-do, it never blocks.

### M6. Settings "Ask Mom on the phone": one tap rings a 78-year-old with a robot request to share every call, at any hour, as often as Dana likes

- **Screen.** `27-settings.png`, `app.js:855-861`. Step 2 advertises it: "You can ask them later, in Settings." (`app.js:1096`).
- **What Margaret experiences.** At 11:40 PM, after setup, Dana explores Settings and taps it out of curiosity. Margaret's phone rings, "GuardLine call", asking to share everything. There is no confirm, no time check and no limit after a "2". If Dana repeats it, that is nagging by robot, and it teaches Margaret that pressing 2 only means "ask me again". The sample answers "as if they pressed 1", so the demo shows that asking works.
- **Evidence.** **Code** and **seen**. This touches the line: repeated asking that works because she tires of it.
- **Fix.** Confirm dialog. Title **"Ask Mom to share every call?"** Body: **"Ask Mom in person first. GuardLine will ring Mom's phone now. Mom presses 1 to share every call, or 2 to keep it as it is. Only call if Mom is expecting it."** Make Cancel the default. Between 9 PM and 9 AM disable it with "It's late for a call. Try after 9 AM." After a 2 or no key, hide it for 30 days and show "Mom chose to keep it as it is on {date}." Delete "You can ask them later, in Settings." from step 2.
- **Test.** Number to watch: visibility calls per family in the first month. Flag any above 1. Also ask 5 people aged 70+ how they would feel getting this call unannounced.
- **Backfires for.** A parent who asked to share and wants it done now. Asking in person, then one tap, still works.

### M7. The fridge card is mostly an off-switch manual and does not help Margaret during a call, or tell her what Dana sees

- **Screen.** `31-card-print.png` (rendered in the same tab), `app.js:1023-1026`.
- **What Margaret experiences.** The card is for the moment the phone shows "GuardLine call", or a voice says "Careful". The card explains neither. Half of it is "Settings, Apps, Phone, Screen Unknown Callers, Off", which is menu-path jargon that makes her feel slow. It calls GuardLine "an assistant". The call said "a computer voice", step 8 says "receptionist" and step 2 says "machine". It never says her saved numbers ring as always, or that Dana does not see her friends' calls. Knowing that limit is what stops her feeling watched.
- **Evidence.** **Code** and **seen**. **My inference:** on what she reaches for.
- **Fix.** Card text, in this order:
  - **About GuardLine**
  - "When a number you haven't saved calls, a computer voice called GuardLine answers first and asks who it is. Your saved numbers ring as always."
  - "If your phone shows **GuardLine call**, answer it. GuardLine spoke to the caller first."
  - "If you hear **Careful** before a call: don't give money, card numbers or gift cards on that call. Hang up and call **Dana** at ____."
  - "Dana sees only the calls GuardLine stopped or warned you about. Not your friends' calls."
  - "**If you want it off:** tell Dana. Or do it yourself: 1. Dial *73 and press call. 2. {phone setting}."

  Drop "You can turn this off any time." (it repeats the line above).
- **Test.** 5 people aged 70+ read the card for 30 s, then hear a recorded "Careful" whisper. Ask "what would you do?" and "what can your daughter see?". Pass: 4 of 5 answer both correctly.
- **Backfires for.** A parent who finds the "Careful" line patronising. It repeats the whisper word for word, which is why it stays to one sentence.

### M8. Sample only: "Print a card for Mom" and "See what was said" open a new tab where the new person does not exist, and show "Not found. Something went wrong."

- **Screen.** `23-fridge-card.png`. Links at `app.js:1481` and `app.js:1434` use `target="_blank" rel="noopener"`. The sample's state lives only in the open tab (`mock-api.js`, in-memory).
- **What Dana (or a judge) experiences.** The last tap of the whole walk, the payoff, ends on a red error. On the real product a new tab on a phone also strands her in a second tab.
- **Evidence.** **Seen.**
- **Fix.** Remove `target`/`rel` from both in-app hash links. The card already has a Back button for admins. Make "See what was said" go to the call and back.
- **Test.** Rerun the walk script. Pass: the card renders with "Dana" and the phone number.
- **Backfires for.** Nobody.

---

## MINOR

### m1. "Mom says yes on their own phone, with you beside them" reads machine-made
`app.js:1403`, `17`. Dana notices the "Mom… their" mismatch, and it makes the product feel generated. **Fix:** "The best way: sit beside Mom while GuardLine rings Mom's phone. Mom presses 1 to try it. It takes a minute." This repeats the label and passes the gendered-word check in `check-dashboard.mjs`. **Test:** 5 readers, "does anything sound odd?". Pass: none points at it.

### m2. Step 2 promises "Your friends and the pharmacy will not be asked anything"
`app.js:1093`. This is true only for numbers saved in her phone. Pharmacy reminder calls often come from other numbers (**my inference**). **Fix:** "Numbers saved in your phone, like your friends and the pharmacy, are never asked anything." **Test:** in the first-month call log, count screened calls from a pharmacy or clinic. If above 0, the line must stay qualified.

### m3. Step 9: no-printer path missing, and two unrelated promises share one paragraph
`app.js:1478-1482`, `22`. At 11 PM at Mom's house there is often no printer. **Fix:** under the button add "No printer? Copy these lines onto paper, or print it tomorrow." Split `app.js:1478` into two paragraphs: the backup line, and "Delete Mom's call history from GuardLine any time." **Test:** 5 people, "what will you do with the card tonight?". Pass: none says "nothing, no printer".

### m4. "Who we are protecting" and "People you protect" sit on screens Mom may be reading over Dana's shoulder
`app.js:1032`, `app.js:452`, `06`, `01`. PRO-BAR M1 already rejected "protect" for talking down to the parent. **Fix:** "Who GuardLine answers for" and "People GuardLine answers for". **Test:** show the step 3 screen to 5 people aged 70+, "how does this title make you feel?". Pass: none says "like a child".

### m5. Forwarding codes: three codes in one box, the carrier note is hidden, and the sample shows different, unfilled codes
`forwarding-codes.ts:31-36` shows AT&T and T-Mobile as "*61*{n}#  and  *67*{n}#  and  *62*{n}#" in a single code span (`app.js:1255`), and the card prints "#61#  and  #67#  and  #62#" for Margaret. `note` (for example "Verizon home phone uses different codes") is never shown. The sample (`mock-api.js:50-52`) shows "*71 + the GuardLine number" and AT&T codes that differ from the server's (`11-step5-verizon.png`). **Fix:** split on "and" and show "Dial 1 of 3: …" on separate lines, each with its own copy button. Show `note` under the codes. Make the sample codes match `FORWARDING_CODES`. **Test:** 5 people dial from the screen on a test phone. Pass: all 3 codes dialled correctly by 4 of 5.

### m6. Coming back tomorrow, step 9 says "Test call: not done" after a test that worked
`wiz.testSeen` is in memory only (`app.js:1430`, `1450`), so the next day's step 9 reports a test that passed as missing, and Dana thinks it broke overnight. The sample banner says "Changes stay in this tab", yet a reload wipes the new person (`28`, `29`). **Fix:** treat "test done" as "any call logged after `live_at`" (server data). Sample banner: "Changes last until you reload or close this tab." **Test:** reload after step 8. Pass: step 9 shows no test to-do.

### m7. The first weekly summary arrives at the hour she went live, so 11 PM a week later
`weekly-summary.ts:19-22` sends 7 days after `live_at` from the hourly sweep. A late-night push about her mother is the wrong mood for good news. **Fix:** send on day 7 at 6 PM server-local, or the first sweep after that. Name the evening on the step 9 / home "on" card (M4c). **Test:** check the timestamp of the first summary in a staged run. Pass: between 5 and 8 PM.

---

## The moment it turns on, and what Dana should feel and do

Today the moment of "on" happens on Margaret's phone (`consentYes`: "Thank you. GuardLine is on. Your saved numbers ring as always. To turn it off, tell Dana."). That line is good: it is short and true, and it gives Margaret the off switch in her own words. Dana's screen does not mark it. It shows a small green box, a dead button, then a test-call alarm. What she should feel is relief and permission to stop: "It's on. Nothing to do. You'll hear from me only when a call needs you." What she should do is three things, in this order: (1) do the phone settings with Mom (B1 moves them here), (2) make the test call, (3) put the card by the phone and say goodnight. Then close the tab. The reason she comes back is the alert that she has confirmed works (M5) and a weekly count on a calm evening (m7). It should not be the dashboard asking for attention.

## Where the team and the person pull apart

The team needs a recorded yes, a working forwarding setup and a finished test, ideally in one sitting, and the flow asks for them in the order that is easiest to build: phone settings, then consent, then test. Margaret needs her phone untouched until she has said yes, one short question, and a no that really leaves her phone as it was. Dana needs to stop at 11:20 PM without losing her place. Where a fix has to choose, it should protect Margaret's no (B1, B2, M6), even when that costs an extra screen or a second evening.

## What works, keep it

The step 4 trial and backup panel and its honest "not yet tested on a live phone line". "If Mom does not want this, stop here. Nothing is wrong." The `consentYes` and `consentNoKey` lines. The step 8 test-call heads-up ("It might say Careful. That is only the test. It is me calling."). The "What you will see" block in step 2. The Pause dialog's plain words. The Delete card in Settings.
