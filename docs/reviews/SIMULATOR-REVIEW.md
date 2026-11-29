# Simulator review: security and correctness

Scope: `src/simulator.ts`, its mount in `src/index.ts`, `public/simulator/`, `tests/simulator.test.ts`.
I reviewed the working tree as of 17:17 PST on 2026-11-28. That tree already includes uncommitted PSYCH-REVIEW-SIMULATOR edits: provider error text is no longer shown, a call is dropped when it ends, and the sweep runs on every request. Line numbers refer to that tree. `npx vitest run tests/simulator.test.ts`: 15/15 pass.

Everything below was checked in the code. Two items were also reproduced with supertest, and they say so.

## BLOCKER

None found.

## MAJOR

**M1. The page is served while the simulator is off (the stated requirement fails).** `src/index.ts:112-118`
- Failure (reproduced): with `createApp()` and the simulator off, `GET /simulator/` returns 404, but `GET /%73imulator/`, `/%73imulator/index.html`, `/%73imulator/sim.js` and `/simulator%2Fsim.js` all return **200** with the page and the script. The 404 router matches the raw path, but `express.static` decodes it and finds `public/simulator/`. The API stays 404, so this is a requirement failure, not a spend risk. The test at `tests/simulator.test.ts:31-38` only tries the plain path.
- Smallest fix: move the page out of `public/` (for example to `simulator-public/`) and serve it only from the enabled branch: `router.use(express.static('simulator-public'))` in `createSimulatorRouter` after the `if (!s.enabled)` return. Add a test for the encoded paths.

**M2. The spend cap does not cover the configured model or the real token ceiling.** `src/simulator.ts:46-48`, `src/simulator.ts:235`, `src/screener.ts:52`, `src/config.ts:68`
- Failure: the cap counts a fixed $0.0005 per request, based on gpt-4o-mini prices with 150 output tokens. The real worst case on gpt-4o-mini is higher. The system prompt is about 3,900 characters and six 300-character caller turns add about 2,300 more, so roughly 1,550 input tokens. A caller can also ask the model to "explain at length" and use all `max_completion_tokens: 600`. That is about 0.00023 + 0.00036 = $0.0006 per request, so a "$1" day really costs about $1.20.
- Worse: `SCREENER_MODEL` is configurable (an Azure deployment, gpt-4o, a reasoning model), and the simulator always uses the gpt-4o-mini estimate. On gpt-4o ($2.50/$10 per 1M tokens), a worst-case request costs about $0.01, 20 times the estimate, so the "$1" cap allows about $20 a day.
- Smallest fix: compute the estimate from the worst case (prompt length plus `max_completion_tokens`). Refuse to enable the simulator, or require `SIMULATOR_COST_PER_SCREEN_USD` to be set explicitly, when `config.screenerModel !== 'gpt-4o-mini'`.

**M3. Once the cap is spent, the demo puts calls through that a real call would not.** `src/simulator.ts:238-241`, `src/core/simulate.ts:84-88`
- Failure: past the cap, `offlineJudge` returns `approve` at 0.86 for any caller who used 4 or more words and hit no keyword rule. The gates leave that as `forward` ("Her phone rings as usual"). For example, "Hi, it's your grandson, I'm in trouble and need help today, can you send money" reaches `forward` if it misses the keyword list. A live `CallFlow` (`src/call-flow.ts:131-139`) never forwards a call without a model decision; when the screener is unavailable it always gives `warn`.
- One actor can force this state for the rest of the UTC day. The global limit (`:346`, 200 calls an hour) times 4 screener requests per call, at $0.0005 each, spends the $1 cap in about 2.5 hours. That needs only about 20 addresses at the per-address limit of 10 calls an hour, and IPv6 is keyed per /64 (`src/auth.ts:132`), so a single /48 is plenty.
- The "keyword check" label softens this, but the outcome card still shows a scam ringing through cleanly.
- Smallest fix: in the offline branch, turn an offline `approve` into `hold_for_review` before the gates. Or simpler: when `meter.remaining() < costPerScreenUsd`, refuse `POST /calls` with "The practice line is closed for today."

## MINOR

**m1. A screener timeout is labelled `error`, and there is no hard timeout as in CallFlow.** `src/simulator.ts:237`, `:246-249`
- Failure: `CallFlow` wraps the screener in `withTimeout(SCREENER_TIMEOUT_MS + 500)` and labels timeouts `source: 'timeout'` (`src/call-flow.ts:125-137`). The simulator always uses `'error'` and relies only on the SDK timeout. If an injected or future `screen` hangs, `busy` stays true and the caller gets 409 "still being checked" until the 15-minute limit.
- Fix: reuse the same `withTimeout` (export it from `call-flow.ts`) and the `timedOut ? 'timeout' : 'error'` choice.

**m2. Limit counters are spent on requests that are then refused.** `src/simulator.ts:344-348`
- Failure: a request refused by the global limit or by `maxSessions` still counts against the address's hourly allowance. A request refused by `maxSessions` still counts against the global hourly allowance. Under load, real visitors use up their 10 calls an hour on 429s.
- Fix: check all three limits before counting any of them, or count only when the call is created.

**m3. The public demo hands out the screener's reasoning.** `src/simulator.ts:276-278`, `public/simulator/sim.js:59`
- Failure: every result returns the model's `reasoning`, `redFlags` and `gate` in the JSON. The page shows them for warn and block. Anyone can use this to tune a script against the production prompt: try a line, read why it was cautioned, reword, until the result is `forward`. The limits slow this down but do not stop it.
- Fix: return only `action`, `whisper`, the keyword-rule labels and `judge`, and leave out the model's free text and the `gate`.

**m4. Dead turn limit.** `src/simulator.ts:216`
- `callerTurns > MAX_CALLER_TURNS` can never be true. Round 1 runs on caller turn 3, and the gate at `src/core/decision.ts:211` ends the call by turn 6, after the third follow-up. Harmless. The real per-call limit of 4 screener requests comes from `MAX_FOLLOWUPS`, and no test pins it (see the test gaps). Either delete the branch or assert the limit.

**m5. Per-address limits depend on TRUST_PROXY being right for the host.** `src/index.ts:59`, `src/simulator.ts:330,344`
- On Fly.io, `fly.toml` sets `TRUST_PROXY=1`, so `req.ip` is the address Fly appended, which a client cannot fake. Verified that this setup is correct.
- With `TRUST_PROXY=1` on a host with no proxy in front, a client can set `X-Forwarded-For` freely and get unlimited per-address allowances. The global limits still cap the total.
- With TRUST_PROXY unset behind a proxy, every visitor shares one key, and the demo stops after 10 calls an hour in total.
- Fix: document this beside `SIMULATOR_ENABLED`, or have `doctor` warn about the simulator specifically.

**m6. Non-Latin text is never judged (shared with CallFlow, so not a divergence).** `src/simulator.ts:228`, `src/call-flow.ts:120`
- The `/\w/` check is ASCII-only. A caller who types only Cyrillic or CJK text gets "said nothing GuardLine could judge", which means a caution and is never a stop. The simulator mirrors the live call here. Noted only because the public demo makes it easy to find. A fix would go in both places (for example `/[\p{L}\p{N}]/u`).

## Checked and fine

- **Concurrency:** `busy` is set before the await (`:372-380`), so parallel says on one call get 409. `tryReserve` is synchronous and counts a request before sending it, so parallel calls cannot overrun the cap within one process.
- **Spend per call:** at most 4 screener requests (3 follow-ups). Emergency claims and wordless turns never spend.
- **Retries:** `maxRetries: 0` in `src/screener.ts`.
- **One meter per process:** this is documented, and `fly.toml` runs one machine. A restart resets the day's spend.
- **Memory:** sessions are capped at 300, swept on every request and deleted when they end. Each transcript is bounded (about 6 caller turns of 300 characters). The `Window` maps are capped at 10,000 entries. The body limit is 4 KB.
- **XSS:** `sim.js` uses only `textContent`. `className` comes from the server's fixed `action` value.
- **CSP:** no inline script, a same-origin `sim.js`, and no external fonts or `url()` in `sim.css`. Compatible with `default-src 'self'`.
- **Information leaks:** the error handler logs only `err.name`. Provider error text is no longer shown (`:246-249` in this tree; HEAD put `err.message` into `reasoning`, which could expose OpenAI quota or organization text).
- **Data:** no DB access in `simulator.ts`, and the test checks the `calls` table stays empty. `noteServiceFailure` and alerts are not touched.
- **Cross-site requests:** the Origin check refuses POSTs from other sites and `Origin: null`.
- **Gate context:** the same as CallFlow, except `preset`, which is undefined here and so behaves as `'clear'`, the default. The emergency path is identical. The disclosure is kept out of the transcript, as on a live call (`src/ws-handler.ts:202`).

## Test gaps

1. The page while off at encoded paths (M1).
2. The cap across several sessions: with a cap of N requests, request N+1 in another call uses the offline check. Also the cap running out in the middle of a call.
3. The per-call limit: a model that always asks a follow-up is called exactly 4 times, then the call ends with `max_rounds`.
4. Two parallel `say` requests on one call: one 409, one screener call.
5. A hanging screener (m1).
6. Offline mode never shows `forward` (M3).
7. Rate-limit keys with `trust proxy` on: a spoofed left-most `X-Forwarded-For` does not change the key.
8. Nothing the caller typed reaches `console.*`: spy on it during a call that fails.
9. A parity test that runs one transcript and screener stub through `SimSession` and `CallFlow` and compares outcome and source.
