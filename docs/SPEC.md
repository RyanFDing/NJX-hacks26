# GuardLine spec (decision record)

Status: version 1, written 2026-11-28. Inputs: `docs/AUDIT.md`, `docs/PSYCH-RESEARCH.md`, `docs/research/*.md`. Changes after the psychologist audit are marked (psych).

## Thesis

A family member can give an older parent a phone number that answers strangers for them, so scam calls stop reaching the parent while the doctor's office, the pharmacy and the grandchild still get through, and the family sees every call.

## Principles

1. **Fail open.** If GuardLine is down, slow, confused or unsure, the call rings through to the person. Blocking needs a confident, specific reason. Trusted and emergency numbers always pass. (Rule 9.)
2. **The person stays in charge.** GuardLine filters; it does not decide who the person may talk to. A blocked caller can always reach them by leaving a voicemail or calling the family; the family can always add a number with one tap. Nothing is hidden from the protected person if they ask.
3. **Be polite to the innocent caller.** A caller who is not a scammer should hear three short questions, at most one follow-up, and be put through in under a minute (under 40 seconds with no follow-up). No accusations spoken aloud.
4. **Say what happened, never more.** Every screen labels sample data as sample. No screen claims a call was screened, blocked or forwarded unless it was.
5. **Least data.** Alerts carry no names, numbers or transcript text. Transcripts expire. Delete means delete.
6. **No app to install for the protected person.** Nothing changes on their phone except, optionally, call forwarding. The family member needs a browser and, for alerts, the free ntfy app.
7. **Cheap, and honest about the cost.** It runs on the family's own Twilio and model accounts; we state the real per-call cost.

## The central contract

### Call record

Every call that reaches the server produces exactly one record:

| field | meaning |
|---|---|
| `id` | Twilio CallSid |
| `recipient_id` | which protected person (matched by the number that was dialled) |
| `caller_number` | as sent by Twilio, normalised to E.164 when possible |
| `caller_name`, `stated_relationship`, `stated_purpose` | what the caller said, best effort |
| `knew_recipient_name` | the fuzzy name check |
| `confidence_score` | the screener's trust score, 0 to 1, higher means more likely legitimate; null when no model ran |
| `risk_reasoning` | one or two sentences for the family, never spoken to the caller |
| `red_flags` | JSON list of short labels |
| `outcome` | `forwarded`, `held` (forwarded with a warning), `blocked`, `whitelisted`, `hung_up` (caller left before a decision) (psych) |
| `decision_source` | `trusted`, `emergency`, `screener`, `rules`, `timeout`, `error`, `max_rounds`, `callback`, `caller` |
| `voicemail_sid` | Twilio recording SID if a blocked caller left a message |
| `questions_asked` | number of receptionist questions after the greeting |
| `screening_ms` | time from stream start to decision |
| `transcript` | JSON list of `{role, text, timestamp}`; caller and receptionist turns only |
| `created_at` | ISO time |

### Screening decision

The model returns `{action, next_question?, confidence, reasoning, red_flags, verified_fact_matched}`. Code, not the model, turns that into an outcome (`src/core/decision.ts`, shared with the demo site):

1. Trusted or emergency number → `whitelisted`, no screening.
2. A verified personal fact matched and the model did not reject → approve.
3. `approve` with confidence < 0.65 → ask a follow-up instead.
4. `reject` with confidence > 0.15 → `held` (forward with warning). Blocking needs a near-certain score.
5. `reject` also needs at least one red flag from the model or the deterministic rules (`src/core/rules.ts`). Otherwise → `held`.
6. Follow-up rounds are capped at 3 questions after the greeting questions (was 5). At the cap → `held`.
7. Screener error, empty answer or timeout (8 s) → `held`, `decision_source: error|timeout`.
8. Whole-call deadline: 75 s after the stream starts with no decision → `held`, `decision_source: timeout`.
9. A number whose last call (within 24 h) ended in `hung_up` is put through with a warning instead of screened again (`decision_source: callback`) (psych).
10. The voice model failing or the WebSocket closing → Twilio runs the `<Dial>` that follows `<Connect>` in the TwiML, so the call rings through (`decision_source: error`).
11. Server unreachable or erroring on the first webhook → the Twilio number's fallback URL dials the person directly.

Deterministic rules only ever add red flags and raise the warning level. They never block on their own in the live product. (In the offline demo, where no model runs, the rules stand in for the model and are labelled as such.)

## First-run walkthroughs

### The demo visitor (phone, from a group chat link)

1. Opens `https://www.rding.dev/NJX-hacks26/`. Sees one sentence of what it is, a "Sample data" banner, and two buttons: "See a protected phone's calls" and "Be the caller".
2. "See calls": the real dashboard UI on 8 fictional calls, each badged "Sample". Tapping a call shows the transcript and why it was decided that way.
3. "Be the caller": picks a scenario (grandchild in jail, IRS, pharmacy, delivery driver, old friend on a new number, Medicare advisor). The receptionist's lines and the caller's lines play out as chat bubbles; the screener's decision appears with its reason. Labelled "Scripted sample run: caller lines and model answers are pre-written; the decision rules are the real ones."
4. "Type your own": the visitor types as the caller. Without a key, the offline rules judge (labelled). With their own OpenAI key pasted (kept in their browser's memory only, sent only to the model provider), the real screener prompt runs live.
5. Footer: what it costs to run for real, and "Protect someone" linking to the setup guide.

### The family member (laptop, 15 minutes)

(psych) Order matters: cost first, the conversation with the parent second, trusted contacts before the test call, and the test call proves the person's phone actually rang.

0. Before: has a Twilio account and an OpenAI key, and the server is deployed (README "Protect someone in 15 minutes", which links to the host's one-command deploy). These are the hard part and are written as numbered steps with screenshots-in-words.
1. Opens the dashboard URL, enters the admin password. Empty state says "No one protected yet. Add the person you want to protect." The first setup screen shows what it costs per month, with links to the pricing pages.
2. **Talk to them first.** Three sentences to say to the parent (from `docs/PSYCH-RESEARCH.md`), and the parent's choice of what the family sees: "only calls that were stopped or warned" (default) or "every screened call". Calls from trusted contacts are never transcribed either way. A tick box "We talked and they agreed" is recorded with the date; it is the family member's word, and the screen says so.
3. **Who are we protecting?** Their first name as callers would say it, and their real phone number.
4. **Their GuardLine number.** Paste the Twilio number. The server points that number at itself and sets the fallback (one click, uses the server's Twilio credentials), or shows the two URLs to paste in Twilio if that fails.
5. **How calls will reach GuardLine.** Choice A: give out the GuardLine number (simplest). Choice B: forward the person's own phone when they do not answer, with the dial code for their carrier and how to undo it.
6. **People who always get through.** Before the test call: the pharmacy, the doctor's office and the 3 closest people, taken from the parent's own contacts. Plain fields: name, number. (psych)
7. **Alerts.** Install ntfy, tap the link to subscribe to a long random topic generated for this person. "Send a test alert". By default pushes go out only for stopped calls, warned calls and callers who hung up; plain text with no name, number or reason. (psych)
8. **Test call.** "Call the GuardLine number from a phone that is not on the list." The page waits and shows the call when it lands, with what the caller heard, then asks "Did their phone ring?" Yes finishes setup; No shows the three most likely causes. Tell the parent before the test call so an unknown ring does not startle them. (psych)
9. Done screen: what will happen on the next scam call, and how to pause GuardLine (forward straight through).


## What the caller hears (psych)

All fixed lines are spoken by Twilio `<Say>` or injected verbatim; the voice model only asks the questions. The person's name is never said first.

| moment | line |
|---|---|
| open (Twilio `<Say>`) | "Hello. This is an automated assistant that answers calls for this number. It takes about a minute, and the call is transcribed to check it." |
| first question (model) | "Who are you calling for?" |
| name | "Thank you. And what is your name?" |
| reason | "What is it about, in a few words?" |
| waiting | "One moment, please." |
| forward | "Thank you. Putting you through now." |
| unsure | "Thank you. I'll put you through now." (the warning goes to the family, not the caller) |
| block | "I'm not able to put this call through. If you need to reach them, please leave a short message after the tone." |
| never said | "scam", "fraud", "suspicious", "flagged", "verify your identity", the model's reasoning |

## Slices

1. **Public demo** (G2): `site/` static build, shared `src/core/` compiled for the browser.
2. **Security** (G5): login, Twilio signature, stream token, rate limits, retention, delete-all, safe alerts, ntfy token.
3. **Several recipients** (G4): `recipients` table, matching by dialled number, migration from `.env`.
4. **Deployment and fail-open** (G3): Dockerfile, `fly.toml`, `<Dial>` after `<Connect>`, fallback TwiML, timeouts.
5. **Guided setup** (G6) and caller disclosure (G7).

## Not building now

A phone app, App Store work, payments, our own telephony, voice-clone detection, languages other than English, SMS screening, multiple admin accounts with roles, a hosted multi-tenant service run by us.

## Costs and the biggest risk

Per screened call about $0.03 when blocked and about $0.09 to $0.12 when forwarded for 3 minutes; about $19 a month for one person at 5 unknown calls a day, all forwarded, including the number and hosting. All unit prices are from search summaries of the providers' pricing pages because the pages could not be opened from this session; see `docs/COSTS.md`.

**Biggest risk:** a real, urgent call from an unknown number (a hospital, a grandchild on a borrowed phone) is delayed or blocked. Mitigations: fail open everywhere above, blocking only on a near-certain score with a named red flag, "held" instead of blocked when unsure, short question cap, a blocked caller is offered a short voice message that the family can play from the dashboard, callers who hang up on the assistant are listed at the top of the dashboard with one-tap "always let through", and the family sees every blocked call within seconds.

## Claims we may make

- "GuardLine answers calls from numbers that are not on your list and asks who is calling and why."
- "If GuardLine is unsure, the call rings through and you get a warning."
- "If the GuardLine server is down, calls ring straight through" (true once the fallback URL is set in step 3 of setup; the dashboard shows whether it is set).
- "Alerts do not contain names, numbers or what was said."
- "Transcripts are deleted after N days (you choose)."
- "Your data stays on your server and goes to the model provider for screening."

## Claims we may not make

- That it stops all scams, or any percentage, beyond what the red-team set measured (and then labelled as a scripted test).
- That calls are not recorded. (Audio is not stored, but it is transcribed and sent to a model provider.)
- That it is legal everywhere. See `docs/LEGAL-NOTES.md`.
- HIPAA, SOC 2 or any certification.

## Open questions

- Does Twilio continue to the `<Dial>` after `<Connect>` when our WebSocket closes? Twilio's docs say the next verb runs when the stream ends; this must be confirmed on a real call (Needs Ryan).
- The exact GA Realtime event names were read from search summaries, so the bridge accepts both the old and new names.
- Conditional forwarding conflicts with the person's own voicemail and with on-phone screening (Google advises against combining Call Screen with forwarding).
- Whether the protected person should get their own alert or daily summary (see `docs/next/`).

## Decision log

| date | decision | why |
|---|---|---|
| 2026-11-28 | Shared decision core in `src/core/`, compiled with `tsc` for the site | One source of truth for demo and server; no new dependency. |
| 2026-11-28 | Blocking requires reject, confidence ≤ 0.15 and a red flag | Rule 9: never block on uncertainty. |
| 2026-11-28 | Follow-up cap 3 (was 5); whole-call deadline 75 s | Innocent caller friction (G7). |
| 2026-11-28 | Disclosure spoken by Twilio `<Say>`, not the model | Must be said verbatim every time. |
| 2026-11-28 | Rejection line is generic, never reads model reasoning | No accusation; does not teach scammers. |
| 2026-11-28 | Caller who does not know the name is not hung up on | Delivery drivers, robocall reminders; the screener weighs it. |
| 2026-11-28 | One admin secret plus optional per-person family code | G5 v1; lets a friend group share one install without seeing each other's calls. |
| 2026-11-28 | Fly.io, one always-on machine with a volume | Cheapest researched host that does not sleep; see research. |
| 2026-11-28 | Pushes only for stopped, warned and hung-up calls by default; no personal details in push text | Alarm fatigue and guessable ntfy topics (psych finding 4, G5). |
| 2026-11-28 | Blocked callers can leave a 60 s voice message | A wrongly blocked real caller needs a way back (psych). |
| 2026-11-28 | Family visibility chosen by the parent: concerns only (default) or everything | Consent owned by the parent (psych finding 3). |
| 2026-11-28 | Stream token in `<Parameter>` checked on `start` | Twilio WebSocket signing is unverified; this works regardless. |
