# G6 final review of the launch kit

Done 2026-11-28, 17:29 to 17:40 PST, read-only, at HEAD 07e6964. Files: `launch/deck/index.html`, `launch/DEMO.md`, `launch/VERDICT.md`, `launch/QA.md`, `launch/index.html`, `launch/walkthrough/index.html`, `docs/LESSONS.md`. Checked against HANDOFF hard rules, PRO-BAR Part 1, `docs/COSTS.md`, `docs/REDTEAM.md` (and `npx tsx scripts/redteam-report.ts --full`, which gives 0/75 false stops under both the rules-only and the scripted judges), `src/core/lines.ts`, `src/core/decision.ts`, `src/call-flow.ts`, `src/alerts.ts`, `src/auth.ts`, `src/api.ts`. Items in G6-factcheck, G6-psych and G6-critic are not repeated.

Walkthrough in Playwright at 390x844 and 1280x800 (deviceScaleFactor 1): 15 s of autoplay, then paused and stepped through all 11 lines with Next. Every line shows its finished state (no blank scene), the controls stay in place, Back is disabled at 0:00 and Next at the end, there are no console errors and no sideways scroll. It runs 1:46. Dana's alert, the whispers and the result cards all match `src/alerts.ts` and `src/core/lines.ts`. `tests/launch-walkthrough.test.ts` passes (7/7). Screenshots: `/tmp/claude-0/-home-user-NJX-hacks26/c8541c9a-50d4-56ee-af60-09f94b3732a0/scratchpad/final-*.png`.

Every money figure, red-team figure, timeout, lockout, B2 server-down line, M6 emergency line, whisper and alert text is consistent across the deck, DEMO, QA, VERDICT and the walkthrough. None of these files has an emergency word list, a "Built by" placeholder, preset names or a claim that a real call was taken.

## BLOCKER

None.

## MAJOR

1. **Deck slide 3 and slide 4: "She is asked first" is not true yet (PRO-BAR B1, rule 8; this is the psych review's unactioned "outside this diff" note).** `POST /go-live` with `without_consent: true` (`src/api.ts:512`) lets a number go live before she has said yes. B1's test ("the number cannot go live until consent from the setup call is recorded") fails, so the promise line must not be printed. If Margaret learns this later, she finds out she was screened before anyone asked her.
   - `launch/deck/index.html`, current: `<strong>She is asked first.</strong> During setup GuardLine calls her, with her daughter beside her: 1 turns it on, 2 keeps it off. (If the family skips that call, it asks on the first call it puts through.)`
     replace: `<strong>She is asked.</strong> During setup GuardLine calls her, with her daughter beside her: 1 turns it on, 2 keeps it off. (If the family skips that call, calls are screened until she is asked on the first one it puts through.)`
   - `launch/deck/index.html`, current: `<td>Yes, presses 1 (setup call, or her first put-through call)</td>`
     replace: `<td>Yes, presses 1 (setup call; if the family skips it, her first put-through call)</td>`

## MINOR

2. **Deck slide 1: an absolute promise to the innocent caller.** The product has a path for callers who were wrongly stopped. `launch/deck/index.html`, current: `Real callers get through.`, replace: `Real callers are put through, and a stopped caller can leave a message for her family.`

3. **"The caller never hears the word scam" is more than the code guarantees.** The fixed lines are tested. The live voice model is only told not to say it (`src/realtime.ts:134`); its output is not checked. Deck slide 6 already words this correctly. Change the two spoken lines together, because the test compares them.
   - `launch/DEMO.md` row 7 and `launch/walkthrough/index.html` beat 7, current: `The caller never hears the word scam.`, replace: `GuardLine's own lines never say the word scam.`
   - `launch/DEMO.md` claims checklist, current: `| The caller never hears "scam" |`, replace: `| GuardLine's own lines never say "scam" (the voice model is told not to) |`

4. **QA Q6 heading talks down to the parent (PRO-BAR "no talking down").** `launch/QA.md`, current: `**6. Why would grandma accept this?**`, replace: `**6. Why would an older parent accept this?**`

5. **QA Q7 has four sentences, but the header and the launch page say two each** (B2's wording has to stay word for word, so change the claim, not the answer).
   - `launch/QA.md`, current: `Each answer is two sentences.`, replace: `Each answer is two sentences; Q7 adds the required server-down wording word for word.`
   - `launch/index.html`, current: `the 15 hardest, answered in two sentences each.`, replace: `the 15 hardest, each answered in a few sentences.`

6. **QA Q4: the "so" still reads as cause and effect** (the earlier psych finding was only partly applied). `launch/QA.md`, current: `there is no spending cap, so 100 extra stopped calls`, replace: `there is no spending cap: 100 extra stopped calls`

7. **The walkthrough labels a cited statistic and the failure rules "Sample data".** The $3,000 card is a press-reported figure, not sample data. `launch/walkthrough/index.html`, current: `$('scene-tag').textContent = s.key === 'cost' ? 'Estimate' : 'Sample data';`, replace: `$('scene-tag').textContent = s.key === 'cost' ? 'Estimate' : s.key === 'stat' ? 'Reported figure' : s.key === 'breaks' ? 'How it is built' : 'Sample data';`

8. **LESSONS: a server crash does not give a caution.** On a server crash Twilio rings her directly, unchecked (deck slide 8; the `<Dial>` after `<Connect>` in `src/twiml.ts`). `docs/LESSONS.md`, current: `Fail open: the call rings through with a caution when the screener, voice session or server fails;`, replace: `Fail open: the call rings through when the screener, voice session or server fails (with a caution, except when our server dies mid-call);`

9. **LESSONS: the disclosure wording.** `LINES.disclosure` says "the call is transcribed". `docs/LESSONS.md`, current: `disclosure that an automated assistant is screening and may transcribe`, replace: `disclosure that an automated assistant is answering and that the call is transcribed`

10. **LESSONS effort table: the numbers have gone stale.** The branch is now at 236 commits and 199 files changed, with 40 review files (the table says 196, 157 and 36). `docs/LESSONS.md`, current: `| Measure | Value | Source |`, replace: `| Measure (snapshot taken 17:11 to 17:30 PST; the branch kept moving) | Value | Source |`

11. **The committed `site/launch/deck/index.html` is stale.** It still shows "0 of 20" and "37 of 40" and has no walkthrough link. The Pages workflow rebuilds it, but the committed copy disagrees with `launch/`. Run `npm run build:site` before the final push. There is no text change to make.
