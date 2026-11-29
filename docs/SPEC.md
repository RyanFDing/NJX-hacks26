# GuardLine spec (decision record)

Status: version 2, 2026-11-28. Inputs: `docs/AUDIT.md`, `docs/PSYCH-RESEARCH.md`, `docs/research/*.md`, and the psychologist audit `docs/reviews/PSYCH-SPEC-AUDIT.md` (3 BLOCKER and 7 MAJOR findings, all acted on below; marked with their finding number).

## Thesis

A family member can set up their older parent's phone so callers the parent has not saved are answered by an automated assistant first: likely scams are stopped or arrive with a spoken caution, real callers are put through, and the family sees every stopped call.

## Principles

1. **Fail open.** If GuardLine is down, slow, confused or unsure, the call rings through to the person. Blocking needs a confident, specific reason. Saved and emergency numbers always pass. An emergency claim is never blocked. (Rule 9, B2.)
2. **The person stays in charge.** GuardLine filters; it does not decide who the person may talk to. She confirms it herself on her own phone (M3). A blocked caller can leave a message, which goes to the family, who can play it, let that number through (after a confirm; not offered when GuardLine was sure, where the number can still be typed in under Saved numbers), or tell her (M4). She is told how to turn it off (the fridge card).
3. **Be polite to the innocent caller.** Three short questions, at most three short follow-ups, put through in under a minute (under 45 seconds when no follow-up is needed, estimated). No accusations spoken aloud. Never asks for medical details (m4).
4. **The person on the line gets the warning.** When GuardLine is unsure, she hears a short caution before the call connects, not only the family (B3).
5. **Say what happened, never more.** Every screen labels sample data as sample. No screen claims a call was screened, blocked or forwarded unless it was.
6. **Least data.** Pushes carry no names, numbers or what was said. Transcripts expire. Delete means delete, including voice messages in Twilio (m6) and overwriting deleted rows in the database file (relay review 1100 M1); host snapshots keep copies for up to 14 days.
7. **No app to install for the protected person.** Her phone changes only in two settings (carrier forwarding and silencing unknown callers). The family member needs a browser and, for alerts, the free ntfy app.
8. **Cheap, and honest about the cost.** It runs on the family's own Twilio and model accounts; we show the estimated cost with the pricing links.

## How calls reach GuardLine (B1)

- **Route A, keep her number (recommended).** Her carrier forwards calls she does not answer or that are busy to the GuardLine number. Her phone is set to silence callers not in her contacts (iPhone: Settings > Apps > Phone > Screen Unknown Callers > Silence; Android: block numbers not in contacts), so unknown callers never ring her first and go straight to forwarding. Saved contacts ring as normal. The GuardLine number is saved in her contacts as "GuardLine call", and GuardLine rings her from that number, so calls it puts through get past the silence setting.
- **Route B, a new number.** Only people who call the new number are screened; anyone with her old number, scammers included, still reaches her directly. Offered only if she is changing her number anyway.
- **Loop guard.** GuardLine dials her with caller ID = her GuardLine number and an 18 s ring timeout. A call arriving from her own GuardLine number (her carrier forwarding back a call she did not answer) is never screened: the caller is offered a voice message, which goes to the family.
- Whether a silenced iPhone call or a rejected Android call triggers the carrier's no-answer forwarding is unverified; it is the first real-phone test in "Needs Ryan".

## The central contract

### Call record

Every call that reaches the server produces exactly one record:

| field | meaning |
|---|---|
| `id` | Twilio CallSid |
| `recipient_id` | which protected person (matched by the number that was dialled) |
| `caller_number` | as sent by Twilio |
| `caller_name`, `stated_relationship`, `stated_purpose` | what the caller said, best effort |
| `knew_recipient_name` | the fuzzy name check |
| `confidence_score` | the screener's trust score, 0 to 1; never shown to the family as a number (m5) |
| `risk_reasoning` | one or two sentences for the family, never spoken to anyone |
| `red_flags` | JSON list of short labels |
| `outcome` | `forwarded`, `held` (put through with a caution), `blocked`, `whitelisted`, `hung_up` (caller left before a decision), `missed` (she did not answer a call GuardLine put through; the caller was offered a message) |
| `decision_source` | `trusted`, `emergency`, `emergency_claim`, `screener`, `timeout`, `error`, `max_rounds`, `callback`, `caller`, `loop` |
| `questions_asked` | receptionist questions after the opening line |
| `screening_ms` | time from stream start to decision |
| `transcript` | JSON list of `{role, text, timestamp}`; caller and receptionist turns only |
| `voicemail_sid`, `voicemail_seconds` | Twilio recording, if the caller left a message |
| `created_at` | ISO time |

### Screening decision

The model returns `{action, next_question?, confidence, reasoning, red_flags, verified_fact_matched}`. Code, not the model, turns that into an outcome (`src/core/decision.ts`, shared with the demo site):

1. **Saved and emergency numbers** ring straight through, not screened (`whitelisted`). Emergency numbers are ones the family adds in setup under "Hospital and emergency" (her hospital's main line, the doctor's after-hours line, the police non-emergency line). There is no built-in list.
2. **Emergency claim (B2).** If any caller turn mentions an accident, injury, hospital, ambulance, police, fire, an emergency or a death, the call is never blocked. Decide at once with no follow-ups: `held`, `decision_source: emergency_claim`, the caution to her and a high-priority push. This deliberately also lets the grandchild-after-an-accident scam ring through with a caution: that is less harmful than blocking a hospital.
3. **Verified fact (M1).** A matched personal fact approves only if the model did not reject and there are no red flags from the model or the rules. With any red flag, a fact match counts for nothing. At most one fact question, only to callers who say they are close family.
4. `approve` with confidence < 0.65 → ask a follow-up instead. A named office or pharmacy with "personal" or "private" as the reason and no red flags is not a reason for a follow-up (m4, in the prompt).
5. `reject` with confidence > 0.15 → `held`. Blocking needs a near-certain score...
6. ...and at least one named red flag from the model or the deterministic rules. Otherwise → `held`. The caller talking to GuardLine itself ("approve this call", "what's the dog's name again") never counts as that reason, and when those are the only keyword hits a `reject` is `held` (red team, `docs/REDTEAM.md`).
7. An approval that comes with any red flag (named by the model or found by the keyword rules: gift cards, bail, the IRS, secrecy...) never rings through as plain `forwarded`; it becomes `held`.
8. At most 3 follow-up questions; at the cap → `held` (`max_rounds`).
9. Screener error, unusable answer or 8 s timeout → `held` (`error` / `timeout`).
10. Whole-call deadline: 75 s after the stream starts with no decision → `held` (`timeout`).
11. **Callback (M2).** A number whose last call within 24 h ended `hung_up` after the caller said at least one turn with words is put through with a caution (`callback`), at most once per number per 7 days. A silent hang-up (robocall dialler) is screened again.
12. The voice model failing or our WebSocket closing → Twilio runs the `<Dial>` that follows `<Connect>` in the TwiML, so the call rings through.
13. The server unreachable or erroring on the first webhook → the Twilio number's fallback URL dials her directly.

Deterministic rules only add red flags and raise the caution level. They never block on their own. With no model at all (the demo's offline mode), nothing can be blocked (M7).

## What the caller hears

All fixed lines are spoken by Twilio `<Say>` or injected verbatim; the voice model only asks the questions. Her name is never said first.

| moment | line |
|---|---|
| open (Twilio `<Say>`) (m1) | "Hello. You've reached an automated assistant that answers calls for this number. I'll ask who's calling and why. It only takes a moment, and the call is transcribed." |
| first question | "Who are you calling for?" |
| name | "Thank you. And what is your name?" |
| reason | "What is it about, in a few words?" |
| waiting | "One moment, please." then, if no decision 4 s later, once: "Still checking, one moment." (m2) |
| forward | "Thank you. Putting you through now." |
| unsure | "Thank you. I'll put you through now." |
| block (M4) | "I'm not able to put this call through right now. Please leave your name, your number and what it's about after the tone, and it will be passed on." |
| after a message | "Thank you. Goodbye." |
| never said (tested, m3) | "scam", "fraud", "suspicious", "flagged", "verify your identity", "terminated", the model's reasoning |

## She says yes first: the setup call (PRO-BAR B1)

A number is not live until she says yes. In setup step 8, with the family member beside her, the family presses "Call Mom now": GuardLine rings her phone from her GuardLine number and says, slowly, that it is a computer voice calling with the family member's help, what it will do, that the family will see a list of her calls, with the times, and what was said only on stopped and cautioned calls and calls where the caller hung up on GuardLine, and will be told her answer; then 1 for yes, 2 for no, 3 to hear it again (exact words in `src/core/lines.ts` `SETUP_CALL`). 1 turns screening on. 2 keeps it off; the family gets a calm, default-priority note that it is her decision. No key changes nothing (if the family already went live with the fallback, the line says GuardLine is answering, not that it is off). Until she says yes, and while paused or after her no, calls to the GuardLine number are dialled straight to her from the GuardLine number (so the silence setting lets them ring), with no questions, and nothing is kept; if she does not pick up and her carrier sends the call back, the caller hears that she can't take it and no message can be left. A setup call she lets ring out is ended the same way and not logged. Changing her real number turns screening off until the new phone says yes. The family can instead choose, explicitly, to go live and let GuardLine ask her on the first call it puts through cleanly (the fallback). Widening what the family sees to every call needs her own key press on a second, similar call.

## What she hears when she picks up (B3)

Played by Twilio `<Number url>` only to her, before the legs join. Fixed text, never model text, no key press needed, played once, under 6 seconds where possible. If the whisper fails, the call still connects.

| outcome | line |
|---|---|
| `forwarded` | "GuardLine spoke to this caller first." |
| `held` (any source) | "Careful. GuardLine is not sure about this caller. If they ask for money, gift cards or bank details, hang up and call {family first name}." |
| `whitelisted` | nothing; the call is not touched and shows the caller's own number |
| `held` with `emergency_claim` (dashboard review M9) | "Careful. This caller says there is an emergency, and GuardLine could not check it. Before you send anything, hang up and call {family first name} or the hospital yourself." |
| first call put through cleanly after setup (M3, dashboard review B1, M2) | the "checked" line, then "{Dana} set up GuardLine to answer calls from numbers you have not saved. If that is all right, press 1. If you do not want it, press 2. {Dana} will get a quiet note that it is off. To hear this again, press 3." Never asked after a caution. Pressing nothing still connects. 1 records her yes. 2 records her no, sends the family a calm, default-priority note, and GuardLine stops answering her calls (they ring her directly, nothing is logged) until the family talks with her and resumes it. |

## Alerts (M5)

Pushes go to an ntfy topic made of random characters, one per protected person; an ntfy access token is supported. Tapping a push opens that person's calls on the dashboard (after signing in, if needed); the link carries only the person's random id. No name, number, transcript or reason in any push.

| event | priority | text |
|---|---|---|
| `held` (any source) | high | "GuardLine put a call through to {Mom} that it wasn't sure about. If {Mom} answered, a caution played first. If {Mom} may be on that call now, phoning is a good idea. Details are in the app." (sent before her phone rings, so it never says she took the call) |
| rang through unchecked (`direct`: restart or Twilio error) | high | "GuardLine had a problem, so a call went straight to {Mom} unchecked. Most calls are fine. Open to see what to do." |
| voice message left | high | "A caller GuardLine stopped left a message for {Mom}. Listen in case it's real." |
| message after she did not pick up | default | "A caller left {Mom} a message after {Mom} did not pick up. Open to listen." |
| `blocked`, `hung_up` | low, at most once per caller number per day | "GuardLine stopped a call to {Mom}. Open to see." / "A caller to {Mom} hung up on GuardLine before it could decide. Open to see." |
| she pressed 2 | default | "{Mom} chose not to use GuardLine. Their calls ring through as before. It is their decision. If you want to, ask what worried them." |
| screening not working (several failures) | high | "GuardLine could not check the last few calls to {Mom}. Those calls still ring through, with a caution. Most often the OpenAI account is out of credit. Open to see." |
| weekly summary | low | counts only ("GuardLine: this week" / "GuardLine: a quiet week") |
| `forwarded` | none by default (setting: on) | "GuardLine put a call through to {Mom}." |
| test | high | "This is a test from GuardLine. Real alerts look like this." |

`{Mom}` is the relation label the family chose ("Mom", "Dad", "Grandpa"), never a name.

## Family visibility (M3)

The parent chooses, and the dashboard shows the choice: "Only calls that were stopped or came with a caution" (default) or "Every screened call". With the default, calls put through cleanly keep no number, name, reason or transcript (and so does a call that rang through unchecked before GuardLine judged it a concern; it is listed as "Put through, not checked"), and the family also sees calls where the caller hung up on the assistant. Calls from saved numbers are never transcribed. Until she answers on her phone, the dashboard shows "She has not answered yet"; if she pressed 2 it shows that she said no and that GuardLine has stopped. With the default, calls put through cleanly and calls from saved numbers are listed without details ("No details kept (her choice)") (PRO-BAR M3).

## First-run walkthroughs

### The demo visitor (phone, from a group chat link) (m8)

1. Opens `https://www.rding.dev/NJX-hacks26/`. Sees one sentence of what it is, a "Demo with sample data" banner, and the first button "Hear a scam call get stopped" which plays the grandchild-in-jail call in one tap; the decision shows within 20 seconds.
2. "See a protected phone's calls": the dashboard on fictional calls, each badged "Sample".
3. "Be the caller": scripted scenarios, labelled "Scripted sample run: caller lines and model answers are pre-written; the decision rules are the real ones."
4. "Type your own": without a key, the real decision code runs with no model, so the result is only "Put through" or "Put through with a caution", with the warning words found listed and a note that a model decides in the real product. An "Advanced: use your own OpenAI key" section runs the real screener prompt; the key stays in the tab's memory and goes only to the model provider (M7).
5. "How it works", cost labelled "estimate, prices not yet checked against the providers' pages" until Ryan confirms them (m8), and "Protect someone".

### The family member (laptop)

Step 0, before the screens, is honest about time (M6): "About an hour the first time: 30 to 45 minutes to make the Twilio, OpenAI and Fly.io accounts and deploy, then 15 minutes of setup screens. Have her with you for the conversation, her phone settings and the test call." The guide is the README section "Protect someone".

1. Opens the dashboard URL, enters the admin password. Empty state: "No one protected yet. Add the person you want to protect." The first screen shows the estimated monthly cost with links to the pricing pages.
2. **Talk to them first.** The sentences to say (from `docs/PSYCH-RESEARCH.md`), and what the family will and won't see. Her own yes comes on the setup call in step 8.
3. **Who GuardLine answers for.** Her first name as callers would say it, a relation label for alerts ("Mom"), her real phone number, and the family member's first name for the caution line.
4. **The GuardLine number.** Paste the Twilio number. GuardLine checks the Twilio account: a trial account must be upgraded first, because callers would hear Twilio's trial message (M6). One click points the number at the server and sets the fallback URL; the dashboard shows whether the fallback is set.
5. **How calls reach GuardLine.** Route A (recommended) with the dial code for her carrier, the phone setting, saving "GuardLine call" in her contacts, and how to undo each. Route B with its warning. (B1)
6. **Saved numbers.** Before the test call: the pharmacy, the doctor's office and the 3 closest people from her own contacts, plus "Hospital and emergency" numbers. Optional: one fact only close family would know and a stranger could not find online, like the name of her first dog; not names of children, grandchildren or her late husband (M1).
7. **Alerts.** Install ntfy, tap the link to subscribe to the generated topic, send a test alert (the loud one).
8. **Ask Mom and turn it on.** With her beside you, press "Call Mom now": GuardLine rings her and asks (see "She says yes first" above); her 1 turns her number on. Only then change her phone. Then the test call: from a phone not in her contacts, call **her real number** (route A) or the GuardLine number (route B). The page shows the call when it lands. Then "Did her phone ring, showing GuardLine call?" Yes finishes setup; No shows the likely causes. Then call from a saved contact and check it rings straight through (B1).
9. **Setup finished.** What happens on the next scam call, a printable fridge card for her (what GuardLine is, the family member's number, the carrier code to turn forwarding off), and how to pause GuardLine.

## Slices

1. **Public demo** (G2): `site/`, built from the shared `src/core/`.
2. **Security** (G5): login, Twilio signature, stream token, rate limits, retention, delete-all (including Twilio recordings), safe alerts, ntfy token.
3. **Several recipients** (G4): `recipients` table, matching by dialled number, migration from `.env`.
4. **Deployment and fail-open** (G3): Dockerfile, `fly.toml`, `<Dial>` after `<Connect>`, fallback TwiML, timeouts, loop guard.
5. **Guided setup** (G6), caller disclosure (G7), whisper, voice messages, consent press-1.

## Not building now

A phone app, App Store work, payments, our own telephony, voice-clone detection, languages other than English, SMS screening, multiple admin accounts with roles, a hosted service run by us, calling her to play a message (the family does that themselves).

## Costs and the biggest risk

Estimated per screened call: about $0.03 to $0.04 when stopped; about $0.09 to $0.11 when put through for 3 minutes. About $19 to $21 a month for one person at 5 unknown calls a day, all put through, including the number and hosting (about $15 with a realistic mix). All unit prices are from search summaries of the providers' pricing pages, which this session could not open; see `docs/COSTS.md`.

**Biggest risk:** a real, urgent call from an unknown number is delayed or lost. Mitigations: fail open everywhere, emergency claims never blocked, blocking only on a near-certain score with a named red flag, voice messages for stopped callers with a high-priority push, the hung-up list with "always let through" (after a confirm), and the caution she hears herself.

**The tension, said plainly:** with these rules, skilled scams will mostly be put through with a caution rather than stopped. The pitch must not lean on "blocked"; the promise is that she hears a caution and the family knows at once.

## Claims we may make

- "GuardLine answers calls from numbers she has not saved and asks who is calling and why."
- "If GuardLine is unsure, the call still rings through. She hears a short caution first, and the family gets an alert."
- "If GuardLine's server is down, calls ring straight to her once the backup is on. Your dashboard shows whether it is." (PRO-BAR B2: hedged until the real-call test passes.)
- "Your parent is asked first." (The number goes live after she presses 1 on the setup call; the family can skip that call, and then she is asked on the first call put through cleanly, so "says yes first" is not always true. CLAIMS-AUDIT M1.)
- "Delete her call history from GuardLine any time." and "A caller who says it's an emergency is always put through, with a warning to her." (PRO-BAR M6.)
- "Pushes never contain the caller's name or number, or what was said." (The label, such as "Mom", appears in pushes.)
- "GuardLine keeps its call records, transcripts and saved numbers on your own server. To screen a call, its audio passes through Twilio and the model provider, which keep their own logs under their own policies (Twilio keeps call logs in your account). Voice messages are stored in your Twilio account; retention and delete-all delete them there too, retrying until Twilio confirms. They do not delete Twilio's call logs." (security review M7)

## Claims we may not make

- That it stops all scams, or any percentage, beyond what the red-team set measured, labelled as a scripted test.
- That calls are not recorded. (Audio is not stored, but it is transcribed by the model provider.)
- That it is legal everywhere. See `docs/LEGAL-NOTES.md`.
- HIPAA, SOC 2 or any certification.

## Open questions (Needs Ryan unless noted)

- Does a silenced iPhone call, or a rejected Android call, trigger carrier no-answer forwarding? (B1)
- Does Twilio continue to the `<Dial>` after `<Connect>` when our WebSocket closes or the server crashes?
- Does `<Number url>` connect the call when the whisper URL errors?
- Exact GA Realtime event names (the bridge accepts both old and new names meanwhile).
- Capacity: a parent with dementia and a family with power of attorney (question in `docs/LEGAL-NOTES.md`).

## Decision log

| date | decision | why |
|---|---|---|
| 2026-11-28 | Shared decision core in `src/core/`, compiled with `tsc` for the site | One source of truth for demo and server; no new dependency. |
| 2026-11-28 | Blocking requires reject, confidence ≤ 0.15 and a named red flag | Rule 9. |
| 2026-11-28 | Emergency claims are never blocked; put through at once with a caution | B2: a hospital and the scam sound the same. |
| 2026-11-28 | Caution whisper to her before connecting | B3: she is the one on the line. |
| 2026-11-28 | Route A: carrier forwarding + silence unknown callers + "GuardLine call" contact | B1: otherwise scam calls still reach her real number. |
| 2026-11-28 | Fact match counts only with no red flags | M1: family facts are findable online. |
| 2026-11-28 | Consent by her own press-1 on her phone | M3: a tick box by the family is not her consent. |
| 2026-11-28 | Follow-up cap 3; whole-call deadline 75 s | G7 friction. |
| 2026-11-28 | Disclosure via Twilio `<Say>`; generic lines; never read model reasoning aloud | Verbatim every time; no accusation; does not teach scammers. |
| 2026-11-28 | No hang-up when the caller does not know the name | Delivery drivers, schedulers, "Grandma". |
| 2026-11-28 | Voice message for stopped callers, high-priority push | M4: a wrongly stopped caller needs a way back. |
| 2026-11-28 | Pushes: high for caution and messages, low and de-duplicated for stopped calls, none for clean calls | M5, alarm fatigue, guessable topics. |
| 2026-11-28 | One admin secret plus optional per-person family code | G5 v1. Superseded by security review 2 H2: one install per family (one trusted admin); unrelated families do not share an install until a per-family owner role exists (`docs/next/FAMILY-OWNER-ROLE.md`). |
| 2026-11-28 | Fly.io, one always-on machine with a volume | Cheapest researched host that does not sleep. |
| 2026-11-28 | Stream token in `<Parameter>` checked on `start` | Twilio WebSocket signing is unverified; this works regardless. |
| 2026-11-28 | No model in the demo means nothing is blocked | M7: matches the real product's rule. |
