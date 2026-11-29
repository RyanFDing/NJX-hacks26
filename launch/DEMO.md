# GuardLine demo scripts

Every line below describes something the product does today. What is on screen is the public demo (`https://www.rding.dev/NJX-hacks26/`) with fictional sample data, the dashboard on the seeded sample database (`DB_PATH=demo.db npm run seed:demo`), or the deck (`launch/deck/`). Nothing here claims a real call was screened: the finished phone line has not yet taken a real call. Revised after the psychologist's launch review and the deck critic (`docs/reviews/PSYCH-LAUNCH-REVIEW.md`, `docs/reviews/DECK-CRITIC.md`).

## 90-second video

Record on a phone-sized browser (390 × 844). Turn on "Read it aloud" in the call player so the lines are spoken by the browser's voices. Read slowly.

| # | Spoken line | On screen |
|---|---|---|
| 1 | "Meet Margaret, seventy-eight. She's fictional. She answers every call, because it might be the pharmacy." | Demo home page. Banner: "Demo with sample data." |
| 2 | "When a scam starts with a phone call, people sixty and over who lost money lost a median of three thousand dollars, according to press coverage of the FTC's December report." | Deck slide 2, the $3,000 card with its source caption. |
| 3 | "GuardLine answers calls from numbers she hasn't saved. Here's the grandson-in-jail scam." | Tap "Hear a scam call get stopped". |
| 4 | "It says it's an automated assistant, and asks three questions: who are you calling for, your name, what's it about." | The bubbles appear and are read aloud: disclosure, the three questions, the caller's answers. |
| 5 | "In this sample the model's answer is pre-written, but the rules that turn it into a decision are the real ones: stopping a call needs a near-certain score and a named reason." | The decision card ("GuardLine decided: Stopped (sure)"), then the red "Stopped" result with its warning signs. |
| 6 | "Her phone doesn't ring. He's asked to leave a message, which goes to her family." | Result card: "The call did not ring. The caller was asked to leave a message for her family." |
| 7 | "Now the pharmacy. Three questions, about forty seconds by our estimate, put through. GuardLine's own lines never say the word scam." | Back, tap "The pharmacy". Green "Put through". |
| 8 | "When GuardLine isn't sure, it still rings her, but she hears a caution first. Only she hears it." | Tap "The Medicare benefits call". Amber result with "Careful. GuardLine is not sure about this caller…". |
| 9 | "And a caller who says it's an emergency is always put through, with a warning to her." | Tap "The hospital". Amber "Put through with a caution". |
| 10 | "It's built so that if the screening fails, the call rings through. If the server is down, calls ring straight to her once the backup is on." | "How it works" page, "What happens when something breaks". |
| 11 | "Our estimate is about fifteen to twenty-one dollars a month for five unknown calls a day. The prices behind it come from search summaries, and we haven't checked them on the providers' pages yet. It's open source; try being the caller yourself." | Deck slide 10 (the cost table), then the URL. |

## 3-minute stage demo

Before going on stage: open the demo on the presenting phone, choose "Be the caller" → "Advanced: use the real AI check with your own OpenAI key", paste the presenter's key, and rehearse the live part five times so you know what comes back. Two people: the presenter speaks GuardLine's lines, a teammate speaks the caller's. Say "sample" every time sample data is on screen.

| Time | Spoken line | On screen |
|---|---|---|
| 0:00 | "Hands up if a parent of yours has had a call from 'Medicare' this year." | Deck slide 1. |
| 0:10 | "Picture your mom. She answers every call in case it's the pharmacy. Telling her 'don't pick up' means she misses the doctor." | Deck slide 2. |
| 0:30 | "GuardLine is a receptionist in front of her phone. Her saved contacts ring straight through. Everyone else hears an automated assistant ask three questions. And she's asked: on a setup call she presses 1 to turn it on, 2 to keep it off." | Deck slide 3. |
| 0:45 | "Give me a scam line. Anyone." (Teammate reads the judge's line as the caller; presenter types it and reads GuardLine's questions aloud.) | Phone mirrored: "Type your own" with the real screener and the presenter's key. |
| 1:10 | "That's the real screening model, live, on a line one of you just gave me. The model proposes; GuardLine's own rules decide." | The live result: whatever came back, "Stopped" or "Put through with a caution", with its warning signs. |
| 1:30 | "If it isn't sure, it doesn't block. Before the call connects, only she hears: 'Careful. GuardLine is not sure about this caller. If they ask for money, gift cards or bank details, hang up and call Dana.' And a caller who says it's an emergency is always put through, with a warning to her. A real nurse and a scammer sound the same, so we choose the nurse." | Deck slide 6. |
| 1:50 | "Her daughter sees this. These are sample calls." | Laptop: dashboard on the sample database. Weekly line, a stopped call's transcript, "Always let this number through". |
| 2:05 | "iPhones and Pixels screen calls only on a smartphone, and tell no one else. GuardLine works on a flip phone or a landline too, with the warning in her ear and the family told about the doubtful calls." | Deck slide 4, the comparison table. |
| 2:20 | "If the model fails or our server crashes mid-call, her phone still rings, and each of those paths has an automated test. If the server is down, calls ring straight to her once the backup is on. None of this has been tried on a real phone line yet; that is next." | Deck slide 8. |
| 2:35 | "Cents a call, paid by the family, about fifteen to twenty-one dollars a month at our estimate. We're looking for ten pilot families: if your parent has a flip phone or a landline and gets scam calls, try it at this address." | Deck slide 12, the URL and the ask. |

Slides 5, 7, 9, 10 and 11 are for questions (slide 5 is the sample run, if the live part fails).

### Optional live-call beat (only with a real, tested Twilio setup)

Only if a real test call has worked beforehand: replace 0:45 to 1:10 with a call from a volunteer's phone to the GuardLine number on speaker. If anything fails on stage, say "and when it fails, it rings her anyway" and show the dashboard entry, which should say "Put through with a caution".

### Before you go on stage

- Sign in to the real dashboard once beforehand. Ten wrong passwords within 15 minutes lock sign-in from that address for the rest of those 15 minutes, even with the right one; 100 wrong tries from anywhere lock everyone out the same way (`src/auth.ts`).
- Keep `launch/walkthrough/index.html` open in a spare tab. It is one self-contained file that plays the 90-second script on the sample calls without a network, so it is the fallback if the venue Wi-Fi or the live part fails (say "this is the sample run").
- Open `https://www.rding.dev/NJX-hacks26/` on your phone and the deck on the projector (`launch/deck/`, arrow keys or space; one slide fills the screen).

## Claims checklist

| Claim in the scripts | Where it is true |
|---|---|
| Says it is an automated assistant first | `src/core/lines.ts` `LINES.disclosure`, spoken by Twilio `<Say>` (`src/twiml.ts` `startScreening`) |
| Three questions | `src/realtime.ts` `receptionistInstructions` |
| She is asked first: GuardLine calls her before the number goes live (1 on, 2 off); the family can skip it, and then she is asked on the first clean call | `/voice/setup-call` + `/voice/consent?via=setup`, `POST setup/call-her`, `POST go-live` (`src/twilio.ts`, `src/api.ts`), `tests/twilio.test.ts`, `tests/api.test.ts` |
| Stopping needs a near-certain score and a named reason | `src/core/decision.ts` gates; `tests/core.test.ts` |
| The live demo runs the real screener prompt | `site/app.js` `liveJudge` uses `buildScreeningPrompt` from `src/core/prompt.ts` |
| She hears a caution when unsure | `WHISPER.held` (`src/core/lines.ts`), spoken via `<Number url>` (`src/twiml.ts`; `/voice/whisper` in `src/twilio.ts`; `src/call-flow.ts` picks it) |
| Emergency mentions are never stopped | `detectEmergencyClaim` (`src/core/rules.ts`) + gate in `applyGates` (`src/core/decision.ts`); `tests/call-flow.test.ts`, `tests/redteam.test.ts` |
| GuardLine's own lines never say "scam" (the voice model is told not to) | `NEVER_SAY` checks in `tests/core.test.ts` and `tests/call-flow.test.ts` |
| If anything breaks, her phone rings | `tests/call-flow.test.ts` "fails open", `tests/bridge.test.ts`; real-phone tests pending |
| Message for the family | `blockWithVoicemail` (`src/twiml.ts`), `/voice/recording` (`src/twilio.ts`), dashboard voice messages |
| About $15 to $21 a month | `docs/COSTS.md` (estimate, list prices from search summaries, unverified) |
| Median loss $3,000 for phone-initiated scams, 60+ | FTC Dec 2025 report as reported in press coverage (open the PDF before quoting as fact) |
