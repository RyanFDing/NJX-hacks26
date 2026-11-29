# FAIL-OPEN-REVIEW-2

Final fail-open review of branch `finish` at 5c716d9. The rule under test: if anything breaks, is slow or is unsure, her phone still rings. Saved and emergency numbers always ring through.

I traced every path from an incoming call to her phone ringing. The changes made today are covered: the simulator (G3), shutdown and the Docker entrypoint (G4), the ws-handler and twilio.ts security fixes, and call-flow. The proofs are scratch tests in `/tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/fo2/fo2.test.ts`. They are not in the repo. All 6 pass, with no live Twilio or model calls. Labels:

- **P1–P6** are those scratch tests. "Verified" means a test proves the finding.
- **Traced** means I followed it by reading the code only.

Counts: 0 BLOCKER, 2 MAJOR, 7 MINOR

## MAJOR

### M1. Realtime failing after the session is set up leaves the caller in silence. The call can end as a hang-up and her phone never rings.
- **Where:** src/ws-handler.ts:197-236 (no `response_done` case; `error` is ignored once `sessionReady`) and src/realtime.ts:102 (`response.done` is mapped but nothing uses it).
- **Scenario:**
  1. `session.updated` arrives, so the 5-second fail-open timer is cleared.
  2. Every response then fails: `response.done` with `status: "failed"` (server_error, a Realtime rate limit, or credit running out mid-call), and/or an `error` event.
  3. The caller hears nothing after the disclosure.
  4. Nothing fails open until the 75-second call deadline (src/call-flow.ts:62). A caller who gives up first is saved as `hung_up`, and she is never rung.
  5. If transcription still works, the caller's "hello?"s count as turns. After 4 of them a round is judged on "hello? hello?". Any follow-up question is spoken through the same broken voice, so that is silence too.
- **Verified:** P6. Session ready, then every `response.create` gets a failed `response.done` plus an `error`. After 6 s there is no `updateCall` and no audio has gone to the caller. A `stop` from the caller is then saved as `hung_up`.
- **Smallest fix:**
  1. In ws-handler, handle `response_done`: when `event.response?.status === 'failed'`, call `current.onVoiceFailure(...)`.
  2. Once the session is ready, treat `error` events as voice failures too, except the known harmless cancel race (`response_cancel_not_active`).
  3. Optional watchdog: no audio delta within about 5 s of a `response.create` means fail open.

### M2. Calls that finish around a shutdown are put through with whisper and after-dial callbacks to the server that is going away.
- **Where:** src/call-flow.ts:200-213 (only `failOpenForShutdown` uses `bare`) and src/ws-handler.ts:258-263 (`onVoiceFailure` on a dropped stream uses the full TwiML). The fallback `<Dial>` at src/twilio.ts:182 also carries `/voice/after-dial`.
- **Scenario:**
  1. On a deploy (Fly stops the single machine; Azure deactivates the old revision before the new one is healthy), the host's proxy cuts the media WebSocket at or just before the stop signal.
  2. The bridge's `close` handler runs before `failOpenAll`. It calls `onVoiceFailure` → `finish()` and redirects the call with `<Number url=".../voice/whisper">` and `action=".../voice/after-dial"`.
  3. `failOpenForShutdown` then sees the flow as finished and skips it.
  4. Calls that finished normally in the roughly 18 s before the signal are in the same position.
  5. When she answers, Twilio fetches the whisper from a server that is not answering. If Twilio drops her leg or plays an error, she picks up to nothing and the call is lost.
  6. If she does not answer, after-dial fails. The caller hears Twilio's application error instead of the voice-message offer.
- **Verified that the TwiML points at the dying server:** P2. The socket is terminated, then shutdown runs. The one `updateCall` contains `/voice/whisper` and `/voice/after-dial`.
- **Traced, not verified:** what Twilio does when the `<Number url>` fetch fails. It is still open from FAIL-OPEN-REVIEW "Needs a real-call test" #4.
- **Smallest fix:** export `isClosing()` from ws-handler, and have `CallFlow.finish` use the `bare` TwiML whenever it is true. That covers `onVoiceFailure`, the busy path and normal finishes during shutdown. Then do the real-call test of a whisper URL that returns nothing.

## MINOR

### m1. A stream that opened before shutdown, but sends `start` after it begins, is fully screened and only rung when the process is force-killed.
- **Where:** src/ws-handler.ts:89 vs 151-182. `closing` is checked on connection, not on `start`.
- **Scenario:**
  1. The socket connects, then SIGTERM arrives, then the `start` message arrives (a gap of milliseconds).
  2. `failOpenAll` has already taken its list of calls, so this one is not in it.
  3. The call opens a Realtime session and is screened.
  4. Nothing puts it through. At `forceExitMs` (15 s) the process exits, and Twilio's fallback `<Dial>` rings her. Its after-dial callback goes to the dead server.
- **Verified:** P1. A voice session was opened during shutdown, `exit(1)` was forced, and `updateCall` was never called. The existing test at tests/ops.test.ts:110-125 notes that this guard is not proven.
- **Fix:** at the top of the `start` branch, `if (closing) { twilioWs.close(); return; }`. Twilio then runs the fallback `<Dial>` at once.

### m2. A database error on stream start crashes the process.
- **Where:** src/ws-handler.ts:154 (`getRecipient` is not wrapped) and src/log-hygiene.ts:64-70 (`logCrash` exits at once, without `failOpenAll`).
- **Scenario:**
  1. `SQLITE_IOERR` or `SQLITE_BUSY` is thrown inside the ws `message` listener, which becomes an `uncaughtException` and then `exit(1)`.
  2. Every call being screened drops to Twilio's fallback `<Dial>`. It still rings, but unchecked, and its after-dial goes to a restarting server.
  3. New calls go to the number's fallback URL until the host restarts the server.
- **Verified:** P3. The error escapes the handler synchronously. This is FAIL-OPEN-REVIEW m5, left over.
- **Fix:** wrap the `start` branch in try/catch and close the socket on error, so that one call gets the fallback `<Dial>` and nothing else is affected.

### m3. `/voice/whisper`, `/voice/consent` and `/voice/after-dial` answer 500 on a database error.
- **Where:** src/twilio.ts:194-235 and 272-291. The voice router has no error handler (src/index.ts:87-92).
- **Scenario:**
  - A failed whisper or consent fetch happens after she picks up. Its effect is unverified (see M2).
  - A 500 from after-dial replaces the voice-message offer with Twilio's application error.
- **Verified:** P4. All three return 500.
- **Fix:** add an error handler on the voice router: `empty()` for whisper and consent, and `blockWithVoicemail`/`sayAndHangup` for after-dial. Or wrap each `recipientFrom` call in try/catch.

### m4. The simulator spends the same OpenAI key, organisation rate limits and credit as her real calls.
- **Where:** src/index.ts:116-120 (`screen: deps.screen`) and src/simulator.ts:270-272.
- **Scenario:** docs/lanes/G3.md:34 says to turn the simulator on "on the deployed server".
  1. The daily cap allows 1,000 requests (about 2.5k tokens each), and they can all arrive within minutes. Twenty addresses, or twenty IPv6 /64s, each send 20 requests a minute.
  2. That is enough to push a tier-1 organisation past its per-minute token limit.
  3. Real calls' screener requests then get 429s. They still ring, with a caution, but none are checked. After 3 failures the family gets a "screening is not working … out of credit" push.
  4. Separately, $1 a day drains a small prepaid balance in days. After that every call is unchecked.
- **Not silence. Verified:** P5 proves the simulator calls the shared `deps.screen`. The rate-limit effect is traced.
- **Unaffected (traced):** `active` and the screening caps, `pending`, the `/voice` rate limiter, the database and `service-health`.
- **Fix:** add an optional `SIMULATOR_OPENAI_API_KEY` (a separate OpenAI project with its own limits), or a global per-minute cap on simulator model requests (for example 20 a minute).

### m5. The first round starts only when the voice model says "one moment".
- **Where:** src/call-flow.ts:80 and 99.
- **Scenario:** the model paraphrases step 4 ("Just a moment, please", "Thanks, hold on") and then stays silent as instructed. The round then starts only on the caller's 4th turn or at the 75 s deadline. A caller who waits quietly hears silence for up to 75 s.
- **Traced.**
- **Fix:** start the round a few seconds after the caller's 3rd turn whenever the receptionist's last line is not a question. Or match any of moment, hold on or wait.

### m6. A call handed back within 2 minutes of an unanswered setup or visibility call is hung up, instead of being offered a voice message.
- **Where:** src/twilio.ts:95 and src/setup-calls.ts:20-25.
- **Scenario:**
  1. The family places a visibility call while she is live, and she lets it ring out.
  2. Within 2 minutes a real call is put through to her, and her carrier hands it back from the GuardLine number.
  3. That call is hung up with no message offer.
- She was rung, so the top rule holds. The caller loses the message offer.
- **Traced.**
- **Fix:** match the setup call by its CallSid or timing (for example, only when no call was put through for her in the last 2 minutes), not by the GuardLine number alone.

### m7. Deploy gap on Fly: Twilio may wait for its webhook timeout before using the fallback.
- **Where:** fly.toml:29-33 (one machine) and the README fallback step.
- **Scenario:**
  1. While the only machine is being replaced, Fly's proxy may hold `/voice/incoming` instead of refusing it.
  2. Twilio waits up to its 15 s webhook timeout, so the caller hears ringing with no answer.
  3. Then the Studio fallback rings her.
- **Traced only:** Fly's proxy behaviour is not checked.
- **Fix:** test one call during `fly deploy`. If the wait is long, consider Twilio's connection-override fragment on the Voice URL (`#rt=`/`#ct=`), after checking Twilio's docs.

## Checked and fine (traced unless noted)
- **/voice/incoming:**
  - **Errors:** any throw falls back to the last-known numbers, or to a 503 that triggers the number's fallback (twilio.ts:53-65).
  - **Unknown person:** returns 503.
  - **Not live or declined:** rings her from the GuardLine number, and a handed-back call is ended.
  - **Saved and emergency numbers:** ring through. A failed contact lookup falls to screening, which still rings. An emergency number that fails STIR rings with a caution.
  - **Callback rule:** rings with a caution.
  - **Bad signature or rate limit:** answered 403/429, so Twilio uses the fallback.
- **Stream handshake and caps:**
  - Bad or old tokens (including after a restart) are closed, so Twilio runs the fallback `<Dial>`.
  - The per-address cap applies only to unsigned sockets, and Fly-Client-IP or the last X-Forwarded-For hop is used.
  - Over `maxScreenings` or the per-person cap, the call is put through with a caution and never refused.
- **Realtime before ready:** fails open within 5 s, on a handshake timeout, an error, a close or a transcription failure.
- **Screener:** an 8.5 s hard timeout. Any error or empty transcript fails open with a caution.
- **Twilio redirect:**
  - The client timeout is 6 s.
  - On failure the stream is dropped, so Twilio runs the fallback `<Dial>`.
  - Error 21220 or an ended stream is saved as a hang-up.
- **After-dial:** a hand-back caught by `recentUnansweredSaved` gets a voice-message offer. `markAnswered` and `appendCallNote` are wrapped.
- **Shutdown happy path:**
  - The behaviour is proven in tests/ops.test.ts: bare `<Dial>`, recorded, exit 0, and a forced exit 1 when sockets stay open.
  - The force-exit timer (15 s) is below Fly's kill_timeout (20 s) and Azure's grace period (20 s).
  - A `failOpenAll` budget (5 s) shorter than the Twilio timeout (6 s) is harmless, because `await closed` still waits for the socket.
- **Docker:** the entrypoint `exec`s setpriv, which `exec`s node, so node is PID 1 with its own SIGINT and SIGTERM handlers. A failed chown does not stop start-up. A rejected `.restore` file does not stop start-up.
- **Setup call:** it is only placed from the dashboard. Her answer clears the hand-back guard, and a hand-back of a setup call she did not answer is ended.
