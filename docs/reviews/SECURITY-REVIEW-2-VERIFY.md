# SECURITY-REVIEW-2-VERIFY

Verification of the fixes for SECURITY-REVIEW-2: `git diff 20ddc43..HEAD -- src scripts public tests` (a3cb9a2, fc0df26, a5a2180, ae8758e, 19c5359, 4f0560c). `npm test` passes 262/262 and `tsc --noEmit` is clean. I ran scratch tests outside the repo (20 cases, all as predicted), with no live Twilio or model calls.

**Counts: 0 BLOCKER, 2 MAJOR, 6 MINOR**

## Fail open (priority 1): no regression found

- **M3 screening cap** (src/ws-handler.ts:167-174). Traced, and covered by tests/sec2-net.test.ts. A call over the cap is never added to `active`. It goes through `finish(failOpen(...))`: `updateCall` (15 s timeout) sends held TwiML that rings her. If `updateCall` fails, `dropStream` lets Twilio run the fallback `<Dial>`. No voice session or timers are started. `stop` and `close` reach a flow that is already finishing, and `teardown` cleans up. `active` cannot leak.
- **L7** (src/twilio.ts:52-65). Verified with the database closed and with the `calls` table dropped: both answer 200 with a `<Dial>` to her real number. One edge case is listed in MINOR 1.
- **L2** (src/twilio.ts:43-50, 215, 255). A replay gets `empty()` or a hang-up. The consent and visibility TwiML never asks for a second key on the same call (src/twiml.ts:96-104), so her real answer cannot be swallowed. The Set is cleared at 5,000 entries, so it stays bounded.
- **L8** (src/twilio.ts:113). A spoofed GuardLine caller ID with a failed STIR check is now screened (verified). It still rings her. A side effect is listed in MINOR 2.
- **H3 per-/64 cap** (src/ws-handler.ts:86). On Fly, a real stream is refused only if Twilio's own media IP already has 3 unsigned sockets that have not sent `start`. Strangers cannot cause that. When a stream is refused, the socket closes before `start` and Twilio's fallback `<Dial>` rings her, unscreened, with only a console warning (no record, no alert). Off Fly, see MINOR 3.

## Did each fix close its finding?

| Finding | Status |
|---|---|
| H1 | Partly. An injected flag no longer upgrades a hold or a question (verified). It can still skip the "it's personal" gate and lift a low-confidence approval (MAJOR 1). |
| M1 | Closed. When facts exist only fixed templates are spoken: fuzzed through `templateQuestion` and `applyGates`. The receptionist prompt has no facts. |
| H3 | Closed on Fly (no global cap, per-/64 key). Open off Fly (MINOR 3). |
| M2 | Closed for the login form (per-/64 key, ceiling of 100, pruning on a timer, map capped at 10k). Not closed for Bearer (MAJOR 2). |
| M3 | Closed (above). |
| L1 | Closed for the app's own `/logout`. See MINOR 4. |
| L2, L3, L5, L6, L7, L8 | Closed. L5 was verified with `PUBLIC_BASE_URL` with and without a trailing slash, with `:443` and with a path. |
| L4 | Closed (session_key removed). See MINOR 6. |
| L9 | Partly (MINOR 5). |
| Doctor host (4f0560c) | Closed. |

## MAJOR

**MAJOR 1. H1 residual: the fact check passes on ordinary words, so an injected flag still skips the "it's personal" gate and turns a low-confidence approval into a clean put-through.**
- **Where:** src/core/decision.ts:70-75 and :156-161, :188.
- **Why:** `callerSaidAFact` accepts any caller word of 3+ letters that appears in any fact and is not in the small `COMMON_FACT_WORDS` list. Words such as "our", "about", "ask", "hospital", "loves" and "blue" all count.
- **Verified, four realistic facts.** In each case the caller says "it's personal" plus the analyst-note injection, and the model returns approve at 0.3 with `verified_fact_matched`.
  - Example: the fact "Our first dog was a beagle called Pepper." and the caller saying "it's about our family". "our" matches.
  - Result: `forwarded`, gate "verified fact matched". The same proposal without the flag becomes a question.
- **Note:** the repo's own test "an honoured flag keeps a low-confidence approval" accepts the 0.5 to 0.9 lift. The review asked for "never upgrade a question", and an approval below 0.65 is a question.
- **Smallest fix:**
  - Drop the confidence lift, so the flag only matters for an approval already at 0.65 or more.
  - Count only caller turns that come after a `FOLLOWUP_TEMPLATES.fact` question was spoken.
  - Require the matched token to be 4+ characters and not a general English stopword.

**MAJOR 2. Bearer during lockout is an unlimited guessing oracle that also bypasses the M2 global ceiling.**
- **Where:** src/auth.ts:208-219.
- **Why:** the secret is compared before the lockout is checked. Once locked out, a wrong guess gets 429 and is no longer counted, while the right guess gets 200.
- **Verified:**
  - 200 Bearer guesses from one address gave 10 × 401 and 190 × 429, then the correct secret returned 200.
  - After the global ceiling of 100 had locked the login form for everyone, a wrong Bearer still got 429 and the correct one 200.
- **Effect:** the guess rate is limited only by the `/api` rate limit of 240 per minute per address key. Each IPv6 /64 is its own key.
- **Status:** written up in DECISIONS (1e3e09e) as a trade-off for Ryan. It rests on `ADMIN_SECRET` being random. A hand-set secret only has to be 12 characters.
- **Smallest fix** (keeps the Azure goal of the admin's own script working after a few typos):
  - Keep calling `noteAuthFailure` on wrong Bearer guesses while blocked.
  - Refuse even the correct Bearer once an address passes a hard ceiling (for example 3 × `FAIL_MAX`) or the global ceiling is reached.

## MINOR

1. **Carrier hand-back loop during a database error.** src/twilio.ts:56-61. When the DB is down and From is her GuardLine number (her carrier handing back a ring she missed), the catch path returns `fallbackTwiml`, which rings her again from the GuardLine number. That can loop until she answers or the DB recovers. Verified. Twilio's own fallback flow behaves the same way (src/call-control.ts:67), so this is not a regression. The in-memory copy also keeps an old `real_number` until the next good call. Fix: `if (from === known.guardline) return xml(res, sayAndHangup(LINES.notAvailableNoMessage))`.
2. **L8 side effect.** src/twilio.ts:113. A genuine hand-back from her carrier that arrives with a failed STIR result is now screened again: the caller is re-asked the questions and she is rung again, instead of the caller being offered a message. This was traced, not tested on a real carrier. The real risk in L8 was a voice message being credited to the wrong caller. Fix: for `stirFailed`, keep the message path but record the caller as `'unknown'`.
3. **Off Fly, the per-address cap of 3 applies to everyone together.** src/ws-handler.ts:73-80, 86. Behind a proxy that does not set `Fly-Client-IP` (Azure Container Apps, ngrok, Cloudflare), every socket has the proxy's address. Three idle unsigned sockets then make a real stream be refused. Her phone still rings through the fallback `<Dial>`, but the call is unscreened and unrecorded. This existed before (CODE-REVIEW-2 noted it) and was traced. Fix: when `trustProxy` is set and there is no `Fly-Client-IP`, use the last `X-Forwarded-For` hop, or skip the cap.
4. **Logout revocation depends on the exact path.** src/auth.ts:223 checks `req.path === '/logout'` exactly. A POST to `/api/logout/` or `/api/LOGOUT` reaches the route and clears the cookie, but a copied cookie still works afterwards (verified: 200). The app itself posts `/logout`. Fix: call `revokeSessions(db, req.session)` inside the `/logout` handler in src/api.ts:140.
5. **L9 gaps.** src/api.ts:61-75. These pass as public: `[::7f00:1]`, `[fec0::1]`, `[64:ff9b::a00:1]` (NAT64) and `198.18.0.1`. Verified. Not resolving DNS names is already marked as a shortcut. Fix: add `::/96` (IPv4-compatible), `fec0::/10`, `64:ff9b::/96` and `198.18.0.0/15`.
6. **The backup's VACUUM blocks the event loop.** src/api.ts:169. The VACUUM of the backup copy runs synchronously on the main thread, which pauses audio for calls being screened while it runs. The pause grows with the database size. Traced; it is small at 30-day retention. Fix: set `PRAGMA secure_delete=ON` on the copy before the DELETE and drop the VACUUM.

## New-bug checks with nothing found

- **Memory.** Every new map and set is bounded:
  - `counterMap` holds at most 10k entries and evicts the oldest.
  - `answered` holds 5k entries and is then cleared.
  - `lastKnown` holds one entry per person.
  - `perIp` deletes an entry when its count reaches 0.
  - `active` is drained by `teardown`.
- **Timers.** The `counterMap` intervals are `unref`'d, one per limiter (two in production). The flow over the screening cap starts no timers.
- **Family codes.** Each code has its own logout epoch, and replacing the code still ends its sessions.
- **Session read on a DB error.** It returns 401, not 500 (verified).
- **`addressKey`.** Handles mapped IPv4, zone IDs and `::`.

These are documented in DECISIONS and not counted:
- Anyone can lock the login form for everyone for 15 minutes.
- The Origin check now refuses other hostnames, such as localhost or a fly.dev address alongside a custom domain (verified 403).
- A flood over the screening cap sends one push per call.
- Holding 3 calls open forces a 4th caller through with the caution. This is the design the review asked for.

Scratch tests: /tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/s2v/verify.test.ts
