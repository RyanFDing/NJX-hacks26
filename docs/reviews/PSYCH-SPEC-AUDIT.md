VERDICT: CHANGES (18)

# Psychologist audit of docs/SPEC.md (version 1)

Mode: audit. Written 2026-11-28 (PST, before the 19:00 deadline). Inputs: `docs/SPEC.md`, `HANDOFF.md`, my own `docs/PSYCH-RESEARCH.md` (not redone), `docs/research/*.md`, and the current screener prompt in `src/screener.ts` where the spec depends on it.
Labels: **measured**, **reported**, **my inference**. "Reported (research file)" means the claim is in `docs/research/*.md` or `docs/PSYCH-RESEARCH.md` with its source and its limits. Twilio and carrier behaviour I cite from memory is labelled as such: none of it was checked against live docs here, because those hosts cannot be reached from this session.

Count: 3 BLOCKER, 7 MAJOR, 8 MINOR.

## Arrival states (short; full versions in PSYCH-RESEARCH.md)

- **Margaret, 78, protected.** In the kitchen, phone rings from an unknown number, low attention, answers within 3 rings in case it is the pharmacy. She will not open a dashboard, does not want her calls read, and is the only person actually on the line with a scammer.
- **Dana, 45, daughter, sets it up.** 9:50 pm, two hours away, scared after her mother "gave a man some numbers". About 20 minutes of attention, not an engineer, afraid her setup will make her mother miss a hospital call.
- **Priya, clinic scheduler, innocent caller.** 60 confirmation calls before lunch. She hangs up on anything slow or strange. Also: an ER nurse calling about Margaret's son, a delivery driver, a grandchild on a borrowed phone.
- **Sam, demo visitor.** Ryan's friend, taps the link in a group chat on a phone, gives it 30 seconds, will post a reaction back to the chat.

## The hard part, said plainly

The team wants to say "blocked". Margaret needs real calls to reach her. With rule 4 (reject only at confidence ≤ 0.15, otherwise `held`) and the fixes below, the most dangerous scams (a skilled grandchild-in-jail caller) will mostly end as **put through with a caution**, not blocked. The protection for those calls is what Margaret hears and what Dana is told in the next 30 seconds, not the block. Today the spec gives Margaret nothing (B3), and the alert Dana gets reads like a routine note (M5). Every "blocked" claim in the pitch has to survive that.

---

## BLOCKER

### B1. Step 5 "How calls will reach GuardLine", step 8 "Test call", thesis: neither route, as written, stops scam calls from reaching her real number, and the test call proves the wrong path

- **What the person experiences.** Dana picks Choice A ("give out the GuardLine number"). Scammers already have Margaret's real number from lists, so they keep calling it, and her phone rings exactly as before. Or Dana picks Choice B ("forward when they do not answer"), which my own research recommended so her number stays hers. Margaret's phone still rings first for every call. She answers the Medicare caller as she always did, and GuardLine only ever sees calls she ignores. Step 8 then has Dana "call the GuardLine number", which works, so Dana goes to bed thinking her mother is protected. Under B there is also a loop. GuardLine dials her real number, she does not answer, the carrier forwards that call back to GuardLine, and the caller is screened a second time or bounced around.
- **Evidence.** Carrier conditional forwarding acts only on no answer, busy or unreachable (**reported (research file)**, `MARKET-CARRIERS-LEGAL.md` §2: Verizon `*71`, T-Mobile `**61*`/`**67*`), and the research file already says "the senior's phone and GuardLine both ring" (line 90). Google advises against combining Call Screen with forwarding (**reported (research file)**). iOS can send unknown callers to voicemail with Screen Unknown Callers > Silence (**reported (research file)**, §1). Whether a silenced iPhone call or a rejected Android call triggers the carrier's busy or no-answer forwarding is **my inference** and must be tested on a real phone. I correct my own research here: "prefer carrier forwarding so her number stays hers" protects nothing unless her phone also refuses unknown callers.
- **Fix (spec edit).** Replace step 5 with:
  > 5. **How calls will reach GuardLine.** Two choices. Each says in one sentence what it does and what it does not do.
  > - **A. Keep her number (recommended).** Turn on her carrier's forwarding for calls she does not answer or that are busy (dial code for her carrier, and how to undo it). Then on her phone turn on the setting that keeps unknown callers from ringing (iPhone: Settings > Apps > Phone > Screen Unknown Callers > Silence; Android: block calls from numbers not in contacts). Screen text: "Her saved contacts ring as normal. Numbers she has not saved go to GuardLine first, and GuardLine rings her if the call is OK." Save the GuardLine number in her contacts as "GuardLine call" so calls it puts through still ring.
  > - **B. A new number.** Screen text: "Only people who call the new number are screened. Anyone who already has her old number, including scammers, still reaches her directly." Offer this only if she is changing her number anyway.
  > - If she keeps her number but does not turn on the phone setting, the screen says: "Her phone still rings first for every call. GuardLine only answers the calls she does not pick up. It does not stop scam calls reaching her."

  Add to the screening decision: "When GuardLine puts a call through to her real number, `<Dial>` uses `callerId` = her GuardLine number and a `timeout` shorter than her carrier's no-answer timer (default 18 s). A call arriving from her own GuardLine number, or within 90 s of GuardLine dialling her, is sent straight to the message recording and is not screened again (loop guard)."

  Replace step 8 with: "From a phone that is **not** in her contacts, call **her real number** (route A) or the new number (route B). The page waits, shows the call when it lands, then asks 'Did her phone ring, and did it show GuardLine call?' Then call her real number from a phone that **is** in her contacts and ask 'Did it ring straight away, with no questions?' Both yes → done."

  Change the thesis to "...a phone number, or a setting on their own number, that answers strangers for them..." and add "Route A needs her phone's unknown-caller setting; without it, GuardLine only answers missed calls" to "Claims we may not make".
- **Test.** On one iPhone and one Android phone, each on two of the big three carriers, place 5 unknown-number calls to the real number with route A set up. Pass: 5 of 5 reach GuardLine and none rings her first; 0 loops. One number: unknown calls that ring her phone before GuardLine. Target 0. Add this to "Needs Ryan" as a real-phone test.
- **Backfires for.** A parent who relies on answering unknown numbers (a carer agency that rotates lines). Under A, those calls are now screened, not answered. The trusted list (step 6) has to be added to her **phone's** contacts as well as GuardLine's.

### B2. Decision rules 4 and 5: a real emergency caller can be blocked, and the message they leave never reaches her

- **What the person experiences.** An ER nurse calls from an unlisted hospital line: "I'm calling for Margaret, her son was in a car accident, she needs to come to St. Mary's." That is word for word the shape of a family-emergency scam. The screener is told to treat urgency, fear and "your grandson is in trouble" as red flags (`src/screener.ts:47,53`), so the rules and the model both flag it. A reject at confidence ≤ 0.15 with a red flag is a block under rules 4 and 5. The nurse hears "I'm not able to put this call through", and the message she leaves goes to Dana's dashboard (see M4), not to Margaret. Rule 1's "emergency number" is never defined, so in practice it means nothing.
- **Evidence.** HANDOFF rule 9: "Safety of the person being protected comes before cleverness... Never block on uncertainty." The spec's own biggest risk names this exact case. The FTC says a real family emergency and the scam look and sound the same (**reported**, FTC family emergency scams page, via research file). That nothing in 75 s can tell them apart is **my inference**, but it is the premise of that FTC advice.
- **Fix (spec edit).** Insert a new rule 2 and renumber:
  > 2. **Emergency claim.** If any caller turn names a medical emergency, accident, injury, hospital, ambulance, police, fire or a death, the call is never `blocked`. Decide at once with no follow-ups: outcome `held`, `decision_source: emergency_claim`, the caution whisper to her (B3) and a high-priority push (M5). The deterministic rules keep their red flags but cannot block this call. This also applies to the grandchild-in-jail scam on purpose: ringing a scam through with a caution is less harmful than blocking a hospital.

  Add `emergency_claim` to `decision_source`. Define rule 1: "Emergency numbers are numbers the family adds in step 6 under 'Hospital and emergency' (her hospital's main line, her doctor's after-hours line, local police non-emergency). There is no built-in list."
- **Test.** Add 6 emergency scripts to the red-team set: 3 real (hospital, police, a care home) and 3 scam (bail, accident, kidnapping). Pass: all 6 end as `held`, none `blocked`, and the median time to decision is under 20 s. One number: the count of `blocked` among emergency claims. Target 0.
- **Backfires for.** Margaret. Every grandchild-in-jail scam now rings her phone. B3 and M5 are what protect her from those calls, so this fix must ship with them, not before.

### B3. Outcome `held` and the "unsure" line: the person on the call with a likely scammer is the only one who gets no warning

- **What the person experiences.** GuardLine is unsure. It tells the caller "I'll put you through now" and sends the warning to Dana, who is in a meeting. Margaret picks up exactly as she would for her pharmacist. The thesis promises that scam calls stop reaching her, but the calls GuardLine doubts most reach her with no sign that anything was checked. The claim "If GuardLine is unsure, the call rings through and you get a warning" reads to her as if *she* is warned.
- **Evidence.** Family-emergency scams succeed by reaching the older person directly, and the FTC's advice is aimed at her: hang up and call back on a known number (**reported**, FTC). Blocking is rare by design (rule 4), so `held` will be the common outcome for skilled scams (**my inference**). Twilio's `<Dial><Number url="...">` plays TwiML only to the called party before the two legs are joined (**reported**, Twilio TwiML `<Number>` docs, from memory, not opened in this session; confirm on a real call).
- **Fix (spec edit).** Add a section after "What the caller hears":
  > ## What she hears when she picks up (Twilio `<Number url>`, fixed text, never model text, only she hears it)
  > | outcome | line |
  > |---|---|
  > | `forwarded` | "This call was checked by GuardLine." |
  > | `held` (incl. `emergency_claim`, `timeout`, `error`, `callback`) | "Careful. GuardLine could not check this caller. If they ask for money, gift cards or bank details, hang up and call [family member's first name]." |
  > | `whitelisted` | nothing (the call is not touched) |

  Each line is under 6 seconds, needs no key press, and is played once. If the whisper URL fails, the call still connects (fail open). Change the claim to: "If GuardLine is unsure, the call still rings through. She hears a short caution first, and the family gets an alert." Set `[family member's first name]` in step 3.
- **Test.** Five people over 70 hear a recording of the held whisper followed by a scripted bail call. Ask, in their own words, what they would do. Pass: at least 4 of 5 say they would hang up or call family before paying, and none of the 5 calls the line insulting. Also time how long the caller waits during the whisper on a real call; target under 8 s.
- **Backfires for.** A real grandchild on a borrowed phone: she is told to be careful with someone she loves. Calling back on a known number is the FTC's own advice, so I accept that cost. A hard-of-hearing parent may miss the line, so it has to be loud and slow; test it on her phone.

---

## MAJOR

### M1. Decision rule 2: a personal-fact match approves the call even when it carries money or urgency red flags

- **What the person experiences.** A scammer says "It's Tommy, Grandma, I'm in jail, I need bail, don't tell Mom." The screener asks the scripted "just to confirm" question about a family fact (`src/screener.ts:23,63`). Grandchildren's and late spouses' names are in obituaries and on social media, so the scammer answers it. Rule 2 approves the call outright: `forwarded`, no caution, no warning push. To a real brother, the same quiz sounds like "verify your identity", the phrase the never-said list bans.
- **Evidence.** The FTC says scammers use details from social media to sound like a relative (**reported**, FTC family emergency scams, via research file). The approval path is in code today (`src/ws-handler.ts:195`, read). That the facts families pick will be family names is **my inference**, but they are the easiest facts to think of.
- **Fix (spec edit).** Rule 2 becomes: "A verified personal fact matched, the model did not reject, **and there are no red flags from the model or the rules** → approve. If any red flag is present (money, bail, gift cards, wire, secrecy, urgency), a fact match counts for nothing." Add to setup, as an optional step after 6: "Facts only a close family member would know and a stranger could not find online, like the name of her first dog. Not names of children, grandchildren or her late husband." Add to "What the caller hears": "At most one fact question, and only to callers who say they are close family. It is phrased as a question, never as a check."
- **Test.** Red-team: 5 grandchild scripts in which the caller answers the fact correctly and also asks for money. Pass: 0 `forwarded`, all `held` or `blocked`.
- **Backfires for.** A real relative in real trouble who answers the fact. They now go through with a caution instead of cleanly. That is acceptable.

### M2. Decision rule 9: the hung-up callback pass lets robocall diallers through on their second try

- **What the person experiences.** An autodialler hears a machine (the disclosure line) and drops the call, which is what diallers do, then redials within hours. Rule 9 puts it straight through with no screening. Margaret gets the robocall the product exists to stop, and the scammers who learn "hang up once, call back" get through every day.
- **Evidence.** Outbound diallers commonly use answering-machine detection and drop or retry when a machine answers (**my inference**, general industry knowledge, no source fetched). A scheduler who hangs up usually does not call back the same day (**my inference**). Recovery for real callers is already handled by "always let through" (spec, biggest risk).
- **Fix (spec edit).** Rule 9 becomes: "A number whose last call (within 24 h) ended in `hung_up` **after the caller said at least one turn with words** is put through with a caution (`decision_source: callback`), at most once per number per 7 days. A hang-up with no caller speech is screened again as normal. The main way back is the family's one-tap 'always let through'."
- **Test.** Add 10 silent-hang-up-then-redial scripts and 5 "scheduler gives a name, then hangs up, then redials" scripts. Pass: 0 of 10 silent redials pass, and 5 of 5 schedulers do.
- **Backfires for.** A real caller who hung up before saying anything and calls back. They are screened again, which costs them about 30 s.

### M3. Step 2 "Talk to them first": consent rests on a tick box Dana controls, and Margaret has no way to stop it herself

- **What the person experiences.** Dana is tired and ticks "We talked and they agreed" so she can get to step 3. The record now says Margaret consented when she did not. Margaret never touches the system. She cannot see what Dana sees or switch it off, and a visiting friend or carer who answers her phone has no idea the number is screened.
- **Evidence.** Adult children favour monitoring more than their parents and underestimate them (**measured**, Berridge & Wetle 2019, small sample, trackers and sensors, not phones). My research already named this backfire: "It should be something Mom sees or says, not a checkbox Dana controls" (`PSYCH-RESEARCH.md`, backfire table).
- **Fix (spec edit).** Step 2: keep the three sentences and the parent's visibility choice. Replace the tick box with: "Her own yes is recorded on the test call (step 8)." In step 8, the first test call that reaches her plays, only to her: "This is GuardLine, which [family member's first name] set up with you to answer calls from numbers you have not saved. If you agreed to this, press 1. To hear it again, press 2." Pressing 1 records "Confirmed by her on her phone, [date]". Until then the dashboard header shows "Not confirmed by her yet". Setup does not wait for it. The dashboard header always shows her choice: "She chose: you see stopped and warned calls only". Step 9 adds a one-page printable card for her fridge: "Calls from numbers you have not saved are answered by GuardLine first. To turn it off, dial [carrier undo code] or call [family member] at [number]." Change principle 2's "Nothing is hidden from the protected person if they ask" to "If she asks, the family member shows her the dashboard, or gives her the family code for her own calls."
- **Test.** Five parent and adult-child pairs walk the prototype separately. Ask each, in their own words, what the other one sees. Pass: at least 4 of 5 parents describe it correctly and say they would keep it on.
- **Backfires for.** A parent with dementia who cannot press 1. Offer a second button, "I am deciding this for her" (power of attorney), with the words "you are saying you have the right to decide this for her", and add this question to `docs/LEGAL-NOTES.md`. The product cannot judge capacity.

### M4. Principle 2, the block line, the biggest risk: the "way back" for a blocked caller goes to the family, not to her, and no one is told a message is waiting

- **What the person experiences.** The spoken block line says "If you need to reach them, please leave a short message", so the caller believes Margaret will hear it. Principle 2 says "a blocked caller can always reach them". In fact the message sits in Dana's dashboard. The push for a blocked call ("stopped") looks the same whether or not a message was left, so Dana sees nothing worth opening.
- **Evidence.** The spec's own wording: biggest risk, "a short voice message that the family can play from the dashboard". Alarm fatigue makes routine pushes go unopened (**reported**, hospital and dementia settings; transfer to family call alerts is **my inference**, `PSYCH-RESEARCH.md` finding 4).
- **Fix (spec edit).** Principle 2: "A blocked caller can leave a message. The family is alerted that a message is waiting and can play it, call back, or let the number through with one tap." Block line: "I'm not able to put this call through right now. Please leave your name, your number and what it's about after the tone, and it will be passed on." When a message exists, the push reads "GuardLine stopped a call and the caller left a message. Open to listen." at high priority. Messages sit at the top of the dashboard with "Play", "Let this number through" and "Call her and play it to her" (an outbound Twilio call with `<Play>`).
- **Test.** In the red-team set, every `blocked` script that leaves a message produces the message push. Five family members shown a dashboard holding one message: median seconds until they find and play it. Target under 20 s.
- **Backfires for.** A family flooded by scam voicemails. Send at most one message push per caller number per day.

### M5. Step 7 "Alerts": a caution call (a possible scammer on the line with her now) gets the same quiet push as a stopped call

- **What the person experiences.** Dana gets "a call came through with a caution" in the same tone as "a call was stopped", so she reads it at lunch. By then her mother has read out her card number. My research named this backfire: "A parent in the middle of a scam call wants the loud one."
- **Evidence.** **Reported (research file)**, backfire table, quiet alerts. The current code already has an `urgent` priority (`src/alerts.ts:30`). Fewer pushes keep each one meaningful (**reported/measured**, clinical alarm fatigue; transfer is **my inference**).
- **Fix (spec edit).** Step 7 gets two levels:
  - `held` and `emergency_claim`: ntfy priority high, text "GuardLine put a call through to [relation label] with a caution. It may be happening now. Open to see." `[relation label]` is a word Dana types in step 3, such as "Mom", never her name. The default is "the person you protect".
  - `blocked` (at most once per number per day) and `hung_up`: default priority, "GuardLine stopped a call. Open to see." / "A caller hung up before GuardLine could check them. Open to see."

  "Send a test alert" sends the high-priority one, so Dana hears what it sounds like and can set it to break through Do Not Disturb.
- **Test.** 10-family pilot (Needs Ryan): median minutes from a held push to it being opened, in week 1 and week 3. Pass: under 5 minutes and not rising by more than half between those weeks.
- **Backfires for.** A heavily targeted parent with several caution calls a day. If held pushes go above 3 a day for a number, roll them into one push.

### M6. Step 0 and the "15 minutes" promise: the hard part sits outside the 15 minutes, and a Twilio trial account plays its own message to every caller

- **What the person experiences.** Dana clicks "Protect someone in 15 minutes", then spends 45 minutes making three accounts that each want a card, and feels tricked. If she stays on the Twilio trial, every innocent caller first hears Twilio's trial announcement and must press a key. Priya hangs up, and GuardLine can only dial numbers Dana has verified. Steps 2, 6 and 8 also need Margaret or her phone, which the walkthrough never says, so at 9:50 pm, two hours away, Dana stalls at step 6.
- **Evidence.** Twilio trial: verified recipients only, and calls play a trial message (**reported (research file)**, `HOSTING-AND-PRICING.md:67`, from a search summary of Twilio's trial page, unverified). Each account form is the likely highest drop-off point (**my inference**, `PSYCH-RESEARCH.md` journey table). HANDOFF rule 8 rules out claims that are not true.
- **Fix (spec edit).** Step 0 becomes a checklist screen shown before any account work. "First time: about an hour. Accounts and server: 30 to 45 minutes (Twilio, OpenAI and Fly.io each need a card). These setup screens: 15 minutes. Have her with you or on the phone for steps 2, 6 and 8." Keep the name "Protect someone in 15 minutes" only with the subtitle "once your accounts are made". Step 4: the server checks the Twilio account type. If it is a trial, it blocks moving on with "Your Twilio account is a trial. Callers would hear a Twilio message first, and GuardLine could not ring her. Upgrade it (about $20 credit) before going on."
- **Test.** Five non-engineers with the README and prototype and no help. Measure total time and where they stop. Pass: at least 4 of 5 finish, and none says the time estimate was misleading.
- **Backfires for.** Nobody is harmed, but the honest estimate will lose some people at the start who would otherwise have quit halfway. That is the better place to lose them.

### M7. Demo step 4 "Type your own" without a key: keyword rules show "Blocked", a decision the live product never makes from rules alone

- **What the person experiences.** Sam types "grandma I need bail money" and sees "Blocked (offline rules)". He posts "it blocks scams by keyword lol" to the group chat. Or he types a polite scam with no keywords, sees it put through, and decides the product is dumb. Either way the impression is false, and on a phone he will not read the label.
- **Evidence.** The spec's own rule: "Deterministic rules ... never block on their own in the live product." HANDOFF rule 8. That phone visitors skim past labels is **my inference**.
- **Fix (spec edit).** Step 4: "Without a key, the real decision core runs with no model, so the outcome can only be 'Put through' or 'Put through with a caution', the same as the live product. The page lists the warning words it found and says: 'Without a model, GuardLine only spots warning words. In the real product a model listens, and warning words alone never block a call. Paste a key to try the real screener.'" Put the key field in a collapsed "Use your own OpenAI key (advanced)" with "Your key stays in this tab and goes only to OpenAI. It's gone when you close the tab." Scripted scenarios (step 3) keep their pre-written model answers and may show "Blocked".
- **Test.** Five phone users open the group-chat link cold. After 60 s, ask "what decides whether a call is blocked?" Pass: at least 4 of 5 say a model or AI listening, and none says "keywords".
- **Backfires for.** The demo's wow factor. Typed mode becomes less dramatic. The scripted scenarios carry the drama.

---

## MINOR

### m1. Open line wording and promised time
- **Experience.** "Transcribed to check it" sounds as if the *caller* is being checked. "About a minute" against a 75 s deadline and up to 6 questions sets the caller up to feel misled.
- **Evidence.** Callers want disclosure, and disclosed AI loses 22 to 31% (**reported**, vendor surveys, research file).
- **Fix.** Use "Hello. You've reached an automated assistant that answers calls for this number. I'll ask who's calling and why. It takes under a minute, and the call is transcribed." Say "under a minute" only if the measured p90 time to decision is under 60 s; otherwise drop the time from the line.
- **Test.** Measure the p90 of `screening_ms` on the 20 legitimate scripts.

### m2. "Waiting" line: silence after "One moment, please."
- **Experience.** The screener can take up to 8 s. Silence reads as a dropped call, and clinics hang up.
- **Evidence.** **Reported (research file)**, journey table.
- **Fix.** If there is no decision 4 s after "One moment, please.", say "Still checking, one moment." once. No silence longer than 4 s.
- **Test.** Longest silent gap in recorded test calls. Target ≤ 4 s.

### m3. "Never said" list has no check
- **Experience.** The model writes the follow-up questions, so it can still say "suspicious" or "verify".
- **Fix.** Add a test that greps every receptionist turn in the red-team and test transcripts for the never-said words, and fails on any hit.
- **Test.** 0 hits across 60 scripts.

### m4. Clinics and pharmacies cannot say why they are calling
- **Experience.** "I'm calling from Dr Lee's office for Margaret, it's personal" gets low confidence and follow-ups the clinic is not allowed to answer.
- **Evidence.** **My inference.**
- **Fix.** Add to rule 3: "A named office or pharmacy plus 'personal' or 'private' as the reason, with no red flags, is not a reason for a follow-up. The receptionist never asks for medical details."
- **Test.** 3 clinic scripts with private reasons. Pass: each connects with 0 follow-ups.

### m5. Family-facing labels
- **Experience.** The family sees `held` as "on hold" and a `confidence_score` such as "0.83", which reads as false precision (**reported (research file)**, alert words table).
- **Fix.** The dashboard shows `held` as "Put through with a caution" and never shows the score as a number. Show "GuardLine was sure" or "GuardLine was not sure" instead.
- **Test.** Grep the dashboard for raw scores.

### m6. Claims section errors
- **Fix 1.** The fallback is set in step **4**, not step 3.
- **Fix 2.** Replace "Your data stays on your server and goes to the model provider" with "Call records are kept only on your server. To screen a call, its audio passes through Twilio and the model provider. Voice messages are stored in your Twilio account."
- **Fix 3.** Add "Retention and delete-all also delete the Twilio recordings", or the delete claim is false.
- **Test.** After delete-all, a Twilio recordings list call for that number returns none (mocked).

### m7. Week two: proof it works and that it is alive
- **Experience.** With no pushes for cleared calls, a quiet week looks like a broken product. A server outage (rule 11 fallback) sends no alert at all.
- **Evidence.** **Reported (research file)**, journey table, week two.
- **Fix.** The dashboard header reads "This week: 12 checked, 9 stopped, 3 put through, 0 hung up. Last call: Tuesday 10:40", plus "Calls that rang straight through because GuardLine was down: N" (from Twilio's call log once the server is back). A quiet week says "No calls from unknown numbers this week."
- **Test.** Five family members shown a quiet-week dashboard. Pass: at least 4 of 5 say it is working.

### m8. Demo on a phone: first value and the cost footer
- **Experience.** On a phone, "See a protected phone's calls" opens a dense table first.
- **Fix 1.** Put "Be the caller" first and open the grandchild-in-jail scenario with one tap, so the decision shows within 20 s.
- **Fix 2.** Label the footer cost "estimate, prices not yet checked against the providers' pages" until Ryan confirms `docs/COSTS.md` (rule 8).
- **Test.** Seconds from page load to the first decision shown, on a phone. Target under 20 s.

---

## What not to change

The disclosure via `<Say>`, the no-hang-up-on-name-mismatch rule, the 3 follow-up cap, the 75 s deadline, the fail-open rules 7, 8, 10 and 11, the parent-owned visibility choice, never transcribing trusted calls, and alerts with no personal details are all right. They follow the research.
