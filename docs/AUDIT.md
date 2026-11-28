# GuardLine audit (step 1)

Audited 2026-11-28 on branch `finish` at `c7e6bf8`. `npm ci`, `npm run typecheck` and `npm test` all pass (8 files, 66 tests). Line numbers refer to that commit.

## What works

- **Incoming call routing.** `POST /voice/incoming` (`src/twilio.ts:8`) checks the caller against the `whitelist` table and returns `<Dial>` for trusted callers or a bidirectional `<Connect><Stream>` for everyone else (`src/twiml.ts:8`).
- **Voice bridge.** `src/ws-handler.ts:34-159` relays Twilio μ-law audio to OpenAI Realtime and back, tracks who is speaking, and collects a transcript of both sides.
- **Adaptive screening loop.** `runScreeningLoop` (`src/ws-handler.ts:161`) sends the transcript to a chat model, applies two confidence gates (approve needs ≥ 0.65, reject needs ≤ 0.15, `:205-211`), asks up to 5 follow-ups, and then forwards, forwards with a warning, or blocks.
- **Turn timing.** `scheduleInjection` (`:315`) waits 3 s after the bot spoke and 0.8 s of caller silence before speaking, so it does not talk over people.
- **Personal facts** are only used for callers who claim a close relationship (`src/screener.ts:18-27`); a matched fact promotes the call to approve (`src/ws-handler.ts:197`).
- **Screener failure is soft.** Two attempts, then `hold_for_review`, which forwards with a warning (`src/screener.ts:135-161`). Malformed JSON and invalid actions are caught.
- **Alerts** to ntfy for blocked, held and forwarded calls (`src/alerts.ts`), with failures logged and swallowed.
- **Dashboard** (`public/`) shows stats, call list, transcripts, trusted contacts, personal facts, the ntfy topic and a test-alert button. Output is HTML-escaped (`public/app.js:476`).
- **Tests** cover db, api, alerts, config, the incoming-call handler, the screener (mocked OpenAI) and the session object.

## Single-user assumptions

| Where | What |
|---|---|
| `src/config.ts:8-28` | One `RECIPIENT_NAME`, one `RECIPIENT_PHONE_NUMBER`, one `TWILIO_PHONE_NUMBER`, one `NTFY_TOPIC`, all required at boot. |
| `src/db.ts:21-36` | `whitelist` and `security_context` have no owner column; every trusted contact and fact applies to everyone. `calls` has no recipient column. |
| `src/twilio.ts:12,30` | Whitelist check and forward target ignore which number was dialled (`req.body.To` is never read). |
| `src/ws-handler.ts:62,87,173,182,528` | Recipient name, facts and forward target all come from the single config. |
| `src/api.ts` (all routes) | Returns every call, contact and fact in the database. |
| `src/index.ts:44` | Database file `guardline.db` in the working directory, hard-coded. |
| `src/config.ts:37-47` | `WHITELIST_NUMBERS` is parsed but never used anywhere: the documented env whitelist does nothing. |

## Security holes

| # | Severity | Where | Hole |
|---|---|---|---|
| S1 | Critical | `src/index.ts:28`, `src/api.ts` | No authentication on any `/api` route. Anyone with the URL reads every transcript, trusted contact and personal fact, and can add themselves to the whitelist (`POST /api/whitelist`), which bypasses screening entirely. |
| S2 | Critical | `src/index.ts:26`, `src/twilio.ts:8` | Twilio webhook signature (`X-Twilio-Signature`) is never verified. Anyone can POST fake calls. |
| S3 | High | `src/ws-handler.ts:35` | `/media-stream` WebSocket accepts any client. A stranger can open a session, burn model credit on our key and write fake call records; the `callerNumber` custom parameter is trusted as-is (`:55`). |
| S4 | High | `src/index.ts:14` | `cors()` with no options allows every origin to call the API from a browser. |
| S5 | High | `src/twiml.ts:4,15` | `toNumber` and `callerNumber` are interpolated into XML without escaping. A crafted `From` value can inject TwiML (e.g. a different `<Dial>`). |
| S6 | High | `src/alerts.ts:23-49` | ntfy alert bodies contain the recipient's name, the caller number, caller name and the model's reasoning (which quotes the call). ntfy.sh topics are public to anyone who guesses the name, and no access token is supported. |
| S7 | High | `src/api.ts:96-102` | `GET /api/alerts/config` returns the ntfy topic and recipient name unauthenticated, so anyone can subscribe to the alerts. |
| S8 | Medium | `src/api.ts:104` | `POST /api/alerts/test` is unauthenticated: anyone can spam the recipient's phone with urgent alerts. |
| S9 | Medium | all | No rate limits on any route. |
| S10 | Medium | `src/db.ts` | No retention policy, no delete-all, transcripts kept forever. |
| S11 | Medium | `src/api.ts:12` | `limit` query parsed without bounds; `NaN` silently returns everything. Whitelist `phone_number` is not validated or normalised, so `+1 555…` vs `+1555…` never match. |
| S12 | Medium | `src/api.ts:128` | `String(err)` returned to the client may leak internal detail. |
| S13 | Low | `src/index.ts:73-79` | Startup log prints the recipient's real phone number and name to stdout (host logs). |
| S14 | Low | `src/ws-handler.ts:171,595,613` | Full transcripts written to stdout on every turn, so they end up in host logs outside the retention setting. |
| S15 | Low | `src/ws-handler.ts:104` | `JSON.parse` of OpenAI messages is not in a try/catch; one bad frame throws inside the event handler. |
| S16 | Low | repo | `.DS_Store` is committed. |

## Safety problems (rule 9: fail open)

| # | Where | Problem |
|---|---|---|
| F1 | `src/ws-handler.ts:666-694` | When the OpenAI socket errors or closes, the call is logged as `held` and an alert is sent, but the call is **never forwarded**. The caller sits on a silent line. This is fail-closed. |
| F2 | `src/voice-session.ts:92-93` | The receptionist says goodbye and stops talking when the caller cannot name the recipient, but nothing ends or forwards the call and nothing is logged. A delivery driver or a pharmacy robocall reminder that does not say the name is dead-ended. Real callers often do not know or say the full name. |
| F3 | none | No overall deadline. If the screener hangs (no timeout on the OpenAI request, `src/screener.ts:137`) or the conversation loops, nothing forwards the call. |
| F4 | none | No Twilio fallback. If the server is down or slow, Twilio plays its error message and the call is lost. |
| F5 | none | No emergency-number pass-through and no "repeat caller within N minutes" rule; a real emergency from an unknown number goes through the full interview. |
| F6 | `src/ws-handler.ts:226-229, 253-256` | Forwarding relies on fixed `setTimeout` (4 s) after the spoken line, not on the line having finished; short or long lines cut off or leave dead air. Minor. |
| F7 | `src/ws-handler.ts:509` | The rejection line reads the model's reasoning aloud to the caller and accuses them ("flagged for …"). An innocent caller who was misjudged hears an accusation; a scammer learns exactly which phrase tripped the filter. |
| F8 | `src/twiml.ts:11` | No disclosure that an automated assistant is screening and the call may be transcribed (G7). |
| F9 | `src/ws-handler.ts:519` | The approval line also reads model reasoning aloud ("everything checks out — caller knew the name…"), which can expose how screening works. |

## Outdated APIs (verify against current docs before changing; see `docs/research/APIS.md`)

| Where | What |
|---|---|
| `src/ws-handler.ts:13` | `gpt-4o-mini-realtime-preview` with `OpenAI-Beta: realtime=v1` (`:70`): the beta Realtime interface. |
| `src/ws-handler.ts:79-86` | Beta session fields: `input_audio_format`, `output_audio_format`, `input_audio_transcription: { model: 'whisper-1' }`. |
| `src/ws-handler.ts:570,610` | Beta event names `response.audio.delta`, `response.audio_transcript.done`. |
| `src/screener.ts:138` | Model `gpt-4o-mini` hard-coded; no JSON response format; no timeout. |
| `src/ws-handler.ts:13`, `src/screener.ts:118` | Model names and base URL cannot be set from the environment (G8). |
| `src/ws-handler.ts:526,538` | A new Twilio client is built for every call update (works, wasteful). |

## Product gaps

- Setup requires a terminal, `.env`, ngrok and a Twilio console. There is no in-product setup.
- The demo dashboard runs on seeded fake records (`scripts/seed-demo.ts`) that are not labelled as samples in the UI, and the seeded `transcript` field is plain text, not the JSON array the modal parses, so seeded calls show no transcript.
- `red_flags` are rendered by the modal (`public/app.js:393`) but never stored on the call record (`src/db.ts:6-18`), so the dashboard never shows them for real calls.
- The landing page links to the App Store and Google Play for ntfy only; there is no explanation of what it costs or what the caller hears.
- No hosting config, no Dockerfile, no health check beyond `/health`.
- Dashboard is not built for large text or screen readers: modal has no focus trap, rows are click-only `<tr>` elements (no keyboard).
