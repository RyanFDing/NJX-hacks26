Claims audit: 27 findings (2 blocker, 12 major, 13 minor)

Audited 2026-11-28 on branch `finish` (HEAD b1c4a50), against HANDOFF rule 8 and PRO-BAR Part 1. Evidence came from the code, `npx vitest run` (16 files, 215 tests, all pass), `npx tsx scripts/redteam-report.ts` (its output matches the `docs/REDTEAM.md` table exactly) and the docs. No provider pages were opened.

Severity: **blocker** = an untrue claim that a judge or user would act on. **major** = untrue, overclaimed or unmarked in a way that breaks rule 8 or PRO-BAR. **minor** = stale, imprecise or inconsistent.

## Checked and true (no finding)

- 3 opening questions (`LINES.askWho/askName/askReason`, `src/realtime.ts:124-127`); 8 s screener timeout and 75 s deadline (`src/core/decision.ts:13-15`, tests `call-flow.test.ts:151,161`); 4 s "Still checking" (`call-flow.ts:38`).
- A voice session that never starts fails open after 5 s (`ws-handler.ts:30,132`; `bridge.test.ts:101`). A deploy fails live calls open (`index.ts:146-158`; `call-flow.test.ts:228`). The fallback rings from the GuardLine number (`twilio.test.ts:132`; `twilio.ts:55-63`).
- Clean calls under the default keep no number (`call-flow.ts:251-256`, `api.ts:48-60`).
- Red-team numbers: 60 invented calls, 37/40, 0 of 20 real callers stopped, 0 of 60 offline blocks, median 3 questions and about 40 s (estimate) (`docs/REDTEAM.md`, regenerated).
- Counts: "12 slides" (12 `<section class="slide">`), "15 hardest" (15 in `launch/QA.md`), "15 questions for a lawyer" (`docs/LEGAL-NOTES.md` 1-15), "9 steps" (`public/app.js:1032`), retention default 30 days (`db.ts:36`).
- Every fail-open path in README:26 and deck slide 8 has an automated test (`call-flow.test.ts:142-196`, `bridge.test.ts:89-121`, `twiml.test.ts:8`, `twilio.test.ts:81,132`).
- No price on the landing view. No emergency word list in the site's prose. No "Built by [team]" placeholder anywhere. The site, README, QA, VERDICT and DEMO cost figures carry the "estimate / not yet checked" marking (exceptions are listed below). The FTC $3,000 figure, competitor prices and the 11 to 12 states match `docs/research/MARKET-CARRIERS-LEGAL.md` and are labelled as press or search summaries.

## Blockers

### B1. "If GuardLine is down … her phone still rings" / "if anything breaks, her phone still rings"
- `README.md:3`: "If GuardLine is down, slow or unsure, her phone still rings."
- `launch/DEMO.md:20` (video row 10): "It's built so that if anything breaks, the call rings through."
- `launch/DEMO.md:37` (stage 2:20): "If anything breaks, the server, the model, the phone line, her phone still rings. Each of those paths has an automated test; real-phone tests are next."
- `launch/deck/index.html:76` (slide 1): "…and made every failure ring her phone."
- `launch/deck/index.html:187` (slide 8 title): "If anything breaks, her phone still rings"

**What is true:** PRO-BAR B2 forbids this wording until the server-down path has passed a real-call test. It has not: `docs/DECISIONS.md:43,47` lists it under Needs Ryan. A down server rings her only once the Twilio backup is set, and the backup is optional (`public/app.js:1166-1170`). When the Twilio balance runs out, calls "may not reach her at all" (`site/index.html:283`), and no failure of "the phone line" (Twilio) rings her.

**Replace:**
- README:3: "If GuardLine is slow or unsure, her phone still rings. If GuardLine's server is down, calls ring straight to her once the backup is on. Your dashboard shows whether it is."
- DEMO:20: spoken "It's built so that if the screening fails, the call rings through. If the server is down, calls ring straight to her once the backup is on." The on-screen column stays the same.
- DEMO:37: "If the model fails or our server crashes mid-call, her phone still rings, and each of those paths has an automated test. If the server is down, calls ring straight to her once the backup is on. None of this has been tried on a real phone line yet; that is next."
- Deck:76: "…closed its open dashboard and forgeable webhooks, and made screening failures ring her phone."
- Deck:187: "When screening fails, her phone still rings"

### B2. "Until she does, nothing is screened"
- `launch/VERDICT.md:68`: "Before her number goes live, GuardLine calls her and she presses 1 (or 2 to keep it off). Until she does, nothing is screened."

**What is true:** `POST /go-live` with `without_consent: true` turns screening on before she has said yes (`src/api.ts:451-458`). The dashboard offers this as "I can't call Mom now. Turn it on and ask on the first call" (`public/app.js:1360-1366`). Screening then runs on `live_at` alone (`src/twilio.ts:60`). She is asked only on the first call that is put through cleanly (`twilio.ts:166`), so calls before that one are screened without her yes. Test: `tests/api.test.ts:274`.

**Replace:** "Before her number goes live, GuardLine calls her and she presses 1 (or 2 to keep it off). The family can skip that call and turn it on anyway; GuardLine then asks her on the first call it puts through cleanly, so calls before that are screened without her yes. The default family view hides calls that went through cleanly. None of the competitors were found to do this."

## Major

### M1. "She says yes first" stated with no mention of the skip
- `site/index.html:97`: "During setup, GuardLine calls her once with you beside her. She presses 1 to turn it on, or 2 to say no."
- `site/index.html:114` headline: "Your parent says yes first." (the hedge is only in the small line under it)
- `README.md:25`: "Before her number goes live, GuardLine calls her … she presses 1 to turn it on or 2 to keep it off."
- `launch/deck/index.html:111`: "She says yes first. Before her number goes live, GuardLine calls her…"
- `launch/deck/index.html:124`: "She confirms it herself … Yes, presses 1"
- `launch/DEMO.md:31` (0:30): "And she decides: she presses 1 to keep it, 2 to turn it off."
- `launch/DEMO.md:52` (claims checklist row)

**What is true:** see B2. PRO-BAR B1 says a promise line must be true as worded. With the "turn it on and ask on the first call" route it is not.

**Replace:**
- site:114: "**Your parent is asked first.** GuardLine calls her during setup, with you beside her, and her number goes live after she presses 1. If you turn it on without that call, it asks her on the first call it puts through."
- site:97: "During setup, GuardLine calls her once with you beside her. She presses 1 to turn it on, or 2 to say no. (You can skip this; then it asks her on the first call it puts through.)"
- README:25, first sentence: "Before her number goes live, GuardLine calls her (with you beside her) and asks; she presses 1 to turn it on or 2 to keep it off. If you skip that call, GuardLine asks her on the first call it puts through."
- Deck:111: "**She is asked first.** During setup GuardLine calls her, with her daughter beside her: 1 turns it on, 2 keeps it off. (If the family skips that call, it asks on the first call it puts through.)"
- Deck:124, last cell: "Yes, presses 1 (setup call, or her first put-through call)"
- DEMO:31: "…And she's asked: on a setup call she presses 1 to turn it on, 2 to keep it off."
- DEMO:52, first column: "She is asked first: GuardLine calls her before the number goes live (1 on, 2 off); the family can skip it, and then she is asked on the first clean call"

### M2. The dashboard says the backup covers every failure, without the B2 hedge
- `public/app.js:1164`: "The safety line is set. If GuardLine ever stops working, calls ring straight through to {L}."
- `public/app.js:1156`: "This one-time step makes calls ring straight through to {L} if GuardLine ever stops working."
- `public/app.js:1166` button: "Make sure calls reach {L} if GuardLine stops working"
- `public/app.js:407`: "Not finished: if GuardLine stops working, calls will not reach {L}"

**What is true:** the backup is a Twilio fallback URL or Studio flow, and it covers only a server that is down or returns an error. Its definition was written from memory (`docs/DECISIONS.md:13`) and has never fired on a real account (`DECISIONS.md:47`). Mid-call failures are covered by `<Dial>` after `<Connect>`, not by the backup. A family member who reads "If GuardLine ever stops working, calls ring straight through" stops worrying about something that has not been proven.

**Replace:**
- 1164: "The backup is on. If GuardLine's server is down, calls ring straight to {L}. This has not yet been tested on a live phone line."
- 1156: "This one-time step turns on the backup: if GuardLine's server is down, calls ring straight to {L}."
- 1166: "Turn on the backup for when GuardLine's server is down"
- 407: "Not finished: if GuardLine's server is down, calls will not reach {L}"

### M3. "The hackathon version did" take a real phone call
- `README.md:88`: "The finished product has not yet taken a real phone call; the hackathon version did."

**What is true:** `docs/DECISIONS.md:48` lists as unknown "whether the April build took a real call on stage (the deck no longer claims it)", and `launch/VERDICT.md:7` says that demo "ran on seeded fake calls".

**Replace:** "The finished product has not yet taken a real phone call."

### M4. Follow-up count and time to connect
- `README.md:21`: "At most one or two follow-ups. A real caller is put through in under a minute."

**What is true:** the code allows up to 3 follow-ups (`MAX_FOLLOWUPS = 3`, `src/core/decision.ts:12`), and the demo itself says "at most 6" (`site/app.js:295`). Time to connect has never been measured on a real call (`launch/QA.md:27`). The only figure is the scripted estimate: median about 40 s, slowest legitimate call about 51 s (`docs/REDTEAM.md:26`), from the timing model in `src/core/simulate.ts:54-60`.

**Replace:** "At most three follow-ups. In scripted tests a real caller is put through in about 40 seconds (an estimate; not yet timed on a real call)."

### M5. The demo's "No details kept" sample calls still show the caller's number
- `site/app.js:211`: a clean call's detail renders `numberRow` (a fictional number) and the "Always let this number through" button.
- `site/app.js:209,214`: "No transcript, name or reason kept (her choice)." / "…keep no transcript, name or reason for it."

**What is true:** as of today, clean calls under the default keep no number at all: `caller_number: ''` (`src/call-flow.ts:255-256`) and `caller_number: null` in the API (`src/api.ts:53-73`). The sample dashboard mock already mirrors this (`site/dashboard-src/mock-api.js:57`), but the main demo does not. PRO-BAR M3 requires the sample to mirror the defaults.

**Replace:** drop `numberRow` and `trust` from the `isClean` branch (keep `sampleNote` only if a button remains). Text at 209: "Put through. No number, name, reason or transcript kept (her choice)." Text at 214: "Nothing worrying came up on this call, so Margaret's settings keep no number, name, reason or transcript for it. She can choose to let her family see every call."

### M6. "A call like this is usually stopped" (model behaviour that was never measured)
- `site/app.js:298`: "In the real product a model judges this call, and a call like this is usually stopped"

**What is true:** there is no live catch rate (`docs/REDTEAM.md:3,33`; `README.md:89`). The red-team "model" answers are hand-written (`REDTEAM.md:9`). The site's own Honest limits section says "Most risky calls are put through with a caution rather than stopped" (`site/index.html:227`).

**Replace:** "In the real product a model judges this call too. It is stopped only if the model is near-certain and names a reason: <a href="#play/grandchild-bail">see the grandson call (sample)</a>."

### M7. The stopped-caller page says "nothing was passed on" when the call record is shown to the family
- `site/index.html:297`: "If you hung up before the tone, nothing was passed on."

**What is true:** a stopped or hung-up call keeps its number, name, reason and transcript under the default (`src/call-flow.ts:252` keeps details unless the call was put through cleanly; `src/api.ts:58` shows `blocked` and `hung_up` calls). The family sees it on the dashboard and gets a push (`src/alerts.ts:127-130`). The next sentence on the page ("What you said was transcribed, and her family can delete it") already contradicts it.

**Replace:** "If you hung up before the tone, no message was left, but her family can see that you called and what you said to the assistant. Call again, or reach her another way. Her family can delete it."

### M8. "Two accounts" when the guide needs three
- `site/index.html:131`: "Today you need about an hour and two accounts (phone and AI)."
- `site/index.html:246`: "You make two accounts, copy keys and start a server from a terminal."

**What is true:** the guide needs a Fly.io account with a card as well (`README.md:36`, `README.md:30` "make three accounts", `site/index.html:257`, `launch/VERDICT.md:39,72`, `launch/QA.md:36`). PRO-BAR M1 suggested "two accounts", but that was before Fly.io was chosen, and the line is now untrue for anyone who starts setup.

**Replace:** 131: "Today you need about an hour and three accounts (phone, AI and a server)." 246: "You make three accounts (Twilio, OpenAI and Fly.io, which needs a card), copy keys and start a server from a terminal."

### M9. The 60% stopped mix is called "realistic"
- `site/index.html:275` "(a realistic mix)", `launch/deck/index.html:217` "(realistic mix)", `README.md:84` "with a realistic mix", `launch/VERDICT.md:22` "realistic mix".

**What is true:** `docs/COSTS.md:50` calls it "A plausible mix: 60% stopped, 40% put through". The figure is an assumption with no data behind it. It also cuts against the product's own limits, which say most risky calls are put through with a caution rather than stopped (`site/index.html:227`, `README.md:90`).

**Replace:** "(if 3 in 5 are stopped, a guess)" on the site and deck. README: "(about $15 if 3 in 5 are stopped, a guess)". VERDICT: "one person, 5 unknown calls a day, if 3 in 5 are stopped (a guess)".

### M10. Money figures without the unverified marking or a pricing link
- `site/index.html:173`: "Each call costs you a fraction of a cent."
- `launch/deck/index.html:228` (slide 11): "Real-time voice models now cost cents a call"

**What is true:** rule 8 asks for a pricing-page link and, here, the unverified marking wherever a figure appears. The screener cost of about $0.0006 a call (`docs/COSTS.md:18,32`) is marked unverified there. The slide 11 figure comes from `COSTS.md:28-30` (unverified). Neither line carries the marking.

**Replace:** 173: "Kept in this tab's memory only and sent only to api.openai.com. Closing the tab forgets it. Each call costs you a fraction of a cent (our estimate, unverified; see <a href="https://openai.com/api/pricing/">OpenAI pricing</a>)." Deck:228: "Real-time voice models now cost a few cents a call (our estimate from list prices, not yet checked), and talk naturally enough to ask three questions."

### M11. Deck: "Two still need a real-phone test"
- `launch/deck/index.html:196`: "Each path has an automated test. Two still need a real-phone test."

**What is true:** the finished product has taken no real call (`README.md:88`, `launch/QA.md:3`), so all five rows on slide 8 still need a real-phone test (`docs/DECISIONS.md:41-47`, `docs/REAL-CALL-TEST.md`). The line implies three have passed one.

**Replace:** "Each path has an automated test. None has been tried on a real phone line yet."

### M12. What the family sees under the default is understated, including in the words she consents to
- `src/core/lines.ts:53` (spoken on the setup consent call): "{who} will see the calls GuardLine stops or warns you about, and will be told your answer."
- `src/core/lines.ts:68,70,74,75` (visibility call): "…only sees stopped calls and warnings" / "…only see calls that were stopped or came with a warning".
- `public/app.js:1096` (step 2): "What you will see: the details of stopped calls and calls that came with a caution."
- `public/app.js:1339` repeats line 53 on screen. `README.md:25`: "By default you see only calls that were stopped or came with a caution". `launch/QA.md:21`: "the default family view shows only stopped and cautioned calls".

**What is true:** under the default, the family also gets the full number, name, reason and transcript of calls where the caller hung up on the assistant (`src/api.ts:58`: `blocked || held || hung_up`; `src/call-flow.ts:252` keeps details for every outcome except `forwarded`). They also get a push for each such call (`src/alerts.ts:129`). PRO-BAR asks for hung-up calls at the top of the dashboard, so this is by design. The consent wording just leaves it out.

**Replace:**
- lines.ts:53: `${who} will see the calls GuardLine stops or warns you about, and calls where the caller hangs up on it, and will be told your answer.`
- lines.ts:68 and 70: "…only sees stopped calls, warnings and callers who hung up…". lines.ts:74 and 75: "…will only see calls that were stopped, came with a warning, or where the caller hung up…"
- app.js:1096: "What you will see: the details of stopped calls, calls that came with a caution, and calls where the caller hung up on GuardLine." app.js:1339: mirror the new line 53.
- README:25: "By default you see only calls that were stopped, came with a caution, or where the caller hung up on the assistant". QA:21: "…shows only stopped, cautioned and hung-up calls…"
- Changing these spoken lines needs the psychologist pass first (HANDOFF rule 10).

## Minor

1. **`site/index.html:311`** says "It has not yet answered a real phone call." Whether the hackathon build took one is unknown (`DECISIONS.md:48`). Replace: "This version has not yet answered a real phone call."
2. **`launch/QA.md:48`** lists the weekly summary as something to build next. It is built and on by default: `src/weekly-summary.ts`, `src/index.ts:15`, `public/app.js:800`, `tests/weekly-summary.test.ts`. `docs/next/WEEKLY-SUMMARY.md:1` still says "(not built)". Replace in QA: "…come the design notes already planned for SMS screening and a family group view, and a hosted version only if…". Change the doc title to "(built: see src/weekly-summary.ts)".
3. **`launch/QA.md:18`** says "GuardLine does not store audio". Callers' voice messages are recorded and kept in the family's Twilio account and played from the dashboard (`twilio.test.ts:246,260`; `COSTS.md:13`). Replace: "GuardLine does not store call audio (voice messages callers leave are kept in the family's Twilio account until deleted), but it says at the start…"
4. **`docs/COSTS.md:39`** ("about 3 cents", "9 to 12 cents") and **`:52`** ("The site and pitch say 'about $19 a month'") are stale. The site and pitch now say 3 to 4 cents, 9 to 11 cents and $15 to $21. Replace 39: "…the range used on the site (\"about 3 to 4 cents\", \"9 to 11 cents\") rounds both." Replace 52: "The site and pitch say \"about $15 to $21 a month\": the low end is the 60/40 guess above, the high end the cushioned all-put-through case."
5. **`launch/DEMO.md:16`** quotes the result card as "The caller was asked to leave a message, which goes to her family." The screen says "The call did not ring. The caller was asked to leave a message for her family." (`site/app.js:12`). Replace the on-screen cell with that exact text.
6. **`launch/DEMO.md:17`**: "Three questions, about forty seconds, put through." The 40 s is a scripted estimate (`simulate.ts:54`). Replace: "Three questions, about forty seconds by our estimate, put through."
7. **`launch/DEMO.md:19`**: "a caller who mentions a hospital is never stopped". This names a trigger word in a public script, which PRO-BAR minor bars. Replace: "And a caller who says it's an emergency is always put through, with a warning to her."
8. **`launch/deck/index.html:165`**: "They never hear the word scam (tested)." The tests cover the fixed lines and the voice-model instructions (`core.test.ts:111,180`, `realtime.test.ts:34`), not what a live LLM actually says. Replace: "GuardLine's own lines never use the word scam, and the voice model is told never to (tested)."
9. **`launch/VERDICT.md:65`**: "…if the server is down, once the Twilio-hosted backup is on or the voice model drops (`<Dial>` after `<Connect>`)". This attaches `<Dial>` to the voice model drop. A voice model drop is handled by the server telling Twilio to dial (`call-flow.ts` `onVoiceFailure`, `ws-handler.ts:132`); `<Dial>` after `<Connect>` covers a server that crashes mid-call. **`launch/QA.md:24`** makes the same mix-up. Replace in VERDICT: "A call goes through if the voice model drops or fails to start (within about 5 s), if our server crashes mid-call (`<Dial>` after `<Connect>`), and, once the Twilio-hosted backup is on, if the server is down." Replace in QA: "If the voice model drops, GuardLine tells Twilio to put the call through; if our server itself dies mid-call, Twilio runs the dial step that follows the stream."
10. **`README.md:62`**: "Talk to them first (three sentences to say, and her choice of what you see)". Step 2 has four sentences and no choice (`public/app.js:1090-1097`). Her choice is made later, on a phone call. Replace: "Talk to them first (four sentences to say, and what you will and won't see)."
11. **`src/core/lines.ts:35`** (the fallback consent prompt on the first live call) still says "press 2 and {who} will be told". PRO-BAR B1 named this as the phrasing to drop. The setup-call version (`:59`) was fixed; this one was not. Replace: "…If you do not want it, press 2. Your phone will ring as it always did. To hear this again, press 3." (Psychologist pass first.)
12. **`site/index.html:241`, `README.md:30`, `public/app.js:1084`**: "About an hour the first time" is stated as fact. Nobody outside the team has timed it, and `launch/VERDICT.md:82` treats it as an unmet test. Replace on the site: "About an hour the first time, by our estimate: …". Same in README: "**Time:** about an hour the first time (our estimate): …"
13. **`site/index.html:104` and `public/app.js:883,1307`**: "Alerts never contain names…". Alerts include the free-text label (`src/alerts.ts:119`). The setup hint asks for a word like "Mom" (`public/app.js:1107`), but nothing stops a first name (`DECISIONS.md:15` L5). Replace: "Alerts never contain the caller's name or number, or what was said." Or enforce L5.
