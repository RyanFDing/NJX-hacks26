# GuardLine demo scripts

Every line below describes something the product does today. Everything shown on screen is the public demo (`https://www.rding.dev/NJX-hacks26/`) with fictional sample data, or the dashboard running on the seeded sample database (`npm run seed:demo`). Nothing here claims a real call was screened. If a real Twilio number is set up before the demo, the optional live-call beat in the stage script can replace the sample run; otherwise skip it.

## 90-second video

Record on a phone-sized browser (390 × 844). Read slowly.

| # | Spoken line | On screen |
|---|---|---|
| 1 | "This is my friend's mom. Fictional, but you know her. She answers every call, in case it's the pharmacy." | Demo home page. Banner: "Demo with sample data." |
| 2 | "So scammers reach her too. When a scam starts with a phone call, the median loss for people over sixty was three thousand dollars last year." | Deck slide 2, the $3,000 card with its FTC source line. |
| 3 | "GuardLine answers calls from numbers she hasn't saved. Here's the grandson-in-jail scam." | Tap "Hear a scam call get stopped." |
| 4 | "It says it's an automated assistant, and asks three questions: who are you calling for, your name, what's it about." | The bubbles appear: disclosure, the three questions, the caller's answers. |
| 5 | "He asks for bail money and says don't tell Mom. A model reads that, but code decides: stopping a call needs a near-certain score and a named reason." | "Behind the scenes" note, then the red "Stopped" result with its warning signs. |
| 6 | "Her phone never rang. He's asked to leave a message, which goes to her family." | Result card: "The caller was asked to leave a message, which goes to her family." |
| 7 | "Now the pharmacy. Three questions, about forty seconds, put through. The caller never hears the word scam." | Back, tap "The pharmacy". Green "Put through". |
| 8 | "When GuardLine isn't sure, it still rings her, but she hears a caution first, only she hears it." | Tap "The Medicare benefits call". Amber result with the "Careful. GuardLine is not sure about this caller…" line. |
| 9 | "And a caller who mentions a hospital is never stopped." | Tap "The hospital". Amber "Put through with a caution". |
| 10 | "If GuardLine breaks, the call rings through. It never blocks on a guess." | "How it works" page, "What happens when something breaks". |
| 11 | "Open source, runs on your own accounts, about twenty dollars a month at today's list prices. Try being the caller yourself." | "Be the caller" page, then the URL on screen. |

## 3-minute stage demo

Two screens: the presenter's phone mirrored (demo site), and a laptop with the dashboard on the seeded sample database (`DB_PATH=demo.db npm run seed:demo`, then run the server with that `DB_PATH`). Say "sample" every time sample data is on screen.

| Time | Spoken line | On screen |
|---|---|---|
| 0:00 | "Hands up if a parent of yours has had a call from 'Medicare' this year." | Deck slide 1. |
| 0:10 | "My friend's mom answers every call in case it's the pharmacy. Telling her 'don't pick up' means she misses the doctor. Her phone's built-in screening doesn't tell her daughter anything." | Deck slide 2. |
| 0:30 | "GuardLine is a receptionist in front of her phone. Her saved contacts ring straight through. Everyone else hears an automated assistant ask three questions." | Deck slide 3. |
| 0:45 | "Let me be the scammer." | Phone: demo, "Be the caller", "Type your own". |
| 0:50 | (Type, as the caller:) "Margaret." / "It's your grandson." / "I'm in jail, I need bail money, don't tell Mom." | The chat fills in. Offline mode: "No model: keyword rules only, so the worst outcome is a caution." |
| 1:10 | "With no model, GuardLine's rules can only add a caution: they never stop a call on keywords alone. With a model, here's the same call." | Tap "Hear a scam call get stopped" (scripted sample run). Red "Stopped". |
| 1:30 | "If it isn't sure, it doesn't block. Your mom hears, before the call connects: 'Careful. GuardLine is not sure about this caller. If they ask for money, gift cards or bank details, hang up and call Dana.'" | Medicare sample: amber result with the whisper line. |
| 1:50 | "And anyone who mentions an accident or a hospital always gets through. A real nurse and a scammer sound the same, so we choose the nurse." | Hospital sample: amber, "caller mentioned an emergency". |
| 2:05 | "Her daughter sees this." | Laptop: dashboard on sample data. Weekly line, the stopped calls, a call's transcript and "Always let this number through". |
| 2:25 | "If the server dies mid-call, Twilio rings her anyway. If the model is slow, it rings her with a caution. We test every one of those paths." | Deck slide 7, the fail-open table. |
| 2:40 | "It costs cents a call, about twenty dollars a month for five unknown calls a day, at list prices. It's open source; a family sets it up in about an hour, with Mom beside them, and she confirms it herself by pressing 1." | Deck slide 10. |
| 2:55 | "Try it now: rding.dev slash NJX-hacks26." | Deck slide 8. |

### Optional live-call beat (only with a real, tested Twilio setup)

Replace 0:45 to 1:30 with a call from a volunteer's phone to the GuardLine number on speaker. Rehearse it twice first. If anything fails on stage, say "and when it fails, it rings her anyway" and show the dashboard entry, which will say "put through with a caution".

## Claims checklist

| Claim in the scripts | Where it is true |
|---|---|
| Says it is an automated assistant first | `src/core/lines.ts` `LINES.disclosure`, spoken by Twilio `<Say>` (`src/twiml.ts` `startScreening`) |
| Three questions | `src/realtime.ts` `receptionistInstructions` |
| Stopping needs a near-certain score and a named reason | `src/core/decision.ts` gates 3-4, tests in `tests/core.test.ts` |
| Rules alone never stop a call | `offlineJudge` in `src/core/simulate.ts`; `tests/core.test.ts` |
| She hears a caution when unsure | `WHISPER.held` via `<Number url>` (`src/call-flow.ts`, `src/twilio.ts` `/whisper`) |
| Emergency mentions are never stopped | `detectEmergencyClaim` + gate in `applyGates`; `tests/call-flow.test.ts` |
| Fails open | `tests/call-flow.test.ts` "CallFlow fails open", `tests/bridge.test.ts` |
| Message for the family | `blockWithVoicemail`, `/voice/recording`, dashboard voice messages |
| She confirms by pressing 1 | `/voice/whisper` + `/voice/consent` |
| About $20 a month | `docs/COSTS.md` (estimate, list prices unverified) |
| Median loss $3,000 for phone-initiated scams, 60+ | FTC Dec 2025 report via press coverage (search summary; open the PDF before quoting) |
