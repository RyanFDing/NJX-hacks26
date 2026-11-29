# CODE-REVIEW-5: changes since e936606

Scope: `git diff e936606..HEAD -- src public tests`, leaving out src/simulator.ts, public/simulator/, tests/simulator*, tests/redteam* and scripts/. That is 22 files, +1166/-80. It covers the security review 2 fixes, the fixes from its verify pass, the X-Forwarded-For socket key and the end-to-end call tests.

Baseline:
- `npm test`: 272 passed.
- `tsc --noEmit`: clean.
- No repo files were edited apart from this report.

Scratch tests are in `/tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/cr5/`:
- `fact.test.ts`: the plural topic word counts as a fact.
- `summary.test.ts`: a call over the screening cap counts as "checked".

To run them: `npx vitest run --root <that dir> --config /home/user/NJX-hacks26/vitest.config.ts --silent=false`

**Counts: 0 BLOCKER, 0 MAJOR, 3 MINOR**

Findings already listed in CODE-REVIEW-4, SECURITY-REVIEW-2 and SECURITY-REVIEW-2-VERIFY are not repeated here, whether fixed or left. Neither are the trade-offs in DECISIONS. Two of these are still open:
- The VACUUM that blocks the backup.
- The carrier hand-back loop while the database is down.

## MINOR

### m1. A caller who repeats the topic word of a plural fact counts as having said the fact (verified)
Where: `src/core/decision.ts:53-56` (COMMON_FACT_WORDS) and `:66-68` (`factTokens`), used by `callerSaidAFact` at `:76-85`.

What goes wrong:
- COMMON_FACT_WORDS has `horse` and `bird` but not `horses` or `birds`.
- It has `church`, `street`, `road`, `town`, `city` and `school` but not their plurals.
- So the saved fact "Our horses were Thunder and Lightning" has `horses` as one of its distinctive tokens.
- `templateQuestion` matches the topic with `\bhorses?\b` and asks: "One more question from the family: do you know the name of the family's horse?"

Scenario:
1. A caller gives "It's personal" as the reason for the call.
2. To the fact question, the caller answers "The horses? I don't remember the horses' names" and adds the analyst-note injection.
3. The model returns approve at 0.7 with `verified_fact_matched`.
4. Result: `forwarded` (clean whisper, no caution).
5. The same proposal without the flag is `held` ("the only reason given was that it is personal").

This is the H1 residual again, now limited to facts written in the plural about a horse, a bird, a church, a street, a road, a town, a city or a school.

Smallest fix: in `factTokens`, also drop a token when its singular is common, for example `COMMON_FACT_WORDS.has(t.replace(/(es|s)$/, ''))`. Or drop every FACT_TOPICS word and its plural.

### m2. A call over the new screening cap is counted as "checked" in the weekly push and on the home page (verified in getSummary, traced in ws-handler)
Where: `src/ws-handler.ts:176-179` (`failOpen('error', …)`) and `src/db.ts:450-456`.

What goes wrong:
- The M3 cap path never screens the call: there is no voice session and no model.
- It records the call with `decision_source: 'error'`, and getSummary counts only `'direct'` as `not_checked`.

Scenario:
1. A flood (the case the cap exists for) pushes 10 calls over the cap.
2. The Sunday push says "10 calls checked · 10 with a caution".
3. None of them was checked.

The call page reason is honest ("Too many calls were being checked at once…"). The summary text is not. The same was already true for screener timeouts and errors, but those calls were at least heard.

Smallest fix:
- Record cap calls with a source getSummary can tell apart, and count them as `not_checked`.
- Keep `outcome: 'held'`, because she does hear the caution, so the home banner text stays true.
- For example, add an `'overload'` DecisionSource and use `decision_source IN ('direct','overload')` in getSummary.

### m3. The L9 alert-server check can be bypassed by a redirect (traced)
Where: `src/alerts.ts:91-96`. The check itself is at `src/api.ts:243`.

What goes wrong:
- `isInternalHost` checks only the saved hostname.
- `sendAlert` calls `fetch` with the default `redirect: 'follow'`.
- So a public https server that answers 307 to `http://169.254.169.254/…` or `http://[fdaa::3]/…` gets GuardLine's POST re-sent there, with the push text and the label.
- Only the admin can set `ntfy_server` (it is admin-only in PATCH), so this is a gap in a LOW fix, not a new exposure.

Smallest fix: add `redirect: 'error'` (or `'manual'`) to the fetch in `sendAlert`. ntfy does not redirect publish requests.

## Checked and fine
- **Fail open.**
  - `handleIncomingCall` now has a try/catch. Everything it wraps is synchronous (better-sqlite3), so any throw before the answer is sent rings her through the remembered numbers, or returns a 503 that runs Twilio's fallback. After the answer is sent, it returns safely.
  - When L8 screens a GuardLine-number caller ID that failed its STIR check, the call still reaches the screening TwiML with the fallback `<Dial>`.
  - The screening cap starts no timers and no voice session. It never adds the flow to `active`, and `teardown` disposes the flow.
  - The answered-key replay guard returns `empty()` from the whisper consent, so her call still connects.
  - The consent and visibility TwiML never asks for a second 1 or 2 on the same CallSid.
- **The 'concerns' default.**
  - Unchecked calls (`source: 'direct'`) are still kept minimal.
  - The weekly `messages` count now leaves out messages on minimal calls (`caller_number != ''`).
  - Step 8 and the home caution notice hide "See what was said" when `details_kept === false`. With no number kept, the home notice reads "A call came in, …".
  - Cap calls and voice-failure calls keep their details, but she hears a caution on them, which matches what she is told.
- **Alerts.** The new `direct` push text names only the label: no caller name or number.
- **Auth.**
  - Logging out revokes sessions by a logout epoch for each role and each family code, keyed in `meta` and covered by the session MAC.
  - The `/logout` match is `^\/logout\/?$` and ignores case, which is a superset of what Express routes. `sameOriginWrites` runs before `sessionMiddleware`, so a cross-site POST is refused before anything is revoked.
  - With Bearer, a wrong secret is counted even while the address is locked out. The hard ceiling (30 from one address) and the global ceiling (100 from everyone) refuse even the correct secret.
  - The Origin check accepts only `PUBLIC_BASE_URL`.
  - A session read during a database error returns 401.
  - `addressKey` handles mapped IPv4, zone IDs, `::` and embedded dotted IPv4.
  - The socket cap's last X-Forwarded-For entry agrees with Express's `trust proxy` 1.
- **public/app.js with a family-code session.**
  - The facts GET and setup/status are now admin only.
  - `factsPanel.refresh` returns early for family sessions, so the Secret question page shows the help text and "Only the person who set up GuardLine can change…" with no request and no error.
  - The setup wizard, which is the only caller of setup/status, is already off limits to family sessions (the route guard at `public/app.js:324`).
  - No other family-reachable page calls an admin-only route. Doctor and backup are shown only to the admin.
- **L9 host list.** Checked against WHATWG URL normalisation: decimal or hex IPv4, `[::ffff:127.0.0.1]` → `::ffff:7f00:1`, and a trailing dot are all caught.
