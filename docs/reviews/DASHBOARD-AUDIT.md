VERDICT: CHANGES (10)

Counts: 2 BLOCKER, 4 MAJOR, 4 MINOR

# Dashboard audit: the family dashboard as a product

Psychologist audit of the GuardLine family dashboard (`public/index.html`, `public/app.js`, `public/style.css`) at HEAD 6159a35, seen through the sample build.

**How it was checked**
- Ran `npm run build:site` and served `site/` on 127.0.0.1:8431.
- Drove Playwright Chromium at 390x844 and 1280x800 through `dashboard/`: first visit, People, setup 1 to 4 for a new person (Ruth), `#/p/r2/setup/5..9` (Walter: call, yes, test call, "it rang"), Margaret's home, and eight call pages (stopped with and without a message, caution, emergency caution, unchecked, clean, missed, hung up). Then Saved numbers, Secret question, Settings (with Advanced open), the fridge card, Walter's home right after setup, and the phone menu.
- One scratch-only change: an unchecked (`direct`) call was injected into the mock through Playwright route interception. The repo mock has no such call.
- Two behaviours were checked again by script: the one-tap trust on a stopped row, and "Call Dad now" after the yes.
- Scripts, about 70 screenshots and the page text are in `/tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/audit/` (`walk.js`, `verify.js`, `shots/`).
- No console errors and no horizontal overflow at either width.

**Not repeated:** anything fixed or listed in QA-PASS-9, CODE-REVIEW-5, POLISH-REVIEW or PSYCH-REVIEW-6-DASHBOARD. Their fixes are in place: header and logo match, Advanced box, call-page back link, unchecked icon, step 8 script wording, the declined notice, caution banner wording ("Call Mom" secondary, hint first), and the fallback link hiding after a yes.

**Evidence labels**
- **Observed:** seen in the sample build, or verified by script.
- **Code:** read in the source, with file and line.
- **My inference:** what the person feels. This audit ran no user tests and did no web research, so nothing here is labelled measured or reported.

**Not done as worded:** the vault copy (`~/vault/raw/…`) was not written, because access to `~/vault` was denied in this session.

## Arrival states

**First evening.** Dana, 46, at her father Walter's kitchen table at 9:30 PM, phone in hand. Walter, 81, sits beside her, half curious and half wary. She has about 30 minutes of his patience. She wants three things: his yes, his phone set up, and to go home sure it works. She fears three things: breaking his phone, him feeling handled, and doing it wrong without knowing.

**Weekly check-in.** Thursday, 12:40 PM, at her desk. Her phone buzzes: "GuardLine: a call it wasn't sure about." She has 30 seconds and one question: "Is Dad all right, and do I need to do anything?" Her attention is split, and her thumb is scrolling fast.

## BLOCKER

### 1. Home caution banner says "Mom heard a warning on the call", which may be untrue
- **Screen:** `#/p/<id>` home, the "A call came through with a caution" banner (`public/app.js:610`).
- **What she experiences.** She reads "(555) 555-0202, Saturday 8:30 PM. Mom heard a warning on the call." and relaxes: Mom was warned. A `held` call only means GuardLine rang Mom with a caution queued.
  - If Mom did not pick up, nobody heard anything. `/voice/after-dial` appends "Her phone rang and was not picked up." to `risk_reasoning`, the caller is offered voicemail, and the outcome stays `held`.
  - The push she just tapped says it correctly: "If Mom answered, a caution played first" (`src/alerts.ts:44`).
  - So push and dashboard disagree, and the dashboard says more than happened. It breaks the honesty rule at the exact moment she is deciding whether to call.
  - The call page then shows "Put through with a caution" above "Could not tell who the caller was. Her phone rang and was not picked up." The note also says "her" for Dad.
- **Evidence.** Code (`src/twilio.ts:270-283`, `src/alerts.ts:44`, `public/app.js:610`). Her relief, and then the confusion on the call page: my inference.
- **Fix.**
  - **Banner sentence:** `${number}, ${dayTime}. If ${L} answered, ${L} heard a caution first.`
  - **When the call was not picked up:**
    - Best: the server records the `DialCallStatus` as a field such as `answered: true | false | null`. Until then, detect the note.
    - Sentence: `${number}, ${dayTime}. ${L}'s phone rang but was not picked up, so ${L} did not speak to this caller.`
    - Drop the "If you call, ask how ${L} is first." line in this case, and keep "See what was said".
  - **Server note:** "The phone rang and was not picked up." (no "her").
- **Test.** Seed one held call that was answered and one that was not. Show five people the home screen and ask "Did your mother talk to this caller?" Pass: the unanswered case gets "no" from 5 of 5. Today the banner leads them to "yes".
- **Backfires for:** nobody. The sentence gets more conditional only where the facts are.

### 2. One tap on a stopped scam row makes that number ring Mom forever, with no question asked
- **Screen:** home, "Voice messages" and "All calls" rows. The text button "Always let this number through" sits directly under "Transcript: Grandma it's me, call me back at this number, and don't tell Mom." (`public/app.js:560`, `trustButton(..., quiet=true)`).
- **What she experiences.** She is scrolling fast on her phone during the check-in, and her thumb lands on the blue underlined line. There is no dialog: the number is saved at once (**verified in browser**). "Sam · (555) 555-0201", a "GuardLine was sure" bail-money scam, now skips every check. The hint "Callers can fake a number…" is hidden in lists. Undo means noticing the small status line and going to Saved numbers.
  - On a product whose whole job is to stop this caller, a mis-tap is all it takes to switch the protection off for this caller.
  - It also invites a worried daughter to "let through" the voice saying "Grandma it's me", which is exactly the scam.
- **Evidence.** Observed (`verify.js`: one click, no `dialog[open]`, Sam now listed under "Always ring through"). The risk to her mother: my inference.
- **Fix.**
  1. In lists, do not offer the action on `outcome === 'blocked' && sure === true` rows. Keep it on hung-up and caution rows and on every call page.
  2. Everywhere, put it behind `confirmDialog`:
     - Title: `Let ${number} ring ${L} with no questions?`
     - Body, first paragraph: `GuardLine stopped this caller: ${risk_reasoning || 'it judged the call a likely scam'}.` Use this paragraph only when the call was stopped.
     - Body, second paragraph: `Saved numbers skip every check, and callers can fake a number. Only do this if you know who it is.`
     - Confirm button: `Let it ring through`. Cancel keeps the default focus.
- **Test.** Five people do the phone check-in task ("see what happened this week"). Prediction: 0 accidental saves after the fix (today, count them). Separately, play them Sam's message and ask "would you let this number through?" Watch whether the dialog's first line changes the answer.
- **Backfires for:** a family member clearing a real caller who was wrongly stopped (PRO-BAR "first false stop"). It costs one more tap and one more screen, and the call page still has the button. That is the right price for a stop GuardLine was sure about.

## MAJOR

### 3. The caution push opens the People page, which says nothing about the call
- **Screen:** the ntfy push, then `/`, then `#/people` (admin). The push `Click` is `${PUBLIC_BASE_URL}/` for every alert and for the weekly summary (`src/index.ts:54,159`). An admin at `#/` is sent to `#/people` (`public/app.js:321`).
- **What she experiences.** She taps "GuardLine: a call it wasn't sure about" and lands on "People GuardLine answers for". Margaret's card reads only "Mom said yes on the phone on November 15." There is no sign of the call, so she wonders whether she opened the right thing. Two more taps (Margaret, then See what was said) before she learns anything, inside a 30-second window.
- **Evidence.** Code and observed (`01-first-m.png`, `02-people-*`). Abandonment risk in week two: my inference.
- **Fix.**
  - **Push links:** per-person pushes and the weekly summary use `${base}/#/p/${r.id}`. The id is a random UUID, so no personal data goes into the URL.
  - **`render()`:** when an admin hits `#/` and exactly one person exists, go to `#/p/<id>`.
  - **People card:** make the first line a status, before anything else:
    - live: `On · this week: ${stopped} stopped, ${caution} with a caution`
    - not live: `Setup not finished: ${first missing item}`
  - **Unfinished card:** add a button `Continue setup` that opens the first missing step. Step 1 promises "their card on the People page shows what is left", but today the card has text and no link.
- **Test.** From the push, time to reach the caution call's transcript. Prediction: 1 tap and under 10 seconds after the fix, against 3 taps and about 20 seconds today.
- **Backfires for:** an admin protecting two parents, who still lands on People. The status line covers them.

### 4. Setup ends on "GuardLine has not checked any calls this week", above the test call that it just checked
- **Screen:** step 9's "Go to Dad's calls" goes to `#/p/r2` (`44-home-r2-after-setup-m.png`).
- **What she experiences.** This is the reward moment of the evening: Dad said yes and the test rang. The first bold sentence on the page reads like failure: "GuardLine has not checked any calls this week. Last working check: Sunday 1:30 AM. If you think calls are missing, make a test call." She just made one, and it is listed below.
  - The missing backup ("if GuardLine's server is down, calls will not reach Dad") is the one real risk left, and it sits collapsed in a grey "1 setup step is not finished" box between two empty lists.
  - There is no "GuardLine is on for Dad". `allQuiet` is false because of that same open issue.
- **Evidence.** Observed. `summaryBlock` excludes test calls (`public/app.js:478-481`), and `issues` render inside `<details>` (`:617`). Deflation at the finish: my inference.
- **Fix.**
  - **No real calls yet, but GuardLine is live and a test call exists:** `GuardLine is on for ${L} (since ${time}). Your test call came through. Real calls will show here, and you'll get an alert when one needs you.`
  - **No calls at all:** keep the current sentence, but change "Last working check" to "Last call GuardLine checked".
  - **Unfinished setup:** take issues out of `<details>`. Show them first as a `notice warn` with a button, for example: `One thing left: the backup for when GuardLine's server is down. Without it, calls to ${L} will not ring if the server stops.` with [Finish step 4].
- **Test.** Five people finish setup on the sample, then answer "Is it working, and is anything left?" Pass: 5 of 5 say "yes, it's on" and name the backup.
- **Backfires for:** nobody.

### 5. Step 8 after Dad's yes: the "Call Dad now" button stays live, and the next job appears out of sight
- **Screen:** `#/p/<id>/setup/8` after `consent_at` is set (`24c-setup8-yes-m.png`, 3,274px tall at 390 wide).
- **What she experiences.** Dad presses 1 and hears "Thank you. GuardLine is on." On her screen almost nothing moves:
  - The script "Dad, GuardLine is going to ring you now…" is still there.
  - "Call Dad now" is still a live blue button, and keyboard focus is still on it (**verified**: visible, enabled, focused).
  - The section she now needs, "Now set up Dad's phone (about 3 minutes)", has appeared further down the page.

  With Dad beside her, the likely wrong moves are calling him a second time, or thinking it is done because Dad was just told "GuardLine is on". Also at 390 wide, every step's footer stacks Back, Skip and the primary button left-aligned at three different widths, with the primary last (`.wiznav`). On this page that is "Back / Skip the test for now / Finish setup".
- **Evidence.** Observed and code (`public/app.js:1490-1519`). The re-call risk and the "done" misread: my inference.
- **Fix.**
  - **Once `consent_at` is set:**
    - Hide `ask`, `hears`, `callBtn` and the "If Dad does not want this…" line.
    - Show one ok notice in their place: `${L} said yes. Next: set up ${L}'s phone, below.`
    - Then `document.getElementById('phone-h').focus()` with scroll-into-view (give it `tabindex="-1"`).
  - **Status wording:** "GuardLine is ready since 1:30 AM" becomes `GuardLine is ready. Calls reach it once ${L}'s phone is set up (below).`
  - **Wizard footer, CSS:** `@media (max-width: 520px) { .wiznav, .wizright { flex-direction: column-reverse; align-items: stretch; } .wiznav .btn { width: 100%; text-align: center; } }`. The primary button then sits on top at full width, and Back sits at the bottom.
- **Test.** Five people on the sample with the 3-second mock yes. Count presses of "Call Dad now" after the yes (prediction: 0, against at least 1 today), and the time from the yes to opening the phone steps.
- **Backfires for:** someone whose parent pressed 1 by mistake. The yes stays visible, and Settings can pause it.

### 6. The test call needs a second phone, and she learns that at the very last step
- **Screen:** step 8, "Then make a test call", item 1: "From a phone that is not in the contacts, call Dad's real number." Step 1 lists only "Steps 2 and 8 need your parent and their phone."
- **What she experiences.** Her own phone is almost certainly saved in Dad's contacts, so her test call would ring straight through and prove nothing. That is also listed later as a failure cause: "You called from a number that is saved in the contacts." She finds out at the end of a 30-minute evening, with nothing to call from. The likely result is "Skip the test for now", which leaves exactly the gap step 9 warns about.
- **Evidence.** Code (`public/app.js:1148, 1482, 1471`). The dead end: my inference.
- **Fix.**
  - **Step 1, last paragraph, add:** `For the test call in step 8 you also need a second phone that is not saved in their contacts, such as a partner's phone, a work phone or a landline.`
  - **Step 8, item 1, replace with:** `Use a phone that is not saved in ${L}'s contacts. Your own phone is probably saved, so it would ring straight through and test nothing. A partner's phone, a work phone or a landline works. Call ${L}'s real number: …`
  - Do not suggest hiding caller ID until that has been tried on a real line.
- **Test.** Five first-run setups. Count who reach the test with no second phone at hand. Prediction: under 1 of 5 after the step 1 line, against most today. The number to watch is the share of setups that end with "Test call: not done".
- **Backfires for:** a family member who lives alone with no second phone. The early warning lets her plan (a neighbour, the next day) instead of hitting the wall.

## MINOR

### 7. Weekly check-in: what needs her is not first, and the same call appears up to three times
- **Screen:** home at 390 wide (`30-home-m.png`, 3,137px).
- **What she experiences.**
  - The week is one bold run-on sentence: "This week: 8 checked, 2 stopped, 2 put through with a caution, 3 put through, 1 hung up. Last call: Sunday 12:30 AM".
  - Stopped "Sam" appears under Voice messages and again under All calls. The hang-up appears under "Callers who hung up" and again in the log.
  - The banner says "Saturday 8:30 PM" while the same call sits under "Yesterday".
  - So she reads the same thing twice and still cannot tell whether she has seen everything.
- **Evidence.** Observed. Effect on the 30-second visit: my inference.
- **Fix.**
  - **Counts:** replace the sentence with four tiles: `2 stopped` · `2 with a caution` · `3 put through` · `1 hung up`, with a caption `8 calls this week · last call today 12:30 AM`. Use `dayHeader` words (Today, Yesterday) in the banner and the caption too.
  - **One section:** merge "Voice messages" and "Callers who hung up" into one section, `Worth a look`. It holds stopped calls with a message and hang-ups from the last 7 days, and its empty state is `Nothing to look at this week.`
  - **All calls:** under All calls, show the last 7 days and a link `Show older calls`.
- **Test.** Five people, phone, the task "Is Dad all right this week, and is there anything to do?" Prediction: median under 10 seconds, with nobody scrolling past All calls.

### 8. Step 6 does not say why she must type numbers that are already in Dad's phone
- **Screen:** step 6 and Saved numbers: "Take them from Dad's own phone's contacts. Dad's phone rings these people straight away because they are in its contacts, so add them there too. GuardLine also keeps this list so they are never asked questions."
- **What she experiences.** If the phone already rings them straight away, why would GuardLine ever ask them anything? Typing five numbers by hand, with Dad watching, feels like busywork. She skips it, and then the doctor's office gets questioned when Dad misses its call.
- **Evidence.** Code (`public/app.js:757-758`). The skip: my inference.
- **Fix.**
  - **Main text:** `Add the numbers that matter most: the pharmacy, the doctor's office and ${label}'s 3 closest people. Copy them from ${label}'s phone. When ${label} misses a call from one of them, the call goes on to GuardLine, and this list lets it through with no questions. Keep them in ${label}'s contacts too.`
  - **"Hospital and emergency" radio hint:** `Numbers here always ring through at once.` Move the sentence about emergency callers out of this hint; it is not about this list.
- **Test.** Ask five people "why add these here?" after reading. Pass: 4 of 5 mention missed calls.

### 9. "Pause" means two different things
- **Screens:**
  - Settings "Pause GuardLine": calls keep going to GuardLine's number and ring Dad as "GuardLine call", unchecked.
  - Step 9 "How to pause GuardLine": dial `*73` and turn off silencing, which takes GuardLine out of the line completely.
  - Step 9 then says "You can also pause … from Settings".
  - The fridge card calls the step 9 version "If you want it off".
- **What she experiences.** When Dad says "turn it off", she presses Settings → Pause. His phone still shows "GuardLine call" instead of the caller's number, so to him it is not off. The promise she made at the table ("If you ever want it off, just tell me") is kept only halfway.
- **Evidence.** Code (`public/app.js:856, 1563-1568, 1588`). Dad's view: my inference.
- **Fix.**
  - **Step 9:** the heading becomes `How to turn GuardLine off completely`. The last line becomes `For a short break, Pause in Settings stops the checking, but calls still arrive as "GuardLine call". If ${L} wants it off, use the steps above.`
  - **Settings, under the Pause button:** add `To turn it off completely, use the steps in setup step 9.` with the link.
- **Test.** Ask five people "Dad wants it off. What do you do?" Pass: 4 of 5 pick the phone steps, not Pause.

### 10. Two screens tell Dana less than Dad was told about hang-ups
- **Screens:**
  - Settings "What the family sees": "Only calls that were stopped or came with a caution, with their details."
  - Home caption: "you see the details of stopped calls and calls put through with a caution. Other calls are listed without details."
  - Hang-up rows do show the number, and Dad's setup call and the fridge card both say hang-ups are shared.
- **What she experiences.** If Dad asks "what can you see?", she gives the Settings answer. That is not what he agreed to, and the mismatch makes the privacy promise look careless.
- **Evidence.** Code (`public/app.js:622, 885`; `src/core/lines.ts:54`).
- **Fix, both places:** `Calls GuardLine stopped, calls with a caution, and callers who hung up on GuardLine, with their details. Other calls are listed without a number, name or what was said.`
- **Test.** grep: every family-facing description of "what you see" names all three kinds.

## Where the team and the person pull apart

The team wants wrongly stopped callers fixed fast. PRO-BAR puts "callers who hung up" at the top and the trust action on every row. Dana in her 30-second check-in is the person least able to judge a scam, and a stopped "Grandma it's me" message is built to make her tap. Finding 2 picks her mother's safety over speed: one more tap for the rare real caller.

The same tension shows in finding 1. A reassuring "Mom heard a warning" sentence makes the product feel effective, but only the conditional sentence is true.

Nothing on these screens uses guilt, fake urgency or confirm-shaming. No manipulation found.

## Checked and fine (not ranked)
- Fridge card: the blank line, "warned you about", and the off steps.
- The setup call script, which matches `SETUP_CALL.consent`.
- The declined notice.
- The disabled "Turn on GuardLine" now gives its reason.
- The stopped-call voicemail transcript is shown to the family, as Dad was told.
- Settings Advanced box.
- No overflow or console errors at 390 or 1280.
