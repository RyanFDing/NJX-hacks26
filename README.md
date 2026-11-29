# GuardLine

**It answers the phone for your mom.** Calls from numbers she hasn't saved are answered by an automated assistant first. It says it is automated, asks who is calling and why, and then puts the call through, puts it through with a short spoken caution to her and an alert to you, or stops it and takes a message for you. Her saved contacts ring straight through. If GuardLine is slow or unsure, her phone still rings. If GuardLine's server is down, calls ring straight to her once the backup is on. Your dashboard shows whether it is.

**Try the demo:** https://www.rding.dev/NJX-hacks26/ (sample data, nothing to install; "Be the caller" runs the real decision rules). The family dashboard and the 9-step setup are there too, on fictional data: https://www.rding.dev/NJX-hacks26/dashboard/

<p>
  <img src="docs/img/demo-home.png" alt="The demo's first screen on a phone: a sample-data banner, 'A phone line that answers strangers for your mom or dad', and a button 'Hear a scam call get stopped'." width="220">
  <img src="docs/img/demo-scam-stopped.png" alt="A sample grandson-in-jail scam call as chat bubbles, ending in a red 'Stopped' result with its warning signs." width="220">
  <img src="docs/img/dashboard-home.png" alt="The family dashboard on sample calls: this week's counts as tiles, then a call that came through with a caution, with Call Mom and See what was said." width="220">
  <img src="docs/img/dashboard-setup.png" alt="Setup step 8, Ask Dad and turn it on: a short heads-up to say before GuardLine rings Dad's phone to ask." width="220">
</p>

<sub>All screenshots use fictional sample data.</sub>

GuardLine won first place at the NJX × 1435 Capital hackathon (April 2026). This branch is the finished product: one install per family (it can protect several people in that family), a family dashboard with guided setup, login, fail-open call handling and a public demo.

## What it does

- **Works without an app.** Her carrier forwards calls she doesn't answer to the GuardLine number, and her smartphone silences numbers she hasn't saved, so strangers reach GuardLine first. Flip phones and landlines usually cannot silence unsaved numbers, so there GuardLine only gets the calls she lets ring out; for full coverage give her a new number that only GuardLine answers.
- **Three polite questions.** "Who are you calling for?", "And what is your name?", "What is it about, in a few words?" At most three follow-ups. In scripted tests a real caller is put through in about 40 seconds, or about 55 when it asks a follow-up (an estimate; not yet timed on a real call).
- **The model proposes, code decides.** A screening model reads the conversation. Deterministic rules decide: a call is only stopped when the model is near-certain *and* names a reason. A caller who says it's an emergency is always put through, with a warning to her.
- **She gets the warning.** When GuardLine isn't sure, she hears before the call connects: "Careful. GuardLine is not sure about this caller. If they ask for money, gift cards or bank details, hang up and call {your name}."
- **You see what matters, not everything.** A web dashboard lists every call with its time. It shows who called and what was said only for calls that were stopped, came with a caution, or where the caller hung up on the assistant, plus voice messages from stopped callers and a way to always let a number through (it asks first, and is not offered on calls GuardLine was sure to stop). Calls that went through cleanly keep no number and no words. Push alerts (via the free ntfy app) never contain the caller's name or number, or what was said. Delete her call history from GuardLine any time.
- **She is asked first.** Before her number goes live, GuardLine calls her (with you beside her) and asks; she presses 1 to turn it on or 2 to keep it off. If you skip that call, GuardLine asks her on the first call it puts through. Only her own key press on a call lets you see every call in full.
- **Built to fail open.** Screening model slow (8 s) or down, voice model drops, our server crashes mid-call, Twilio refuses an instruction: her phone rings; each path has an automated test. If GuardLine's server is down, calls ring straight to her once the backup is on. Your dashboard shows whether it is. (The server-down path has not yet been tested on a real phone line.)

## Protect someone

**Time:** about an hour the first time if the deploy works first time (our estimate): 30 to 45 minutes to make three accounts and deploy, then 15 minutes of setup screens with her beside you. **Cost:** about $15 to $21 a month for 5 unknown calls a day (estimate; see [Costs](#costs)).

**Not tested yet:** the deploy script has never been run against a real Fly.io account, so the hour above may not hold, and a step may fail. If it stops with an error, nothing is lost: copy the message and ask someone technical, or see `docs/DEPLOY.md`. Do not enter payment details anywhere the guide did not ask for them.

You need:

1. A **Twilio** account (the phone company GuardLine runs on), upgraded from trial, with one US phone number for her. Twilio Console → Phone Numbers → Buy a number. Upgrading matters: on a trial account callers hear Twilio's trial message and GuardLine cannot ring her.
2. An **OpenAI** API key (platform.openai.com → API keys) with a little credit.
3. A **Fly.io** account (needs a card) to run the server. Install `flyctl` and sign in once with `fly auth login`.
4. On your computer: git and Node 22 or newer (nodejs.org). macOS or Linux; on Windows use WSL.

Deploy with one command (it asks for the Twilio and OpenAI keys, creates everything on Fly.io, and prints the admin password; run it again later to update):

```bash
git clone https://github.com/RyanFDing/NJX-hacks26 && cd NJX-hacks26 && git checkout finish
npm run deploy:fly
```

Or by hand ([docs/DEPLOY.md](docs/DEPLOY.md) has backups, restore and updating):

```bash
git clone https://github.com/RyanFDing/NJX-hacks26 && cd NJX-hacks26 && git checkout finish
# Pick an app name and put it in fly.toml (app = "..."), then:
fly launch --no-deploy --copy-config
fly volumes create guardline_data --size 1 --region iad
fly secrets set ADMIN_SECRET='a long password you will remember' \
  PUBLIC_BASE_URL=https://<your-app>.fly.dev \
  TWILIO_ACCOUNT_SID=AC... TWILIO_AUTH_TOKEN=... OPENAI_API_KEY=sk-...
fly deploy --ha=false   # exactly one machine
```

Then open `https://<your-app>.fly.dev`, sign in with your `ADMIN_SECRET`, and follow the 9 setup steps:

1. What it costs.
2. Talk to them first (four sentences to say, and what you will and won't see).
3. Who GuardLine answers for: her first name, a word for alerts like "Mom", her real number, your first name.
4. The GuardLine number: paste the Twilio number and press "Connect this number", then press "Turn on the backup for when GuardLine's server is down" to set up a Twilio-hosted backup that rings her if your server is ever down (or follow the shown manual steps). The dashboard warns until the backup is set.
5. How calls reach GuardLine: keep her number (recommended) or give her a new one, and her carrier. Nothing on her phone changes yet.
6. Saved numbers: the pharmacy, the doctor's office, her closest people, and hospital/emergency numbers.
7. Alerts: install ntfy, subscribe to her (random) topic and send a test; choose how strict GuardLine is.
8. Ask Mom and turn it on: with her beside you, press "Call Mom now"; GuardLine rings her and asks; she presses 1 and her number goes live. Only then set up her phone: save the GuardLine number as "GuardLine call", dial the forwarding code, and turn on the setting that silences unsaved numbers. Then a test call to her real number from a phone she hasn't saved.
9. Setup finished: a printable card for her fridge with how to turn it off.

After deploying, open Settings and look at "Server check": it says in plain words whether the web address, Twilio and OpenAI are set up right.

**One install per family.** One install can protect several people in one family (Mom and Dad, say), run by one trusted person. The admin password sees every call, transcript and saved fact on the install, so do not share an install between unrelated families: each family runs its own. A **family code** (Settings) lets another relative see one person's calls. They can't change how calls are screened, and can't delete anything.

## Costs

Estimated from Twilio, OpenAI and Fly.io list prices read through search summaries on 2026-11-28; **not yet checked against the pricing pages**. Full arithmetic and links: [docs/COSTS.md](docs/COSTS.md).

| | estimate |
|---|---|
| Phone number + always-on server + storage | about $5 a month |
| A call that is stopped | about 3 to 4 cents |
| A call put through for 3 minutes | about 9 to 11 cents |
| One person, 5 unknown calls a day, all put through | about $19 to $21 a month (about $15 if 3 in 5 are stopped, a guess) |

## Honest limits

- The finished product has not yet taken a real phone call. The closest so far: `tests/e2e-call.test.ts` drives whole calls through the real server (signed webhook, media stream, decision, dial) with Twilio and OpenAI faked. Real-phone tests are listed in [docs/DECISIONS.md](docs/DECISIONS.md) under "Needs Ryan".
- There is no measured catch rate. The red-team set ([docs/REDTEAM.md](docs/REDTEAM.md)) is scripted and runs without a real model.
- Skilled scams will mostly be put through with a caution rather than stopped. That is on purpose: blocking a real hospital would be worse.
- Some real callers hang up on any automated assistant. Save the numbers that matter.
- A caller can fake a saved number's caller ID; GuardLine screens a saved number only when the carrier reports that caller ID verification failed.
- Carrier forwarding codes and the "silence unknown callers" behaviour come from search summaries and must be tested on her phone (the test call in step 8 does that).
- GuardLine's own records stay on your server, but Twilio keeps call logs in your Twilio account and OpenAI processes the audio under its own data policy; delete-all does not remove Twilio's call logs. Calls are transcribed by OpenAI and pass through Twilio. Some US states require everyone on a call to consent to recording. GuardLine says so at the start of every call, but read [docs/LEGAL-NOTES.md](docs/LEGAL-NOTES.md) and ask a lawyer.
- Model names and the Realtime API change fast. They are environment settings (`REALTIME_MODEL`, `SCREENER_MODEL`, `OPENAI_BASE_URL`, ...); see `.env.example`.

## How a call works

```text
Caller → her number → (no answer / unsaved) carrier forwards → GuardLine number (Twilio)
  saved or emergency number?  → ring her straight through
  otherwise: Twilio <Say> disclosure → media stream → voice assistant asks 3 questions
           → screening model proposes → src/core/decision.ts decides
           → put through (whisper "GuardLine spoke to this caller first") | put through with a caution (whisper "Careful...") | stopped (voice message for family)
  any failure → her phone rings
```

- `src/core/`: the decision contract, shared with the public demo (gates, keyword rules, prompt, spoken lines, simulator).
- `src/call-flow.ts`: one screened call from start to decision, every failure path ending in the call ringing through.
- `src/ws-handler.ts`, `src/realtime.ts`: the Twilio ↔ OpenAI Realtime audio bridge (accepts both GA and beta event names).
- `src/twilio.ts`: voice webhooks (signature-checked), saved numbers, loop guard, whisper, consent, voice messages.
- `src/api.ts`, `src/auth.ts`, `src/db.ts`: the dashboard API, login and family codes, SQLite with migration from the hackathon `.env`.
- `public/`: the family dashboard and setup. `site/`: the static public demo. `launch/`: pitch deck and scripts.

## Development

```bash
npm ci
npm test              # vitest, no network, no model calls
npm run typecheck
npm run build:site    # builds the demo into site/ (core compiled with tsc)
npm i --no-save playwright && npx playwright install chromium   # once, for the two browser checks
npm run check:site    # headless check of the demo at phone width
node scripts/check-dashboard.mjs   # headless check of the dashboard against fixtures
cp .env.example .env  # fill in, then:
npm run dev           # local server; use a tunnel such as ngrok and set PUBLIC_BASE_URL to it
DB_PATH=demo.db npm run seed:demo   # fictional sample calls for screenshots
```

## Docs

[SPEC](docs/SPEC.md) · [Deploy and operate](docs/DEPLOY.md) · [Use as a starter](docs/STARTER.md) · [API](docs/API.md) · [Audit of the hackathon build](docs/AUDIT.md) · [Psychology research](docs/PSYCH-RESEARCH.md) · [Costs](docs/COSTS.md) · [Legal questions](docs/LEGAL-NOTES.md) · [Decisions and open items](docs/DECISIONS.md) · [Real-call test plan](docs/REAL-CALL-TEST.md) · [Launch kit](launch/)
