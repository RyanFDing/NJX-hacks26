Psychologist review of the "Be the caller" practice page (public/simulator/index.html, sim.js, src/simulator.ts error strings)

VERDICT: CHANGES (9)

Arrival: Dana (52) has a mother, Margaret's real-life equivalent, who was nearly scammed. She opens the link on her phone at a kitchen table, wants to know in under a minute: "would this stop a scammer, and would it be rude to my mum's pharmacist?" Second reader: a 74-year-old who clicked out of curiosity and is wary of anything that "listens". Third: the innocent caller, who is never present but is what Dana is judging for. Evidence labels below are all **my inference** (no user data exists for this page); each has a cheap test.

## BLOCKER

**B1. "nothing you type is saved" is not true.** (index.html, `.sim-label`)
Code: the text is kept in memory for up to 15 minutes (SESSION_TTL_MS; swept only when someone starts a new call, so it can last longer), and when the model judges it is sent to the screening AI provider. Not stored in a database and not logged: that part is true. A wary older adult who types a real name or her real worry is relying on this sentence.
Current: `Practice line. No phone call is made, nobody's phone rings, and nothing you type is saved.`
Replace: `Practice line. No phone call is made and nobody's phone rings. What you type is kept for up to 15 minutes so the call can work, and it is sent to the AI service that checks calls. We do not log or store it after that. Please do not type real names, numbers or private details.`
Test: five older adults read it; ask "what happens to what you type?" Pass = 5 of 5 say "kept briefly and sent to an AI".
Backfires for: Dana, slightly (longer, more alarming). Cost is worth it; the true version is still mild.

## MAJOR

**M1. Result says "Judged by the screening AI" even when the AI failed.** (src/simulator.ts sets `lastJudge='model'` before `deps.screen`; on error the call is failed open, but sim.js `JUDGED_BY.model` still shows.)
Current: `Judged by the screening AI.` (shown with a family line "The screener did not answer (...)")
Fix: on the catch path set `lastJudge='none'` (or add `'error'`) and use:
`The AI did not answer, so nobody judged this call. It was put through with a caution.`
Also the pre-call `JUDGE.model` promise is made before the cap is checked; keep it, but the result line must follow what actually happened.

**M2. Raw error text reaches the family card.** (src/simulator.ts `failOpen('error', \`The screener did not answer (${err.message}) ...\`)`.)
A provider error string (model name, rate-limit text, maybe more) is shown to anonymous visitors under "Her family sees".
Current: `The screener did not answer (<error text>), so the call was put through with a caution.`
Replace: `GuardLine could not reach its checker, so the call was put through with a caution.` (log the real error server-side only, name only, as the file already does.)

**M3. "Her family sees" over-claims for put-through calls and shows model prose.** (index.html h3 + `r-family`.)
Per SETUP_CALL, by default the family sees what was said only on stopped or warned calls and hang-ups; on a clean put-through they see that a call came in and when. The card shows full reasoning for every result, so Dana will believe she gets a paragraph per call.
Current: `Her family sees` (always followed by reasoning and flags)
Replace heading: `What her family would see` and, in sim.js, when `res.action === 'forward'` set `r-family` to: `Only that a call came in, and when. They see what was said only if GuardLine stops or warns about a call, or the caller hangs up.` (leave reasoning for warn/block, and add the line `By default.` is not needed).
Test: ask Dana "if a pharmacist is put through, what does your mum's family see?" Pass = answers "just the call, and the time".

**M4. Error flow strands the visitor.** (sim.js `.catch` in submit; `end()` runs only when the message matches /ended/.)
On a 500, 409, 429 or network failure the message says "Please start a new practice call", but the "Call again" button stays hidden while the form is shown, so there is nothing to press. Also the typed line stays in the log, so a retry shows it twice, and a network failure shows the browser's raw `Failed to fetch`.
Fix: for any error that is not 400/409/429 call `end()`; remove the echoed "You" line (or the retry echo) on failure; in `post()` catch fetch rejection and throw `We could not reach the practice line. Check your connection and try again.`
Current error (500): `Something went wrong. Please start a new practice call.`
Keep that text, but it must come with a visible `Call again` button.

**M5. Offline result is shown to Dana as if it were the product.** (JUDGE.offline, JUDGED_BY.offline)
A family member deciding whether to trust GuardLine may see a keyword-only verdict, miss that it is weaker, and judge the whole product on it. Current wording tells her where, but not what it means.
Current: `Today's limit for the screening AI is used up, so a simple keyword check judges instead. On a real call, the AI judges.`
Replace: `Today's AI limit is used up, so a simpler keyword check is judging this practice call. It is weaker than the real thing, so results may differ. Try again tomorrow for the real check.`
Current: `Judged by the keyword check only (the AI limit for today is used up).`
Replace: `Judged by a simple keyword check, not the AI.`
Backfires for: nobody; slightly lowers the "wow" of an unfair block, which is the honest outcome.

## MINOR

**m1. "3 questions asked" is wrong on an emergency or early finish.** (`questionsAsked: 3 + followups`.) A caller who says "emergency" on turn one was asked 1 question.
Current: `3 questions asked.`  Replace: count real receptionist questions, or drop the number: `GuardLine asked the caller N question(s).` with N from the transcript.

**m2. "listening" suggests recording audio.** (sim.js)
Current: `GuardLine is listening…`
Replace: `GuardLine is reading that…` for opening answers, `GuardLine is checking…` for the judged round (can take several seconds; the live-call "still checking" line is not mirrored, so no sign of life after that).

**m3. The lede does not say it is typed, and hides what the visitor cannot know.** A grandchild claim triggers a question about Pepper the dog that no visitor can answer; Dana will read that as a bug.
Current: `Say who you are and why you are calling: a pharmacy, a delivery driver, a grandchild, or a scammer.`
Replace: `Type what a caller would say: a pharmacy, a delivery driver, a grandchild, or a scammer. GuardLine may ask something only real family would know. Try answering as a stranger would.`
Also current `GuardLine answers the way it answers a real call.` -> `The receptionist's words are the real ones. This practice call is typed, so there is no voice or hold time.`

**m4. PHONE.block hides who the caller was told what.** Current: `Her phone does not ring. You were asked to leave a message, which her family would see.` Replace: `Her phone does not ring. The caller is asked to leave a message, and her family would see it.` (The visitor is playing the caller; "you" mixes roles on a card titled "Margaret's phone".) Also the "warn" result sounds identical to "forward" to the caller; add to PHONE.warn: `Her phone rings, with a caution first. The caller heard nothing different.` (this is the strongest reassurance for the innocent-caller worry.)

**m5. API error strings read as jargon or blame.**
- `Too many tries. Please wait a minute.` -> `That was a lot of messages quickly. Please wait a minute and try again.`
- `You have started a lot of practice calls. Please try again later.` -> `That is the limit for practice calls from this connection for now. Please try again in an hour.`
- `Cross-site request refused.` -> `This page could not send your message. Please open the practice line from guardline's own page and try again.`
- `The request was not valid JSON.` and `That is too long.` -> `That message could not be read. Please try again.` / `That is too long. Please keep it to 300 characters or fewer.`
- `Please keep it under 300 characters.` -> `Please keep it to 300 characters or fewer.` (301 is the actual limit; "under" is off by one.)
- `Type what the caller says.` is fine. `One moment, the last line is still being checked.` is fine.
- `This practice call has ended. Start a new one.` is fine; add `(Calls last 15 minutes.)` so an idle visitor knows why.

## Not done
The agent file asks for a vault copy in ~/vault/raw; the brief says to edit no file but this one, so it was skipped.

---

# Round 2

Scope: sample-caller chips and prefill, reworded banner/lede/card strings, the offline "never straight through" sentence, API error strings, and the hospital sample. Checked by running `detectEmergencyClaim` on the sample lines (my inference elsewhere is labelled).

VERDICT: CHANGES (4)

## BLOCKER
None.

## MAJOR

**R2-M1. Hospital sample ends the call at line 2, before the visitor says why they called.** (index.html chip + sim.js `SCRIPTS.hospital`)
Verified (measured): `...a nurse at County General's emergency department.` matches the emergency rule (the word "emergency"); the same text without "'s emergency department" does not. The visitor presses "Say it" expecting a third line (the box is pre-filled), gets a result card instead, and reads it as a bug or as GuardLine ignoring the reason. It also teaches the wrong thing: the emergency rule is meant to react to a claim of an emergency, not to the name of a hospital ward.
Smallest page fix (sample text only, rules untouched):
Current line 2: `This is Grace, a nurse at County General's emergency department.`
Replace: `This is Grace, a nurse at County General.`
The call then ends at line 3 (`accident`), after the reason is said, which matches the "Emergencies" label. Verified (measured): lines 1-2 alone do not trigger; with line 3 they do.
Also add a one-line expectation so it is honest whichever line ends it. Current group heading: `Emergencies`. Replace: `Emergencies (the call ends as soon as an emergency is mentioned)`.
Test: five people play it; count how many say "why did it stop?" Target 0.

**R2-M2. The offline sentence is shown as if the family would read it, and it reads like a fault.** (src/simulator.ts, appended to `reasoning`; shown under "What her family would see")
Current: `<keyword reasoning> Without the AI, GuardLine puts the call through with a caution, never straight through.`
Problem: it is simulator commentary, not what a real family message says, and a pharmacy visitor sees "caution" with no reason except the missing AI. "never straight through" sounds like an unexplained rule.
Replace: `<keyword reasoning> The AI was not available, so GuardLine adds a caution instead of putting the call straight through.`
(Better still, keep the family card to the family-facing text and put this sentence in `r-meta` next to "Judged by a simple keyword check, not the AI." Needs a small code change; the wording above is the cheap version.)

**R2-M3. The lede promises "the same checks" even when the offline check is judging.** (index.html lede; the judge notice only appears after "Call Margaret", so the lede is read first)
Current: `GuardLine says the same words and makes the same checks as on a real call; here you type instead of speaking.`
Replace: `GuardLine says the same words as on a real call and runs the same screening steps; here you type instead of speaking. If the AI is unavailable, a simpler check takes its place, and the page says so.`
Backfires for: nobody; slightly longer.

**R2-M4. Prefill runs out silently, and "Pepper." is a non-sequitur if the follow-up differs.** (sim.js `prefill`, `SCRIPTS.sam`, `SCRIPTS.driver`)
After the last scripted line, `prefill()` leaves the box empty with a required field and no hint; the AI or the keyword check may ask a different question than the one line 4 answers (my inference: the offline check will not ask about the dog at all).
Fix: when the script is used up or the question is unexpected, show a hint. Add `input.placeholder = 'Answer in your own words'` in `prefill()` (set to `''` while a scripted line is present). Add to the intro line: `...press "Say it" to send it, or change it first. The follow-up questions may differ, so answer in your own words if a line does not fit.`

## MINOR

**R2-m1. Intro line wording.** Current: `Or play a sample caller. Each line is filled in for you; press "Say it" to send it, or change it first.` Replace: `Or try a sample caller. One tap starts the call and fills in what the caller says; press "Say it" to send each line, or change it first.` (It currently hides that a tap starts the call, so visitors who expected a preview are surprised.)

**R2-m2. "Real callers" heading and the hospital chip.** `A nurse at the hospital` sits under "Emergencies" but the result gives no hint that a real hospital and the family-emergency scam sound the same, which is the whole reason it is never blocked. Chip label current: `A nurse at the hospital`. Replace: `A "nurse" with news of an accident`. (The quotes mark that GuardLine cannot tell if it is real; it matches the `"grandson"` chip style.)

**R2-m3. FAMILY_CLEAN is a promise about the real product.** Current: `They see what was said only if GuardLine stops or warns about a call, or the caller hangs up.` I did not verify this against the family notification code; if "hangs up" or "warns" differ from what is sent, fix it before launch. Verify rather than reword.

**R2-m4. Hospital emergency reasoning mentions "it was put through".** Current: `The caller mentioned an emergency. GuardLine never stops these calls, so it was put through at once with a caution.` Replace `it was put through` with `her phone rings` (the visitor's mental model is the phone card, not a transfer): `The caller mentioned an emergency. GuardLine never stops these calls, so her phone rings at once, with a caution.` (Same text exists in src/core/simulate.ts line 127; keep the two in step.)

**R2-m5. Error strings (all fine except two).**
- `That is the limit for practice calls from this connection for now. Please try again in an hour.` The real wait is the `Retry-After` value; "in an hour" can be wrong. Replace: `That is the limit for practice calls from this connection for now. Please try again later.`
- `The practice line is busy. Please try again later.` and the 60-second variant are fine.
- `This practice call has ended (calls last 15 minutes). Start a new one.` fine. The network, 403, 400, 413, 500 texts are fine, and 500/404 now show "Call again" (checked in `sim.js` catch: `end()`). Note a 429 or 400 keeps the line in the box, which is right.

## Not done
No vault copy (the brief says edit nothing except this file).
