# Simulator review 2: fresh review and fix verification

Scope: `src/simulator.ts`, its mount in `src/index.ts:114-119`, `public/simulator/` (index.html, sim.js, sim.css), `tests/simulator.test.ts`.
I reviewed HEAD `de3159e` (2026-11-28, about 17:25 PST). That commit landed while I was reviewing and changed a few strings and `prefill()` in `sim.js`. All line numbers refer to it. `npx vitest run tests/simulator.test.ts`: 34/34 pass.

How I checked: tsx probes against `createSimulatorRouter` and `SimSession` (supertest, and raw `http` for absolute-form request lines). I also used Playwright (Chromium, 390x844) against a throwaway server on port 3955. That server used the real router and `public/` with a stub screener that delays 600 ms, asks one follow-up, then approves. Every finding below was reproduced, except two that were confirmed only by reading the code; those say so.

## Earlier findings: do the fixes hold?

| Item | Holds? | What I tried |
|---|---|---|
| M1 page served while off | **Holds** | With the simulator off and `express.static('public')` behind it, all of these return 404: `/simulator/`, `/%73imulator/`, `/SIMULATOR/`, `//simulator/`, `/./simulator/sim.js`, `/x/..%2fsimulator/sim.js`, `/%2e/simulator/sim.js`, `/a/%2e%2e/simulator/sim.js`, `/simulator%2fsim.js`, `/simulator%5csim.js`, `/%2573imulator/` (double-encoded), `/%2fsimulator/sim.js`, `/simulator;/sim.js`, `/simulator%00/`, `/simulator//sim.js`, `/simulator%20/sim.js`, a query string, and the absolute-form request lines `GET http://x/simulator/sim.js` and `GET http://x/%73imulator/sim.js`. Express 5's `req.path` and serve-static both use `parseurl`, so they see the same path. |
| M2 cost estimate vs model | **Holds when the cost is unset; a bad value gets past it** | See MINOR N2. |
| M3 offline never forwards | **Holds** | Spend cap 0, with the bail, tech, pharmacy and Sam scripts: every outcome is `warn`/`screener`/`offline`. `applyGates` (`src/core/decision.ts:219`) only returns `forward` from `approve`, and offline `approve` is rewritten to `hold_for_review` before the gates (`src/simulator.ts:274-276`). |
| m1 hard timeout | **Holds** | A screener that resolves, or rejects, 100 ms after a 20 ms timeout ends as `warn`, source `timeout`, judge `none`, with one request counted. The late settle raises no unhandled rejection. `busy` is cleared in `finally` (`:426-428`). |
| m2 refused calls count | **Holds** | `/calls` checks all three limits before counting any (`:388-394`); the m2 test covers it. A refused `/calls` still counts once toward the per-minute limit (`:375`). That is the documented intent ("all simulator API routes"). |

## BLOCKER

None found.

## MAJOR

None found.

## MINOR

**N1. When a call ends, the result is off screen on a phone, and a screen reader never hears it.** `public/simulator/sim.js:80`, `:89`, `:144-147`; `index.html:37`
- Failure (reproduced at 390x844): a pharmacy call ends with "Her phone rings as usual." `#result` stays below the fold (top at 1247 px, viewport 844 px). The visitor sees "Call again" and the sample-caller chips, not the outcome. There are two causes. `showResult()` calls `scrollIntoView` before `end()` un-hides `#scripts`, which pushes `#result` down by about 900 px. Then `startBtn.focus()` scrolls back to the button. With `preventScroll` alone the top is still at 903 px. `#result` also has no live region and gets no focus, so a screen-reader user hears only the last receptionist line (from the `#log` live region) and never "Her phone does not ring" or the family view.
- Smallest fix: in the `done` branch, call `end()` before `showResult()`, and use `startBtn.focus({ preventScroll: true })` in `end()`. That order put the result top at 159 px in the same run. For screen readers, give `#result-title` `tabindex="-1"` and focus it instead of the button after a finished call.

**N2. A non-default model gets past the M2 guard when the cost value is not a valid number.** `src/simulator.ts:47`, `:51`
- Failure (reproduced): `SIMULATOR_ENABLED=1 SCREENER_MODEL=gpt-4o` with `SIMULATOR_COST_PER_SCREEN_USD` set to `0`, `abc`, `$0.01` or `" "` gives `enabled: true, costPerScreenUsd: 0.001`. The guard only checks that the variable is set, while `positive()` silently falls back to the gpt-4o-mini default. The cap is then wrong by up to 20x, which is the original M2 problem. A `$` typo or a "0 for now" is enough.
- Smallest fix: in the guard, test the parsed value instead: `!(Number(env.SIMULATOR_COST_PER_SCREEN_USD) > 0)`, and warn and leave the simulator off when it fails.

**N3. Double-clicking a sample-caller chip starts two calls.** `public/simulator/sim.js:101-104`, `:112-114`
- Failure (reproduced): `dblclick` on "A grandson who needs bail" sends two `POST /calls`. The log shows the disclosure and "Who are you calling for?" twice, and one session is orphaned: it holds memory for up to 15 minutes and uses one of the visitor's 10 calls an hour. Clicking one chip and then another before the first reply arrives does the same. `startBtn.disabled` guards only the "Call Margaret" button. The chips stay enabled while the request is in flight.
- Smallest fix: keep a `starting` flag (or disable every `.sim-chip`) in `startCall()`, return early when it is set, and clear it in the final `.then`.

**N4. A refused "Call again" erases the previous result.** `public/simulator/sim.js:115-116`
- Failure (reproduced, per-address limit set to 1): finish a call, so the result and an 11-line log are on screen, then press "Call again". The 429 shows "That is the limit for practice calls...", but the log is now empty and `#result` is hidden. The outcome the visitor just got is gone, and they cannot start another call to see it again.
- Smallest fix: move `log.textContent = ''` and `$('result').hidden = true` into the success handler of `post('calls')`.

**N5. The status label says "AI limit used up" while one model request is still left.** `src/simulator.ts:132` vs `:138`, `:381`, `:398`
- Failure (reproduced): with the default cap $1 and cost $0.001, after 999 reservations `remaining()` is `0.000999999999999` (floating-point drift). That is less than the cost, so `/calls` returns `judge: 'offline'` and the page says "Today's AI limit is used up, so a simpler keyword check is judging". But `tryReserve` (which allows 1e-12 of slack) still allows the 1000th request, and the result then says "Judged by the screening AI." The same happens with cap 0.3/cost 0.1, 0.7/0.1 and 0.03/0.01. Spend itself is correct: exactly `floor(cap/cost)` requests in every case I tried.
- Smallest fix: add `canReserve(now)` to `SpendMeter`, using the same test as `tryReserve` (`spent + cost <= cap + 1e-12`), and use it at `:381` and `:398`.

**N6. An abandoned call can stay in memory well past the stated 15 minutes.** `src/simulator.ts:357-360`, `:370`; `public/simulator/index.html:12`
- Failure (checked in the code, not timed): `sweep()` runs only inside the API middleware, and there is no timer. If a visitor closes the tab mid-call and no one else uses the simulator, that transcript stays in the `sessions` map until the next simulator request. On a quiet day that can be hours. The page promises it is "kept in memory only until the practice call ends (at most 15 minutes)".
- Smallest fix: `setInterval(sweep, 60_000).unref()` in the enabled branch of `createSimulatorRouter`.

## Checked and fine

- Pressing Enter twice quickly sends one `/say`: the input and button are disabled synchronously, and the server's `busy` flag answers 409 to a parallel second line.
- "Call again" state: `pickScript(null)` resets the script, the step and `aria-pressed`, and the input starts empty.
- Chips cannot be clicked mid-call: `#scripts` is hidden while a call is open. The `if (callId)` branch at `sim.js:103` is unreachable, which is harmless.
- At 390 px: no horizontal scroll (`scrollWidth` 390) at load or after a finished call.
- XSS: server text is set only with `textContent`.
- `maxRetries: 0` in `src/screener.ts:30`, so one reservation is one provider request.
- Offline mode never returned `block` for the sample scams in my probes, so it is not stricter than a live call without the model.
