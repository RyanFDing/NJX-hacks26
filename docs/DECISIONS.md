# Decisions

## For Ryan to review

Defaults taken while Ryan was away. Each is built to be easy to reverse.

- **Hackathon win wording (relay 1500).** "Won first place at NJX × 1435 Capital" stays in README, site footer, deck slide 1 and VERDICT because HANDOFF states it from your resume. Both 1500 reviewers flagged that nothing in the repo proves it; if a judge could doubt it, change it to "GuardLine started at the NJX × 1435 Capital hackathon (April 2026)".
- **FTC hook figure (relay 1500).** The $3,000 median (phone-initiated scams, 60+, 2025) is kept, credited to press coverage; ftc.gov cannot be opened from cloud sessions. Open the FTC PDF linked in `docs/research/MARKET-CARRIERS-LEGAL.md` and either cite the page or change the number before presenting.

- **Psychologist agent model.** `.claude/agents/psychologist.md` says `model: fable`, which HANDOFF rule 11 forbids, and the agent type is not loaded in cloud sessions. Every psychologist run uses a general-purpose subagent told to read and follow that file, on `sonnet` (research, reviews) or `opus` (audits of the spec and launch kit).
- **Spec defaults** (all in `docs/SPEC.md` decision log): blocking needs reject + score ≤ 0.15 + a named red flag; follow-ups capped at 3; 75 s whole-call deadline; disclosure via Twilio `<Say>`; generic rejection line; no hang-up when the caller does not know the name; voice message for blocked callers; pushes only for stopped, warned and hung-up calls.
- **Auth v1:** one `ADMIN_SECRET` for the whole install plus an optional per-person family code that only sees that person. Reverse by not issuing family codes.
- **Host:** Fly.io, one always-on machine with a 1 GB volume. `fly.toml` is from search summaries of Fly's docs; run `fly launch --no-deploy` to validate it.
- **Model defaults:** voice `gpt-realtime-2.1-mini`, voice name `marin`, transcription `gpt-4o-mini-transcribe`, screener `gpt-4o-mini` (deprecated, shutdown reported 2027-01-14; a 15:30 PST search summary of OpenAI's deprecations page names `gpt-6-luna` as the replacement and warns its reasoning and tool-call behaviour differ, so the default was not switched blind: set `SCREENER_MODEL` and run `npx tsx scripts/redteam-report.ts --live` (60 scripts through the real model, a few cents) plus a real call before 14 January. Watch its "model failures" line: `src/screener.ts` caps answers at 600 tokens, which a reasoning model may spend on thinking and return nothing, so every call would fail open with a caution). All set from the environment (`REALTIME_MODEL`, `REALTIME_VOICE`, `TRANSCRIBE_MODEL`, `SCREENER_MODEL`, `OPENAI_BASE_URL`, `OPENAI_REALTIME_URL`), so changing them is an env edit.

- **Automatic fallback via a Twilio Studio flow.** Twilio TwiML Bins cannot be created by API, so `POST /setup/auto-fallback` creates a Studio flow that dials her and sets it as the number's fallback URL. The flow definition is written from memory of Twilio's docs; if Twilio rejects it, setup shows the manual TwiML Bin steps. Reverse by deleting the flow in the Twilio Console.

- **Security review (step 12) follow-ups not built:** L4 (a per-person limit on simultaneous screenings, to stop a robocall flood running up the bill) was left out because any limit must fail open, so a flood would ring her instead; revisit with real call volumes. L5 (fixed alert labels): the label is free text; the setup screen asks for a word like Mom. Twilio WebSocket signature checking on the stream upgrade (part of L3) is not added because Twilio's signing of that request is unverified; the one-time token covers it.

- **License: MIT**, copyright "the GuardLine authors". Change the holder or the license in `LICENSE` and `package.json` if you prefer.
- **CI workflow** is written but not installed (rule 6): `docs/for-ryan/ci.yml` runs typecheck, tests, builds, the headless checks and a Docker build that proves the volume-permission fix. Copy it to `.github/workflows/ci.yml`.
- **GitHub front page.** `main` still shows the hackathon README. When you are happy with `finish`, open a pull request from `finish` to `main` (not done here: the session must not open pull requests unasked).

- **Ryan's PRO-BAR (docs/PRO-BAR.md) is being built in its Part 1 order.** One tension resolved: PRO-BAR's "first call from a real friend" row ("Put through: said Linda, from church → [Always let through]") needs the caller's name, but M3 says clean calls keep no details under the default. So the name and the button appear only when she chose "every call"; under the default the row says "Put through. No details kept (her choice)."
- **Suggestion from PRO-BAR:** set GuardLine up by hand for 3 to 5 families first (today only technical helpers can finish setup).

- **Messages on calls she did not pick up (route A).** Her carrier now forwards unanswered calls to GuardLine instead of her own voicemail, so GuardLine takes those messages. Under her default they are private: the family sees only that a message exists, no player, no transcript, no push. That means nobody can play it to her yet. Options to decide: forward such messages to her by a callback that plays them, or keep her own voicemail for put-through calls she misses (would need carrier-level changes). Design needed; not built.
- **PRO-BAR ask script** is kept verbatim on the public "What setup takes" page, with a short note under it on what the family also sees and where the off button is (the script says "I only hear about the scam ones" and "One button press"). In the dashboard's step 8 it was replaced by a heads-up before the setup call, because the psychologist walk (PSYCH-SETUP-WALK B2) found a second pitch right before the call pressures her and the script is not exact there.

- While GuardLine is paused, not yet on, or she said no, calls are dialled to her from the GuardLine number, not with the caller's own number (QA-PASS-3 #1). On route A her phone silences unsaved numbers and only "GuardLine call" is saved, so the caller's own number would be silenced and lost. The cost: she sees "GuardLine call" instead of who it is. A call she does not answer then comes back from her carrier; GuardLine says she can't take it and no message can be left, and hangs up (no ring loop, nothing kept). Needs the real-phone test like the rest of route A.
- Family-code sessions can no longer pause, change the preset or the weekly summary: they could pause but never resume (QA-PASS-3 #6). docs/API.md already said so.

- The emergency word pattern still ships in the public demo's `core/rules.js` (SITE-CODE-REVIEW #4A). GuardLine is open source, so the same list is in `src/core/rules.ts` on GitHub; hiding it from the built site would not hide it. What changed: the demo no longer shows "Emergency mentioned: yes/no" on typed calls, so it can't be probed word by word, and no page prose lists the words (PRO-BAR minor). If you want the list private, the core would have to stop being shared with the browser.

- Setup order changed (PSYCH-SETUP-WALK B1): nothing on her phone changes until she says yes. Step 5 only picks the route and carrier; forwarding, the silence setting and saving "GuardLine call" moved to step 8, after her yes. The step-8 test call is now marked ("Your test call") and left out of the caution banner and the week counts. The weekly summary is now sent between 5 and 9 PM in the time zone of the browser used for setup (m7).

- Family codes are read-only for anything that changes screening or erases her record: saved numbers, the secret question, "Always let this number through", history length and delete-everything are admin only (relay review 1100 M2). They can still see calls, narrow what they see, and set their own alert preference.
- Push alerts keep the dashboard link (`Click`) so a tap opens the dashboard; the stream-flooding attack it could point to is now limited per address (relay review 1100 m4, M3). Whether Twilio signs the Media Streams handshake (and which URL form) is unverified; a signed handshake skips the caps, an unsigned one is capped.
- Unchecked calls and her default view (code review 4 m1): she is told the family sees what was said only on stopped, warned and hang-up calls. A call that rang through unchecked (GuardLine restarting, or Twilio refusing an instruction) now keeps no number, words or reason when GuardLine had judged it clean or had not judged it yet; it is still listed as "Put through, not checked" and still sends the "a call wasn't checked" push (now ending "Open to see."). One GuardLine had judged a stop or a caution keeps its details as before. Reverse in `src/call-flow.ts` `record()` (the `gated.source === 'direct'` part of `minimal`) if you would rather the family always sees who called on an unchecked call; then the spoken consent lines must say so.

## Could not be done as worded
- PRO-BAR's promise line "Your parent says yes first." now reads "Your parent is asked first." (site, deck, demo script): the family can still skip the setup call and turn it on with the first-call fallback, so "says yes first" is not always true (CLAIMS-AUDIT M1, B2). PRO-BAR M1's "two accounts (phone and AI)" now says three accounts, because the guide also needs Fly.io with a card (CLAIMS-AUDIT M8).

- **Rule 8 / step 9 / rule 14: current pricing and API pages could not be opened.** This cloud session's network allows only the npm registry and GitHub; openai.com, platform.openai.com, developers.openai.com, twilio.com, fly.io, render.com, ftc.gov and the carrier sites all fail DNS. All prices, API shapes and carrier codes came from web-search summaries that cite those pages. Every such figure is marked "from search summary, unverified" with the pricing-page link. Ryan should open the links and confirm before any number goes in front of a judge.
- **Realtime API migration (rule 14).** Done from search summaries of OpenAI's GA migration notes, not from the docs themselves. The bridge accepts both the beta and GA event names and logs unknown events, so it works whichever is right; needs one real call to confirm.
- **Deck QR code (step 10).** Downloading a QR-code package with `npx` was refused by this session's permission check, so the deck shows the demo URL in large type instead of a QR code until one is added.
- **Psychologist research** has no verbatim Reddit or forum quotes; reddit.com was unreachable. Evidence is second-hand and labelled `reported`.

## Needs Ryan

- A Twilio account, a number and an OpenAI key for a real test call.
- Creating the Fly.io account (needs a card) and running `fly launch` / `fly deploy`.
- A real phone test with a real person, step by step in `docs/REAL-CALL-TEST.md`, including: (1) does Twilio run the `<Dial>` after `<Connect>` when the server drops the stream (kill the server mid-call); (2) do the GA Realtime event names match; (3) does the fallback URL fire when the server is stopped.
- Building the Docker image once (`docker build .`) and starting it on a fresh Fly volume: `docker-entrypoint.sh` uses `setpriv` (in Debian's util-linux) to drop from root to `node`; no Docker daemon was available here.
- Running `npm run deploy:fly` once; flyctl flags marked `# check:` in `scripts/deploy-fly.sh` are from memory.
- Pressing "Turn on the backup for when GuardLine's server is down" again (setup step 4) for anyone set up before 2026-11-28 08:31 PST: the old automatic fallback rang her with the caller's own number, which her phone silences on route A (FAIL-OPEN-REVIEW B1). Then the real-call checks F1 to F9 in `docs/REAL-CALL-TEST.md`.
- Testing `setup/auto-fallback` on a real Twilio account (does Twilio accept the Studio flow definition; does the flow ring her when the server is stopped).
- Team names for deck slide 1 (the placeholder was removed until you supply them), and whether the April build took a real call on stage (the deck no longer claims it).
- Confirming the unverified prices in `docs/COSTS.md` and carrier codes in the setup guide against the linked pages.
- GitHub Pages must be enabled for the repo with source "GitHub Actions" (Settings → Pages) for `site.yml` to publish, and the custom domain `www.rding.dev` must already serve this repo's Pages.
- Copying `docs/for-ryan/ci.yml` to `.github/workflows/ci.yml` (this session may not edit workflows), and opening a pull request from `finish` to `main` when you are happy with it.
- Deleting the leftover branch `claude/wip-ui` (an early snapshot branch; the delete from this session failed).
- Checking on Twilio's Media Streams docs whether the WebSocket handshake carries `X-Twilio-Signature`, and which URL it signs; if it does, the per-address cap could become "signed only" (relay review 1100 M3).
- Checking `kill_timeout = "20s"` in `fly.toml` against Fly's current config docs.
