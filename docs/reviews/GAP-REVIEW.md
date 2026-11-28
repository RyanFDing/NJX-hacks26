GAPS: 12

# Gap review against Ryan's goals

Reviewer: a fresh senior reviewer (product and engineering), 2026-11-28, about 05:00 to 05:40 PST, branch `finish` at `f3dc157`.
Scope: gaps an engineer can close in this repo in the next ~12 hours **without** a Twilio account, an OpenAI key, access to provider sites, or Ryan. This review does not repeat findings that earlier reviews (`docs/reviews/*.md`) raised and later commits fixed.

What I ran: `npm test` (183 pass), `npm run typecheck` (clean), `npm run build:site`, `node scripts/check-site.mjs` and `node scripts/check-dashboard.mjs` (both pass). I started the server with fake env values and checked `/health`, login and a forged `/voice/incoming`. Docker is installed but has no daemon, so I could not build the image.

Verdict in one paragraph: the call logic, safety rules, demo and docs are strong. The weak part is everything between "git clone" and "her phone is protected, and stays protected in week two". First deploy is probably blocked by a file-permission problem. Setup means hand-typing four `fly` commands. A misconfiguration fails silently (calls still ring, so nobody notices screening is off). Losing the database makes GuardLine say "Goodbye" to her callers. When the OpenAI credit runs out, every call looks like a suspicious caller. Gaps 1 to 5 are about that. Gaps 6 to 12 cover the portfolio, the pitch and the "base for new projects" goals.

---

## Ranked gaps

### 1. The first `fly deploy` will probably crash: the server runs as `node`, but a Fly volume mounts owned by root
- **Evidence.** `Dockerfile` runs `chown node:node /data` and then `USER node`. Fly mounts the volume over `/data` at run time, which hides the image's ownership. To my knowledge, a fresh Fly volume is root-owned (from memory, unverified; this is a common reason non-root SQLite apps fail on Fly). The server would then fail at `new Database('/data/guardline.db')` and keep restarting. The startup error is a raw stack trace (see gap 10).
- **Why it matters.** This is the very first thing a friend hits, and it is fatal. "Not scuffed" fails on step one.
- **Deliverable.** Add `docker-entrypoint.sh`. It starts as root, runs `chown -R node:node /data` (only when `/data` is not owned by node), then `exec setpriv --reuid=node --regid=node --init-groups node dist/src/index.js`. `setpriv` comes with util-linux, which Debian slim already includes, so there is no new package. Change `Dockerfile` (drop `USER node` and add `ENTRYPOINT`). At startup, `src/index.ts` should also test that the database directory can be written, and if not, print one plain line: "GuardLine cannot write its database at /data/guardline.db. On Fly.io, check the volume is mounted (fly volumes list)." The proposed CI docker job (gap 6) reproduces a root-owned mount with a bind mount of a root-owned directory.
- **Effort.** S. **Needs:** nothing to build. Proving it on Fly needs a real deploy (Ryan), but the CI job can prove the root-owned case.

### 2. No one-command deploy: setup is four hand-typed `fly` commands, a hand edit of `fly.toml` and a password you invent
- **Evidence.** README "Protect someone" asks a non-engineer to edit `app = "guardline-CHANGE-ME"`, run `fly launch --no-deploy --copy-config`, run `fly volumes create`, compose a five-secret `fly secrets set` line in which PUBLIC_BASE_URL must exactly match the app name, and run `fly deploy`. Any typo in PUBLIC_BASE_URL silently turns screening off (gap 3).
- **Why it matters.** Ryan's top goal is that friends can use it "without hassle". This is the longest manual stretch left, and it all happens before the friendly dashboard.
- **Deliverable.** Add `scripts/deploy-fly.sh` and an `npm run deploy:fly` script in `package.json`. The script:
  - checks that `flyctl` is installed and logged in, with a plain message and the install link if not;
  - asks for an app name, or suggests `guardline-<random>`, and writes it into `fly.toml`;
  - creates the app and the volume only if they are missing, so a re-run is safe;
  - generates `ADMIN_SECRET` (`openssl rand -base64 18`) and prints it once, large, with "write this down";
  - reads the Twilio SID, auth token and OpenAI key with hidden input and checks their shape (`AC` + 32 hex, a 32-hex token, a key starting `sk-`);
  - builds PUBLIC_BASE_URL from the app name itself;
  - runs `fly secrets set --stage` and `fly deploy`, polls `https://<app>.fly.dev/health`, and ends with "Open https://<app>.fly.dev and sign in".
  - Re-running it is also the upgrade path (gap 9).

  Test it with a stub `fly` on PATH (`tests/fixtures/fake-fly`) that records its arguments, plus a vitest that runs the script with piped answers. Rewrite README "Protect someone" around the one command and keep the manual commands as a fallback. macOS/Linux only; say so (Windows users run it in WSL).
- **Effort.** M. **Needs:** the flyctl flag names (`apps create`, `volumes create --size 1 --region --yes`, `secrets set --stage`) come from memory and must be confirmed on one real run.

### 3. Misconfiguration is silent, and there is no "doctor"
- **Evidence.**
  - The server checks only that the five variables are set and that the secret is 12 or more characters (`src/config.ts`).
  - A wrong PUBLIC_BASE_URL (for example http vs https, a trailing path, or an old app name) makes every Twilio webhook fail its signature check. `src/auth.ts:232` returns 403 and **logs nothing**. I confirmed this locally: a forged POST got `Forbidden` and the log was empty. Twilio then uses the fallback, which rings her, so from the outside everything "works" but nothing is screened.
  - A bad or empty OpenAI key, or a retired model name (`gpt-4o-mini` reportedly shuts down 2027-01-14, about seven weeks away), shows up only as a caution on every call.
  - Nothing checks that `DB_PATH` is on the mounted volume. On an ephemeral disk, every deploy wipes all people and contacts.
- **Why it matters.** The family member cannot tell "protected" from "silently unprotected". That is the gap between a product and a demo.
- **Deliverable.**
  - `src/doctor.ts`: pure checks plus injected `fetch` and `control`, each returning `{ok, plain sentence, fix}`. The checks:
    - variable shapes;
    - PUBLIC_BASE_URL is https with no path, and matches the `Host` the dashboard was opened on;
    - the database directory is writable and is a mount point (`statSync(dir).dev !== statSync('/').dev`);
    - Twilio credentials work and the account is full, not trial (reuse `control.accountType`);
    - the OpenAI key works and each configured model exists (`GET {OPENAI_BASE_URL}/models/{id}`);
    - the ntfy server is reachable;
    - webhook signature failures since start-up (a counter).
  - `GET /api/doctor` (admin only) and a "Server check" card in Settings, plus a line on the home banner when something fails.
  - `scripts/doctor.ts` (`npm run doctor`, runs against `.env`) and the same checks after `deploy-fly.sh` finishes.
  - A one-line `console.warn` on signature failure: "Twilio signature check failed for /voice/incoming. Is PUBLIC_BASE_URL exactly the address Twilio calls?" (rate-limited).
  - `tests/doctor.test.ts` with mocked responses.
- **Effort.** M. **Needs:** none to build. The exact Twilio and OpenAI error shapes should be confirmed on a real account.

### 4. If the database is lost, her callers hear "This number is not set up yet. Goodbye." And there are no backups.
- **Evidence.** In `src/twilio.ts:42-46`, a call to a number with no matching person gets `sayAndHangup`. One Fly volume is the only copy of everyone's settings. The repo has no backup, export, restore or `snapshot_retention` anywhere (I searched every `.md` and the code). A lost or recreated volume, or a forgotten mount, means every unknown caller under route A, including the hospital, is hung up on. That breaks HANDOFF rule 9 by accident.
- **Why it matters.** It is a safety failure that a friend could cause in week two by "re-deploying fresh".
- **Deliverable.**
  - (a) Fail open: when no person matches the dialled number, return HTTP 503 instead of TwiML. Twilio then runs the number's fallback, which is set to ring her. That is unverified (fallback on any HTTP error) but it is the same path REAL-CALL-TEST step 5.2 already tests. Log it plainly. Add a test in `tests/twiml.test.ts` or `tests/call-flow.test.ts`.
  - (b) `GET /api/backup` (admin only, rate-limited) streams a consistent copy made with better-sqlite3's `db.backup()` to a temp file. Add a "Download a backup" button in Settings with a warning that the file holds transcripts.
  - (c) `fly.toml` `[mounts] snapshot_retention = 14` (syntax unverified; `fly launch` validates it).
  - (d) A README section "Backups and restore": the download, `fly volumes snapshots list`, restoring a snapshot to a new volume, and `fly ssh sftp` to put a file back (commands unverified).
- **Effort.** M. **Needs:** nothing to build. Snapshot cost and commands need checking on Fly's pages.

### 5. When the AI service breaks (no credit, bad key, retired model), every call looks like a doubtful caller, and nobody is told why
- **Evidence.** In `src/call-flow.ts:118-122` and `:148-151`, a screener or voice failure fails open with a caution: she hears "Careful. GuardLine is not sure about this caller" and the family gets a **high** push "call with a caution" (`src/alerts.ts`). An OpenAI prepaid balance running dry is the most likely week-two event. After it, every friend's call gets the scary caution, and the family is paged each time, with no hint that the cause is billing. The `decision_source` values `timeout`/`error` are already stored, so this is cheap to detect.
- **Why it matters.** A frightening false alarm on every call kills trust faster than a missed scam. It is also the first "it broke" moment a friend will have.
- **Deliverable.**
  - In `src/call-flow.ts` (or a small `src/service-health.ts`), count consecutive fail-opens whose source is `error` or `timeout`. At 3 in a row, send one push per 6 hours using a new alert kind `service_down` in `src/alerts.ts`: "GuardLine's screening service is not answering, so calls are ringing through with a caution. Check the OpenAI account's credit and key." Store the state in `meta`.
  - Add a red banner on the dashboard home from `GET /api/recipients/:rid/summary` (`service_problem_since`).
  - Optionally soften the whisper on a pure service failure. That copy needs a psychologist pass (rule 10).
  - Add tests in `tests/alerts.test.ts` and `tests/call-flow.test.ts`.
- **Effort.** S to M. **Needs:** nothing.

### 6. No CI on pull requests, and the headless checks do not run on a fresh clone
- **Evidence.**
  - The only workflow is `site.yml` (Pages). Nothing runs `npm test`, `typecheck`, the production `build` or the Dockerfile on a push or a PR. The Docker image has never been built anywhere, including in this session (no daemon).
  - `scripts/check-site.mjs` and `scripts/check-dashboard.mjs` `require('playwright')`, which resolves to `/opt/node-tools/node_modules/playwright` (a global in cloud sessions). It is not in `package.json`, so on Ryan's laptop or in CI these checks fail.
- **Why it matters.** For a portfolio piece and a base for new projects, a green check on every PR is the first thing a reviewer looks for. It would also have caught gap 1.
- **Deliverable.**
  - Add `playwright` pinned to `1.63.0` as a devDependency (or document `npm i --no-save playwright@1.63.0`), and add `"check:dashboard": "node scripts/check-dashboard.mjs"` to `package.json`.
  - Put the exact file below under "Needs Ryan" in `docs/DECISIONS.md` (we must not write `.github/workflows/`). Ryan saves it as **`.github/workflows/ci.yml`**:

```yaml
name: Tests
on:
  pull_request:
  push:
    branches: [main, finish, claude/finish]
  workflow_dispatch:
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
      - run: npm run build:site
      - name: Headless checks (demo site and dashboard)
        run: |
          npx --yes playwright@1.63.0 install --with-deps chromium
          node -e "require.resolve('playwright')" 2>/dev/null || npm install --no-save playwright@1.63.0
          node scripts/check-site.mjs
          node scripts/check-dashboard.mjs
  docker:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - run: docker build -t guardline .
      - name: Start the image on a root-owned data folder (like a fresh Fly volume) and check /health
        run: |
          sudo mkdir -p /tmp/gldata && sudo chown root:root /tmp/gldata && sudo chmod 755 /tmp/gldata
          docker run -d --name gl -p 8080:8080 -v /tmp/gldata:/data \
            -e ADMIN_SECRET=ci-secret-123456 -e PUBLIC_BASE_URL=https://ci.example \
            -e TWILIO_ACCOUNT_SID=ACci -e TWILIO_AUTH_TOKEN=ci -e OPENAI_API_KEY=ci guardline
          for i in $(seq 1 30); do curl -fs localhost:8080/health && exit 0; sleep 1; done
          docker logs gl; exit 1
```
- **Effort.** S. **Needs:** Ryan to add the workflow file. Everything else can be done here.

### 7. The portfolio surface is unfinished: no LICENSE, `main` still shows the hackathon README, no screenshots, and no link preview for the demo
- **Evidence.**
  - There is no `LICENSE` file, and `package.json` says `"license": "ISC"`. A public repo without a license cannot legally be reused, which works against "basing new projects off of" it, even for Ryan's own collaborators.
  - github.com/RyanFDing/NJX-hacks26 opens on `main`, whose README is the hackathon build. The finished README and every site link point at `blob/finish/...`.
  - The README has no screenshots. `check-dashboard.mjs [dir]` already writes them from fixtures.
  - `site/index.html` has no `og:`/Twitter tags, so the link the spec says is shared "from a group chat" shows no preview card.
  - `package.json` still has `"main": "index.js"` and an empty `author`.
- **Why it matters.** "Portfolio" is an explicit goal. Most people look for ten seconds, on the repo's front page or in a link preview.
- **Deliverable.**
  - `LICENSE` (MIT as the default, with a "For Ryan to review" line in DECISIONS).
  - `docs/img/*.png`: 3 or 4 screenshots of the dashboard and demo on sample data, light theme at phone width, each captioned "sample data" in the README.
  - `og:title`, `og:description` and `og:image` in `site/index.html` and `launch/deck/index.html`, with `site/og.png` (1200x630) rendered by Playwright from a small static card. Use an absolute URL `https://www.rding.dev/NJX-hacks26/og.png`.
  - Fix `package.json` `main` and `author`.
  - A ready PR from `finish` to `main` (the description written; opened, not merged), so the front page shows the product once Ryan merges.
- **Effort.** S to M. **Needs:** Ryan to choose the license and merge to `main`.

### 8. The public demo shows the call log but not the family's half of the product (dashboard and 9-step setup)
- **Evidence.** `site/` has sample calls and "Be the caller". The real family dashboard and the setup wizard in `public/` can only be seen after deploying with three paid accounts. `scripts/check-dashboard.mjs` already drives `public/` against fixtures, so the fixtures exist.
- **Why it matters.** In 30 seconds, a judge or a friend deciding whether to spend $20 a month wants to see "what do I actually click, and is it easy?" This is also the strongest evidence for G6 (setup a family member can finish).
- **Deliverable.**
  - `site/dashboard/`, built by `scripts/build-site.mjs`. It is a copy of `public/` plus `site/dashboard/sample-api.js`, which overrides `fetch` for `/api/*` from the existing fixtures (reuse them from `scripts/check-dashboard.mjs` or move them into `tests/fixtures/`).
  - A fixed banner: "Sample dashboard. Margaret is fictional; nothing here calls Twilio." Setup steps that would call Twilio show a sample result labelled as such (rule 8).
  - A "See the family dashboard" button on the demo home and in the deck's live-demo slide.
  - `check-site.mjs` loads it at 390 px and checks for console errors and the banner.
- **Effort.** M. **Needs:** nothing. The psychologist should look at the new banner wording (rule 10).

### 9. No upgrade path, no "is it really running?" check, and no plan for week-two operations
- **Evidence.**
  - The README has no "Updating" section. A friend does not know that `git pull && fly deploy` is safe, or that migrations run on start (`src/db.ts` `addColumn`).
  - `/health` returns `{"status":"ok"}` without touching the database and has no version, so you cannot confirm which build is live.
  - Nothing warns that a Twilio balance at zero stops **both** GuardLine and the Twilio-hosted fallback.
  - Nothing tells you when the server is down. The fallback rings her, but nobody knows screening stopped.
  - The logs start with dotenv's advert line (`◇ injected env (0) from .env // tip: ...`, seen locally).
- **Why it matters.** Week two is when a friend's install drifts. The product has to tell them it is healthy, and how to update it, without Ryan.
- **Deliverable.**
  - `/health` runs `SELECT 1` and returns `{status, version}`. The version comes from `GIT_SHA` (a build arg in `Dockerfile` that `deploy-fly.sh` passes) or from `package.json`.
  - A README section "Updating and keeping it healthy": update by re-running `npm run deploy:fly` or `git pull && fly deploy`; turn on Twilio auto-recharge; add a free uptime monitor on `/health` with ntfy or email (provider named, pricing unverified); point to the doctor.
  - A "Troubleshooting" table that maps symptoms to log lines. Most of these already exist in `docs/REAL-CALL-TEST.md`.
  - `dotenv.config({ quiet: true })` in `src/config.ts`.
  - Test: extend `tests/health.test.ts`.
- **Effort.** S. **Needs:** nothing.

### 10. Small inconsistencies across docs, deck and code (honesty and polish)
- **Evidence.**
  - README setup step 4 says "paste the shown fallback into a Twilio TwiML Bin". The dashboard now leads with a one-click button, "Make sure calls reach … if GuardLine stops working" (`public/app.js:902`), with the manual steps as a fallback.
  - The deck, slide 3 (`launch/deck/index.html:111`), says "Built for any phone with call forwarding, flip phones and landlines included", and the slide 4 table says "Flip phone or landline: Yes, via call forwarding". The README's honest-limits section says a flip phone or landline only gets screening for calls she lets ring out, unless she gets a new number. The deck overclaims (rule 8).
  - The two startup errors I triggered (`ADMIN_SECRET` too short, a missing DB directory) print raw stack traces. `main()` has no catch and reports one missing variable per run.
- **Why it matters.** A judge or friend who reads both the README and the deck finds the mismatch. Raw stack traces are the "scuffed" feel Ryan wants gone.
- **Deliverable.**
  - Fix README step 4.
  - Make deck slides 3 and 4 match the README ("Flip phone or landline: Calls she lets ring, or all calls on a new number"). This needs a psychologist or critic glance at the copy.
  - In `src/index.ts`, wrap `main()` so config and DB errors print one plain paragraph without a stack. In `src/config.ts`, list **all** missing variables at once. Extend `tests/config.test.ts`.
- **Effort.** S. **Needs:** nothing.

### 11. No guide to using this repo as a base for new projects
- **Evidence.** The reusable parts are good but undocumented as such:
  - signed cookie sessions, a shared sign-in rate limit and same-origin writes (`src/auth.ts`);
  - Twilio signature middleware;
  - the "every failure path ends in the good outcome" state machine (`src/call-flow.ts`);
  - one decision core compiled for both the server and a static demo (`src/core/`, `tsconfig.site.json`);
  - free Pages hosting for the demo (`site.yml`);
  - one always-on Fly machine with SQLite on a volume;
  - Playwright checks against fixtures;
  - the HANDOFF, psychologist and review process.

  Nothing tells the next project which files to copy and which are specific to GuardLine.
- **Why it matters.** "Basing new projects off of" is one of Ryan's four stated reasons.
- **Deliverable.** `docs/STARTER.md`, one page:
  - the architecture in 10 lines;
  - a table of the reusable modules (file, what it gives you, what to delete);
  - "to start a new project: copy these, rename these, delete `src/core/*` and `src/twilio.ts`";
  - how to add a column (the additive `addColumn` pattern) and a route (with auth);
  - the release loop (CI from gap 6, `deploy-fly.sh` from gap 2).

  Link it from the README. No code extraction or monorepo (see "Do not bother").
- **Effort.** S. **Needs:** nothing.

### 12. The deck's "it is live" slide still has no QR code
- **Evidence.** HANDOFF step 10 asks for "a link and QR code". `docs/DECISIONS.md` notes that the QR code was skipped because `npx` was refused, and slide 11 shows the URL in large type. The npm registry is reachable from this session.
- **Why it matters.** On stage, a QR code is the only way the room actually opens the demo within the 30-second window.
- **Deliverable.** Add the `qrcode` devDependency (pinned). A small `scripts/make-qr.mjs` writes `launch/deck/qr.svg` for `https://www.rding.dev/NJX-hacks26/` once. Commit the SVG, so the build has no runtime dependency, and put it in the deck. Check it in `check-site.mjs`: the image exists and is decodable, or at least present with alt text. If installing a package is refused again, leave it as it is.
- **Effort.** S. **Needs:** permission to install one dev package.

---

## Do not bother (now)

- **Postgres, Turso or LiteFS, or scaling past one machine.** One machine with SQLite is right for a friend group. The fail-open fallback covers downtime.
- **Litestream to S3/R2.** It needs a bucket account and a second process. The snapshot and download backup in gap 4 is enough for v1.
- **A PWA, web push or a native app to replace ntfy.** G9 rules it out, and ntfy works without an account.
- **Per-sibling accounts or the family group view.** The design note exists (`docs/next/FAMILY-GROUP-VIEW.md`). It is real work and not what blocks a friend today.
- **Rewriting `public/app.js` (1,166 lines) in React or another framework.** It passes the accessibility and QA reviews. A rewrite risks regressions for no user gain.
- **Extracting a generic framework, monorepo or npm package** "for future projects". A STARTER guide (gap 11) gives 90% of the value. An abstraction built from one example will be wrong.
- **A Prometheus or `/metrics` endpoint, JSON logging or OpenTelemetry.** Nobody will scrape it. The doctor plus an uptime ping covers it.
- **More red-team scenarios or prompt tuning without a real model.** The results stay in-sample. Wait for real calls (REAL-CALL-TEST).
- **Re-deriving prices or carrier codes from more search summaries.** Only opening the pages (Ryan) changes their status.
- **Changing the Studio-flow fallback definition or the Realtime event names blind.** Only a real call can tell which way is right.
- **Vercel, Netlify or Render for the server.** No always-on WebSocket without cold starts. The research already settled this.
- **A Windows PowerShell version of the deploy script.** Do it later if a friend asks; WSL works.

---

## Top 8, one line each

1. The Fly volume is likely root-owned while the image runs as `node`, so the first deploy crashes: add an entrypoint that fixes ownership and drops to `node`, plus a plain "cannot write database" message (S).
2. `scripts/deploy-fly.sh` / `npm run deploy:fly`: one command that creates the app and volume, generates the admin password, derives PUBLIC_BASE_URL, sets secrets, deploys and checks `/health`; re-runs are safe (M).
3. A doctor: `npm run doctor`, `GET /api/doctor` and a Settings "Server check" card (env shapes, PUBLIC_BASE_URL vs host, DB on a volume, Twilio full account, OpenAI key and models exist, ntfy), plus logging of the currently silent Twilio signature 403s (M).
4. Fail open on data loss: an unknown dialled number returns 503 so Twilio's fallback rings her instead of "Goodbye"; add a "Download a backup" button, `snapshot_retention` and restore steps (M).
5. Service-health alert: 3 fail-opens in a row from an error or timeout send one "screening service not answering, check OpenAI credit" push and show a dashboard banner, instead of a scary caution page on every call (S to M).
6. CI: the exact `.github/workflows/ci.yml` for Ryan (typecheck, tests, build, headless checks, Docker build and `/health` on a root-owned mount), and `playwright` pinned in devDependencies so the checks run on a fresh clone (S).
7. Portfolio surface: a LICENSE, a ready finish-to-main PR (the GitHub front page still shows the hackathon README), sample-data screenshots in the README, and og/link-preview tags with an og.png for the group-chat link (S to M).
8. Publish the real family dashboard and 9-step setup on Pages against the existing fixtures, under a "sample" banner, so friends and judges see the setup half of the product without deploying (M).
