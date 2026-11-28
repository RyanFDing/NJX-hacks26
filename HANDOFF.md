# HANDOFF: finish GuardLine as a real product

Status: written 2026-11-28 by Ryan's local session. Everything here is a decision unless marked **OPEN**.
You are a cloud session. You have this repo and nothing else: no chat history, no local files, no secrets (`.env` is not here), no Twilio account, no Ryan.

## Goal, in Ryan's words

> "i have tons of unfinished hackathon projects that were never fully fleshed out (cut short by time, product not perfected, most of all not able to be an actual product, used by users without hassle and without downloading extra apps ...). i want to finish these flesh them for a number of reasons, to see whetehr the finished product would have dominated the competition in these hackathons when given enough time, understand the nuance of making these apps usable and products for consumers down the road (further than hackathon), and also just having them in my portfolio and also being able to use them for basing new projects off of."

> "doing the full dev process with it treating it like a startup a vc invested money into, and making the full concept come to life so we can actually use it with our friends and not having to be a scuffed app, or download it through sketchy means. obviously i can't pay for all apps to go through app store nor is it realistic, and i don't have infinite money to pay for outside stuff, so try to do the most cost effective possible way i can (hosting on vercel, whatever's free, idk, apps, able to just put on github and have people do it that way through free setup, etc.) and also try to give me a picture of what the end hackathon product would have been with pitch demo slides"

> "try to keep stuff running while i'm asleep so it doesn't rely on my input to productive for the next 8 hours"

## Hard rules

1. **Clock.** Run `TZ=America/Los_Angeles date` before every milestone and at least every 30 minutes. At or after **19:00 PST on 2026-11-28**: commit, push, write "Stopped at" at the bottom of this file, push, and STOP. Do not resume until Ryan says so. Tell every subagent the same deadline.
2. **Do not stop early.** Until 19:00, keep working. When the numbered steps are done, continue down "After the steps".
3. **Never wait for Ryan.** He is asleep, then on a plane. When a choice is his, take the recommended default, build it so it is easy to reverse, and add a line under "For Ryan to review" in `docs/DECISIONS.md`.
4. **Instructions as worded.** Do what this file says, the way it says. If a step cannot be done as worded, write one line saying so in `docs/DECISIONS.md` first. Never quietly swap in a different approach. Concerns go in a short sidenote after the work. Pass this rule to every subagent.
5. **Branches.** Work on branch `finish`. Never push to `main`. Small commits, push after each milestone. If a push to `finish` is refused (cloud sessions are sometimes limited to `claude/` branches), push to `claude/finish` instead, note it under Progress, and keep going.
6. **Workflows.** `.github/workflows/site.yml` already publishes the `site/` folder to GitHub Pages on every push to `finish` or `claude/finish` (it runs `npm run build:site` first if that script exists, and needs `site/index.html`). Do not edit files under `.github/workflows/`; your token may not be allowed to. If one needs a change, write the exact change under "Needs Ryan" in `docs/DECISIONS.md`.
7. **Secrets and personal data.** Never commit a key, a phone number, a real name of a call recipient or a real transcript. This repo is public. Sample data is fictional and says so.
8. **Honesty.** Nothing on screen or in the pitch claims a call was screened, blocked or forwarded unless it was. Replays are labelled as recorded or sample runs. Money figures come from a provider's current pricing page, with the link, never from memory.
9. **Safety of the person being protected comes before cleverness.** If GuardLine is down, slow or unsure, the call goes through to the person (fail open), with a warning alert when possible. Never block on uncertainty. Emergency and whitelisted numbers always pass.
10. **Product psychology.** Before you finalize any plan, screen, flow, spoken line or user-facing text, run the `psychologist` agent (`.claude/agents/psychologist.md`) on it and act on its BLOCKER and MAJOR findings. Three people matter here: the older adult being protected, the family member who sets it up, and the innocent caller who gets questioned by a machine.
11. **Subagents: model by job.** Mechanical: `haiku`, low effort. Normal building, research, review: `sonnet`, medium. Hard (architecture, security, final judgment): `opus`, high. Never `fable`. Use parallel subagents on separable files; two agents never edit the same file at once.
12. Keep typecheck and `npm test` green. Run them before each push. New non-trivial logic gets a test. No live calls to Twilio or a model from tests.
13. Smallest change that fully works. No new dependency for a few lines. A shortcut with a known limit gets a comment: `// shortcut: <the limit>, <when to upgrade>`.
14. Model and telephony APIs change fast. Read the provider's current docs before touching the Realtime voice API or Twilio Media Streams; the model names in this repo are from April 2026 and may be retired.

## Where things stand

- GuardLine won first place at the NJX × 1435 Capital hackathon (11 to 12 April 2026, per Ryan's resume). It is an AI receptionist for a protected phone number: unknown callers are greeted by a voice agent, asked who they are and why they are calling, screened by a second model for scam signs, then forwarded, forwarded with a warning, or blocked. The recipient gets a push alert through ntfy and a web dashboard shows every call.
- Stack: Node, TypeScript, Express 5, Twilio Media Streams over WebSocket, OpenAI Realtime for voice, a chat model for screening (`src/screener.ts`), SQLite, a vanilla JS dashboard in `public/`, Vitest (219 tests (as of the 15:00 review)). About 3,000 lines in `src/`.
- Why it is not a product: it protects exactly one person, configured through `.env` on the developer's laptop behind ngrok. The dashboard and its API have no login, and they hold personal facts and call transcripts. The demo dashboard ran on seeded fake calls (`scripts/seed-demo.ts`). Nobody but the builder can set it up.

## Product decisions (defaults Ryan can overturn)

**G1. Be straight about money.** Every screened call costs real money (a phone number, per-minute telephony, model audio). It cannot be free for strangers on Ryan's bill. So the product has three parts: a free public demo anyone can open, a "protect one person in 15 minutes" self-setup that a non-engineer can follow with their own accounts, and one deployment able to protect several people so a family or a friend group shares one install.

**G2. Free public demo on GitHub Pages** (`https://www.rding.dev/NJX-hacks26/`, static, no backend, no key): the dashboard in sample mode on clearly labelled fictional calls with full transcripts and decisions, and a "Be the caller" text simulator that plays scripted scam and legitimate scenarios through the real decision logic where that logic is deterministic. A visitor who pastes their own model key (kept in their browser only, never sent to us) gets the live screener in the simulator. Build the static site into `site/`.

**G3. Real deployment that stays up.** Twilio needs an always-on server with WebSockets, and a host that sleeps will miss calls. Research the current free tiers (check each provider's pricing page today) and pick the cheapest host that does not cold-start on an incoming call; ship a `Dockerfile` and that host's config file. Whatever you pick, add a Twilio fallback so a dead or slow server forwards the call straight to the person (rule 9). Document the true monthly cost.

**G4. Several protected people in one install.** Move the single-recipient `.env` settings into the database: recipients, each with their GuardLine number, real number, name, whitelist, personal facts and alert channel. Incoming calls are matched by the number dialled. Keep a migration path from the old `.env` setup.

**G5. Lock it down.** Login for the dashboard and API (one admin secret from the environment is enough for version 1; each recipient's data separated). Verify Twilio's webhook signature. Rate limits. Retention setting and a delete-everything button per recipient. Alert text never contains sensitive details, because ntfy topics are guessable; support an ntfy access token.

**G6. Setup a family member can finish.** A guided setup in the dashboard: create the number, point calls at it (give out the GuardLine number, or carrier conditional call forwarding, with the codes for the big US carriers checked against the carriers' own help pages), add trusted contacts, make a test call, see it appear. Plain words, large type, no jargon.

**G7. The caller's side.** The receptionist says at the start that an automated assistant is screening the call and that it may be transcribed. Some US states require all parties to consent to recording, so write `docs/LEGAL-NOTES.md` listing the questions a lawyer should answer; do not give legal conclusions. Real callers who are not scammers (the doctor's office, a delivery driver) must get through with little friction: measure the number of questions asked and the time to connect in the test scenarios.

**G8. Model flexibility.** Model names and the API base URL come from the environment so the same code runs on OpenAI or another compatible provider. Update the Realtime integration to whatever the current docs say.

**G9. Not building now:** a phone app, App Store work, payments, our own telephony, voice cloning detection, languages other than English.

## Steps, in order

1. **Audit (1 hour at most).** Install, run the tests, read every file in `src/`. Write `docs/AUDIT.md`: what works, what is single-user, every security hole, every outdated API, each with file and line.
2. **Psychologist research** on the three people in rule 10. Save to `docs/PSYCH-RESEARCH.md`.
3. **Spec.** `docs/SPEC.md` as a decision record: thesis in one sentence, principles, the central contract (the call record and the screening decision), first-run walkthroughs for the demo visitor and for the family member, slices, not-building list, costs and the biggest risk, privacy and safety claims we are allowed to make, open questions, decision log. Psychologist audit on it; fix BLOCKER and MAJOR. Start `docs/DECISIONS.md` with "For Ryan to review" and "Needs Ryan".
4. **Slice 1: the public demo** (G2). Check: the static site loads at phone width in a headless browser with no console errors; every sample call is labelled sample.
5. **Slice 2: security** (G5). Check: tests prove an unauthenticated request gets nothing and a forged Twilio webhook is rejected.
6. **Slice 3: several recipients** (G4) with migration and tests.
7. **Slice 4: deployment and fail-open** (G3). Check: a test proves the fallback path forwards the call when the screener throws or times out.
8. **Slice 5: guided setup** (G6) and the caller disclosure (G7).
9. **Costs.** `docs/COSTS.md`: cost of one screened call and of a month for one person at 5 unknown calls a day, from current pricing pages with links.
10. **Launch kit in `launch/`**, static and self-contained, published under `site/launch/`:
    - `deck/index.html`: the 10 to 12 slide pitch for the finished product (name and verb, the feeling of a parent getting scam calls, the product in one picture, the demo moment, how it works, it is live with a link and QR code, numbers, money with real unit costs, why now, what is next, the ask).
    - `DEMO.md`: a 90-second video script and a 3-minute stage script as two-column tables (spoken line, what is on screen), where every claim is something the product really does.
    - `VERDICT.md`: it won its hackathon, so the question is different. Blunt, verdict first: what would the finished product need to be a company, who already does this (check carrier and phone-maker call screening features as they exist today, with links), and where GuardLine is actually better or worse.
    - `QA.md`: the 15 hardest questions with two-sentence answers.
    Psychologist review on all of it. A critic subagent (`opus`) attacks the deck as a tired judge; fix what lands.
11. **README** rewritten: what it is, the demo link, "protect someone in 15 minutes", real costs, honest limits.
12. **Security review** of the whole diff by a fresh `opus` subagent. Fix what it finds.

## After the steps (keep going until 19:00)

- A red-team set: 40 scripted scam calls and 20 legitimate ones run through the screener logic with a mocked or recorded model; report catch rate and false-block rate; fix prompts and rules.
- Accessibility of the dashboard and setup: large text, contrast, keyboard, screen reader.
- A second QA pass on every flow and error state.
- Design notes only, under `docs/next/`: SMS screening, a family group view, a weekly "calls we stopped" summary.

## Needs Ryan (keep current in `docs/DECISIONS.md`)

- A Twilio account, number and a model key for a real test call.
- Creating the hosting account and deploying.
- A real phone test with a real person.

## Keep this file current

Commit and push after each milestone. Update "Progress" each time. When blocked on everything or at 19:00, write where you stopped, push, and stop.

## Progress

- 2026-11-28: branch `finish` created from `main` `397194e`; this file and `.claude/agents/psychologist.md` added. No product code changed yet.
- 04:00 PST: steps 1-3 done (`docs/AUDIT.md`, `docs/PSYCH-RESEARCH.md`, `docs/SPEC.md` v2 after the psychologist audit, `docs/DECISIONS.md`). Pushes to `finish` work. Network note: provider pricing/docs pages cannot be opened from this session; see DECISIONS.
- 04:03 PST: step 4 (slice 1, public demo) done: `site/` + shared `src/core/`; `npm run check:site` passes at 390px with no console errors, all sample calls labelled.
- 04:15 PST: steps 5-7 code done (security, several recipients, fail-open call flow, new dashboard in `public/`, Dockerfile, fly.toml). 150 tests green, including forged-webhook and unauthenticated-request tests and fail-open tests (`tests/call-flow.test.ts`, `tests/bridge.test.ts`).
- 04:20 PST: step 8 mostly built (setup wizard, disclosure, whisper, consent press-1, voice messages); psychologist review of the dashboard running.
- 04:25 PST: step 9 (`docs/COSTS.md`, `docs/LEGAL-NOTES.md`), step 10 drafts (`launch/deck`, `DEMO.md`, `VERDICT.md`, `QA.md`), step 11 (README) done. Red-team set (`docs/REDTEAM.md`) and `docs/next/` design notes done early. Dashboard review fixes: server side done (consent can be "no" and stops GuardLine; emergency caution line; concerns-only hides clean calls; one-click Studio fallback); UI side in progress. Launch-kit psych review and deck critic running. Then step 12 (security review).
- 04:31 PST: step 10 done (psych launch review and opus deck critic acted on: deck v2, demo scripts v2, site wording, read-aloud). Dashboard psych review fixed in UI. Added `docs/REAL-CALL-TEST.md` for the first live calls. Step 12 security review (opus) and an end-to-end QA pass (sonnet) running.
- 04:40 PST: step 12 done: security review (`docs/reviews/SECURITY-REVIEW.md`, 0 high / 8 medium / 12 low) acted on; all medium fixed and tested, most lows fixed, the rest explained in `docs/DECISIONS.md`. `npm audit`: 0. 176 tests green. **All numbered steps are done; now on "After the steps".** Done there so far: red-team set, design notes, contrast check of both UIs (WCAG AA in light and dark). Running: end-to-end QA pass (`docs/reviews/QA-PASS-2.md`).
- 04:52 PST: QA pass 2 (0 blocker / 4 major / 12 minor) and accessibility review (0 blocker / 9 major / 11 minor) done. Server and demo-site fixes committed (records tell the truth when Twilio can't be reached; `missed` outcome for loop calls; number collision checks; voice-message transcripts; demo a11y). Dashboard fixes for both reviews in progress (dashboard agent). 183 tests green.
- 04:58 PST: dashboard fixes for both reviews committed; `check-dashboard` and `check-site` pass. Every item under "After the steps" is done. Next: a fresh opus gap review against Ryan's goals (`docs/reviews/GAP-REVIEW.md`), then build its top items; check `docs/reviews/` for relay reviews after 07:00, 11:00, 15:00.
- 05:12 PST: gap review (`docs/reviews/GAP-REVIEW.md`, 12 gaps) mostly closed: Docker volume-permission entrypoint, `npm run deploy:fly` one-command deploy (`docs/DEPLOY.md`), `npm run doctor` + Settings "Server check", 503 on unknown numbers so Twilio's fallback rings her, backup download + 14-day volume snapshots, "screening is not working" push and banner, `/health` checks the DB and reports the version, public sample dashboard at `site/dashboard/`, README screenshots, link-preview card, MIT license, `docs/STARTER.md`, proposed CI in `docs/for-ryan/ci.yml`. Not done: QR code (package install refused). 189 tests green.
- 05:55 PST: Ryan's `docs/PRO-BAR.md` arrived; building Part 1 in order. Done on the server: B1 (setup call before the number goes live; first-call prompt only as an explicit fallback), M3 (clean calls listed with no details; only her key press widens visibility), B2/M6 wording and no emergency word list in README/deck/launch docs, deck placeholder and favicon, weekly summary push, setup-call lines after psychologist review 4. In progress: public site redesign (opus agent: landing with one button and three panels, call-log rows, stopped-caller page, setup page with cost, decision card, design tokens, Menu sheet) and dashboard/sample (setup call UI, go-live, sample opens signed in, redacted rows, Call Mom only on caution calls, design tokens). 197 tests green.
- 06:14 PST: PRO-BAR steps 1 to 8 built and committed: public site redesigned (landing with one button, three panels, promise block; call-log rows; stopped-caller page; 'What setup takes' with cost; decision card; design system; Menu sheet) and dashboard/sample (setup call and go-live, sample opens signed in, redacted rows, Call Mom only on cautions, design system). Psychologist reviews 4 (spoken lines) and 5 (site) acted on; review 6 (dashboard) running. A leftover branch `claude/wip-ui` (a work-in-progress snapshot) could not be deleted from here; delete it if you like. Step 9 (presets) waits until the preset rules exist, as PRO-BAR says.
- 06:25 PST: psychologist review 6 (dashboard) acted on, including keeping messages on calls she did not pick up private under her default. Preset rules built (`src/core/decision.ts` PRESETS: stop only clear scams / warn on more calls / never stop a call); dashboard Settings control and phone Menu sheet in progress. 200 tests green. Next: refresh README screenshots to the new design, then relay reviews from 07:00.
- 07:12 PST: presets in Settings and setup step 7, dashboard phone Menu sheet, README screenshots of the new design, demo scripts updated. Relay review 0700 (`docs/reviews/0700-review.md`: 0 blocker, 3 major, 5 minor) all fixed. QA pass 3 on the PRO-BAR flows running.
- 07:36 PST: QA pass 3 (`docs/reviews/QA-PASS-3.md`: 0 blocker, 2 major, 7 minor) all fixed: paused/not-live calls ring her from the GuardLine number with no ring loop, carrier codes show the real number, paused shown as paused, family sessions can't pause, summary counts hang-ups. Psych review of the new lines applied. Waiting for the 11:00 relay review.
- 07:52 PST: own code review of the server diff since PRO-BAR (`docs/reviews/CODE-REVIEW-PROBAR.md`: 0 blocker, 3 major, 7 minor) all fixed with tests (205 passing): no false "stopped" push on put-through messages, family can save Settings, honest no-key line when already on, setup calls coming back are not logged, weekly summary retried and pause-aware, new real number needs a new yes. Psych review of the new lines applied. Sample dashboard links open Margaret's calls.
- 08:05 PST: site code review (`docs/reviews/SITE-CODE-REVIEW.md`: 1 blocker, 5 major, 7 minor) all fixed and checked in a browser: the visitor's key can only go to api.openai.com (CSP too), stale typed calls no longer leak into other pages, skip link, speech, Safari-safe emergency pattern, 320px dashboard.
- 08:17 PST: dashboard client review (`docs/reviews/DASHBOARD-CODE-REVIEW.md`: 1 blocker, 4 major, 6 minor) all fixed and re-run with the reviewer's scripts: "Add another person" no longer overwrites the last person, render race, skip link, leaking poll, step 8 button.
- 08:31 PST: fail-open review of the live call path (`docs/reviews/FAIL-OPEN-REVIEW.md`: 2 blocker, 6 major, 5 minor) all fixed with 10 new tests (215 passing): server-down fallback no longer loops on a silenced number, a voice session that fails before starting puts the call through in ~5 s, truthful records for hang-ups during hand-off and dropped streams, deploys put live calls through first, saved-number ring loop. Real-call checks F1 to F9 added to `docs/REAL-CALL-TEST.md`.
- 08:39 PST: docs walkthrough as a new technical user (`docs/reviews/DOCS-WALKTHROUGH.md`: 5 major, 8 minor) fixed: README steps match the dashboard, prerequisites, Playwright for checks, one-machine deploy, real-call test strings. "No details kept" made literal in code (clean calls under her default store no number). Visibility question reworded after psych review.
- 08:58 PST: QA pass 4, a regression run of every fix since 07:15 against the real server, dashboard and demo (`docs/reviews/QA-PASS-4.md`: 0 blocker, 1 major, 4 minor), all fixed. Everything else passed, including every fail-open path over a real media-stream socket and SIGTERM mid-call.
- 09:18 PST: accessibility review 2 with axe-core on both sites, light and dark, 320 to 1280, 200% and 400% zoom (`docs/reviews/A11Y-REVIEW-2.md`: 0 blocker, 4 major, 11 minor), all fixed.
- 09:22 PST: looked at the screens myself at 390 and 1280; dashboard header now lines up with the content. Red-team numbers unchanged after today's decision changes. Claims audit of every public text running.
- 09:38 PST: claims audit of every public text (`docs/reviews/CLAIMS-AUDIT.md`: 2 blocker, 12 major, 13 minor) fixed: no unhedged "if anything breaks, her phone rings" left; "Your parent is asked first" (the setup call can be skipped; logged in DECISIONS); consent lines say the family also sees callers who hung up on GuardLine (psych-reviewed); demo clean calls show no number.
- 10:03 PST: psychologist walk of the whole setup as Dana (`docs/reviews/PSYCH-SETUP-WALK.md`: 2 blocker, 8 major, 7 minor). Fixed: nothing on her phone changes before her yes (phone steps moved from step 5 to step 8), no second pitch, shorter setup call, neutral clean-call whisper, honest "it's on" moments, alert check in step 7, limits on asking her to share every call, a fridge card that helps during a call. Two items left for later in DECISIONS.
- 10:21 PST: container restarted mid-run (no work lost; background tasks restarted). QA pass 5 on the reworked setup flow against the real server (`docs/reviews/QA-PASS-5.md`: 0 blocker, 1 major, 6 minor): major and 5 minor fixed. The family's setup test call is now marked and kept out of the caution banner and week counts (216 tests).
- 11:31 PST: relay review 1100, security and privacy (`docs/reviews/1100-review.md`: 0 blocker, 3 major, 4 minor) fixed: deleted history really leaves the database file and later backups (secure_delete, checkpoint, test); family codes can no longer change screening or erase her record; per-address cap on unstarted media streams; new real number resets visibility; new alert server drops the old token. 218 tests.
- 11:50 PST: code review 2 of everything since the morning (`docs/reviews/CODE-REVIEW-2.md`: 2 blocker, 2 major, 8 minor) fixed: saved-number callbacks after an unanswered ring are rung through again; test-call marking only after "yes, it rang"; setup-call marker cleared when she picks up; clean shutdown; honest "rang without a check" records.
- 12:07 PST: QA pass 6 regression on the morning's security and code-review fixes (`docs/reviews/QA-PASS-6.md`: 0 blocker, 0 major, 3 minor), all fixed. SPEC and LEGAL-NOTES updated to today's behaviour.
- 12:23 PST: built the missing PRO-BAR feature 2 piece, a page for the parent ("It's your phone. Here is what GuardLine does.") with a three-audience row on the landing; weekly summary now arrives in the family's evening (their time zone). Next: relay review at 15:00.
- 15:04 PST: relay took over at 15:04 PST (slot 1500; last main-session commit 13:31 PST, 93 minutes old). Plan: do the 1500 review (tired judge + final QA, claims vs repo), fix its BLOCKER/MAJOR findings, then continue down "After the steps" until 19:00.
- 15:24 PST (relay): relay review 1500 (`docs/reviews/1500-review.md`: 0 blocker, 7 major, ~17 minor) fixed except two items left for Ryan in DECISIONS (hackathon-win wording, FTC figure; ftc.gov is unreachable from here): deck fills the screen on a projector with reliable arrow keys; server down on load shows "Try again", not the sign-in form; "Until Mom chooses" instead of a choice she never made; sample calls in time order; FTC hook credited to press coverage; VERDICT ratio; README says the deploy is untested, up front. Psych review of the new lines (`docs/reviews/PSYCH-REVIEW-1500.md`: 0 blocker, 2 major, 4 minor) applied. 219 tests; check:site and check-dashboard pass.
- 15:27 PST (main session): main session is active again (it was waiting on the 15:00 review). Read 1500-review.md and the relay's fixes: all checks pass (219 tests, check-site, check-dashboard). The main session continues until 19:00; relay, if you are still running, please hand back. Both pull --rebase before every commit.
