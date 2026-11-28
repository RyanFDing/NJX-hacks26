# Using this repo as a base for a new project

GuardLine is a small, finished stack: a TypeScript Express server, a WebSocket bridge to a voice model, SQLite, a vanilla dashboard, a static demo site, and a one-command Fly deploy. This page says which parts to copy and which to delete.

## The layers

| Layer | Files | What it gives you |
| --- | --- | --- |
| Pure logic ("core") | `src/core/*` (`decision.ts`, `rules.ts`, `names.ts`, `lines.ts`, `prompt.ts`, `simulate.ts`, `scenarios.ts`, `types.ts`) | No I/O, no Node APIs. Compiled twice: with the server, and by `tsconfig.site.json` into `site/core/` so the static demo runs the same decisions in the browser. |
| Orchestration | `src/call-flow.ts` (with `src/call-control.ts`, `src/pending.ts`) | A transport-free state machine. Everything it needs (screener, alerts, call control, clock) is injected via `FlowDeps`, so tests run it with fakes. |
| Voice bridge | `src/ws-handler.ts`, `src/realtime.ts` | Twilio Media Streams to the OpenAI Realtime API and back. Models, URLs and the API version come from env (`src/config.ts`). |
| Telephony webhooks | `src/twilio.ts`, `src/twiml.ts` | Voice webhooks and TwiML builders. Every route sits behind the signature check. |
| Dashboard API | `src/api.ts`, `src/auth.ts`, `src/db.ts` | Signed-cookie sessions, a shared sign-in rate limit, same-origin writes, admin vs family roles, per-person ("tenant") scoping on every route, SQLite with additive migrations (`addColumn` in `db.ts`). Routes are listed in `docs/API.md`. |
| Other server bits | `src/screener.ts`, `src/alerts.ts`, `src/retention.ts`, `src/forwarding-codes.ts`, `src/phone.ts`, `src/index.ts` | The second-model screener, push alerts, data retention, carrier codes, number handling, app wiring and `/health`. |
| Dashboard UI | `public/` (`index.html`, `app.js`, `style.css`) | Vanilla JS, no build step, large type, served by Express. |
| Static demo | `site/`, `scripts/build-site.mjs`, `.github/workflows/site.yml` | Free GitHub Pages hosting; sample data only. |
| Launch kit | `launch/` (deck, `DEMO.md`, `VERDICT.md`, `QA.md`) | Pitch deck and scripts, published under `site/launch/`. |
| Deploy | `Dockerfile`, `fly.toml`, `scripts/deploy-fly.sh`, `docs/DEPLOY.md` | One always-on Fly machine, SQLite on a volume, re-runnable deploy. |

## Patterns worth copying

- **Fail-open orchestration.** Every error, timeout or doubt ends in the safe outcome (`failOpen` in `src/core/decision.ts`; deadlines `CALL_DEADLINE_MS`, `SCREENER_TIMEOUT_MS`). Pick your product's safe outcome first and make every catch path land on it.
- **Signed webhooks.** `twilioSignature` in `src/auth.ts` validates each request against `PUBLIC_BASE_URL`, and logs a plain hint when it fails. Copy it for any provider that signs callbacks.
- **One-time stream tokens.** `src/pending.ts`: the webhook mints a token that travels in the stream parameters, and the WebSocket must present it once, so a stranger cannot open a stream.
- **"Model proposes, code decides."** The model returns a suggestion; `applyGates` and `scanRedFlags` (`src/core/`) make the final call with plain rules (emergency and whitelisted numbers always pass). Models never get the last word on anything that matters.
- **Fixtures-driven headless UI checks.** `scripts/check-dashboard.mjs` and `scripts/check-site.mjs` drive Playwright against fixture API answers that follow `docs/API.md`, at phone width, failing on console errors and horizontal overflow.
- **Psychologist reviews.** `.claude/agents/psychologist.md` reviews every user-facing flow and line before it ships; findings are in `docs/PSYCH-RESEARCH.md` and `docs/reviews/`.
- **Decision records.** `HANDOFF.md`, `docs/SPEC.md`, `docs/DECISIONS.md`: write down a default instead of waiting for an answer.

## Renaming and stripping GuardLine-specific parts

1. Copy the repo, remove `.git`, `git init`. Search and replace `GuardLine` / `guardline` (package name, `fly.toml` app and the `guardline_data` volume name, `Dockerfile`, `scripts/deploy-fly.sh`, `docs/DEPLOY.md`, cookie names in `src/auth.ts`, page titles in `public/` and `site/`).
2. Delete what is GuardLine-only: `src/core/*` (keep the shape, replace with your logic), `src/twilio.ts`, `src/twiml.ts`, `src/realtime.ts`, `src/ws-handler.ts`, `src/screener.ts`, `src/call-flow.ts`, `src/call-control.ts`, `src/pending.ts`, `src/forwarding-codes.ts`, `src/phone.ts`, the related tests, `launch/`, `site/launch/`, `scripts/seed-demo.ts`, `scripts/redteam-report.ts`, `tests/fixtures/redteam.ts`, `docs/` pages about calls, costs, legal and the psychologist research (rewrite your own).
3. Keep and adapt: `src/auth.ts`, `src/db.ts` (replace the tables, keep `addColumn`), `src/api.ts`, `src/config.ts`, `src/index.ts`, `public/`, the Docker and Fly files, the CI workflow, the check scripts.
4. Add a column: call `addColumn(db, 'table', 'name TYPE')` in the migration block of `src/db.ts`; it is a no-op if the column exists. Add a route: register it in `src/api.ts` behind the session middleware, use `requireAdmin` for admin-only, and scope by the person in the URL (`canAccess`).
5. Update `.env.example` and the required variables in `src/config.ts`, and the data fixtures the check scripts use.

## Commands

```bash
npm install
npm run typecheck               # tsc --noEmit
npm test                        # vitest run: no live calls to Twilio or a model
npm run build                   # server build into dist/
npm run build:site              # compile src/core into site/core and build the static site
npm run check:site              # build the site and run the headless check
node scripts/check-dashboard.mjs [screenshot-dir]   # headless dashboard check (needs Playwright + Chromium)
npm run seed:demo               # fake calls for a local dashboard
npm run dev                     # run the server locally
npm run deploy:fly              # deploy or upgrade on Fly.io (see docs/DEPLOY.md)
```
