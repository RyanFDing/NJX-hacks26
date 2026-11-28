# API research (2026-11-28)

NOTE (cannot be done as worded): WebFetch could not reach platform.openai.com, developers.openai.com or www.twilio.com (DNS blocked in this session; those hosts must be allowed in the network settings to fetch them). Everything below comes from WebSearch result summaries only, which quote official pages but are lossy and partly secondary. Every claim has a URL; anything not confirmed is marked UNVERIFIED. Re-check the official pages before relying on exact strings.

## 1. OpenAI Realtime API

### Status
- GA. The beta interface was shut down on 2026-05-12 per most sources (one brief said 2026-05-07 from an earlier deprecations page). The old `OpenAI-Beta: realtime=v1` flow no longer works. https://developers.openai.com/api/docs/guides/realtime , https://pocketlantern.dev/briefs/openai-realtime-api-beta-to-ga-migration-before-may-7-2026-shutdown , https://chatforest.com/builders-log/openai-realtime-api-ga-gpt-realtime-2-voice-agent-builder-guide/
- Official migration guidance: "Remove the OpenAI-Beta: realtime=v1 header when calling the GA interface." https://developers.openai.com/api/docs/guides/realtime
  - Whether the server actively rejects the header: UNVERIFIED. Safe action: do not send it.
- WebSocket URL: `wss://api.openai.com/v1/realtime?model=<model>` with `Authorization: Bearer <key>`. The model-in-URL form creates a conversation session; `?intent=transcription` is for transcription-only sessions. https://developers.openai.com/ko-KR/api/docs/guides/realtime-transcription (URL shape itself unchanged from the old code; exact doc text UNVERIFIED).
- Ephemeral keys: `POST /v1/realtime/client_secrets`; WebRTC: `/v1/realtime/calls`. https://developers.openai.com/api/docs/guides/realtime

### Models and deprecations
- Current family: `gpt-realtime-2.1` and `gpt-realtime-2.1-mini` (launched about 2026-07-06). https://community.openai.com/t/new-realtime-models-on-the-api-gpt-realtime-2-1-and-gpt-realtime-2-1-mini/1385896 , https://developers.openai.com/api/docs/models/gpt-realtime-2.1-mini
- Cheapest: `gpt-realtime-2.1-mini`. Per 1M tokens: text in $0.60, text out $2.40, audio in $10.00, audio out $20.00 (gpt-realtime-2.1: audio in $32, audio out $64). Same community URL as above. (Prices from the announcement thread; confirm on the pricing page.)
- Deprecations (https://developers.openai.com/api/docs/deprecations , summarized via search):
  - `gpt-realtime-mini-2025-10-06` shutdown 2026-07-23, replacement `gpt-realtime-mini` (already passed).
  - `gpt-realtime-mini` and `gpt-4o-mini-realtime` listed for shutdown 2027-01-20, replacement `gpt-realtime-2.1-mini`.
  - `gpt-4o-mini-realtime-preview`: third-party tracker says retired 2026-05-07 (https://aiengineerguide.com/tools/model-retirements/gpt-4o-mini-realtime-preview/). Official row for the exact `-preview` name: UNVERIFIED. Treat as retired; do not use.
  - Conclusion: use `gpt-realtime-2.1-mini`.

### session.update shape (GA)
Best-supported shape (docs examples show `type: "realtime"`, `output_modalities`, `audio/pcmu`):
```json
{ "type": "session.update",
  "session": {
    "type": "realtime",
    "model": "gpt-realtime-2.1-mini",
    "output_modalities": ["audio"],
    "instructions": "...",
    "audio": {
      "input":  { "format": { "type": "audio/pcmu" },
                  "transcription": { "model": "gpt-4o-mini-transcribe" },
                  "turn_detection": { "type": "server_vad" } },
      "output": { "format": { "type": "audio/pcmu" }, "voice": "marin" }
    } } }
```
- `audio/pcmu` = G.711 mu-law; `audio/pcma` = A-law; do not add a `rate` to pcmu. Works over WebSocket, not only SIP. https://community.openai.com/t/gpt-realtime-2-ga-api-what-is-the-correct-audio-format-for-g711-ulaw-twilio-telephony/1380750 , https://developers.openai.com/api/reference/resources/realtime/server-events
- `session.type` is required ("realtime"). https://developers.openai.com/api/docs/guides/realtime-conversations
- Voice cannot change once the model has produced audio in the session. Same conversations guide.
- Transcription model names: `gpt-4o-mini-transcribe` appears in a community GA-style example (UNVERIFIED as current/recommended); whether `whisper-1` is still accepted: UNVERIFIED. Transcription placement under `audio.input.transcription`: from a community example, UNVERIFIED against the reference. https://community.openai.com/t/gpt-realtime-2-ga-api-what-is-the-correct-audio-format-for-g711-ulaw-twilio-telephony/1380750
- Voices: `marin` and `cedar` (added with gpt-realtime, Aug 2025) are the recommended GA voices. Whether `shimmer` is still valid on 2.1 models: UNVERIFIED (no source lists the 2.1 voice set). Use `marin` unless verified.
- Known GA issue: some users reported input transcription events stopping after GA (check `audio.input.transcription` is set). https://community.openai.com/t/input-audio-transcription-server-events-stopped-occuring/1360283

### Events and OLD -> NEW
| Item | OLD (beta) | NEW (GA) | Source / status |
|---|---|---|---|
| URL | wss://api.openai.com/v1/realtime?model=gpt-4o-mini-realtime-preview | same URL shape, `model=gpt-realtime-2.1-mini` | model per above |
| Header | OpenAI-Beta: realtime=v1 | remove it | developers.openai.com/api/docs/guides/realtime |
| Model | gpt-4o-mini-realtime-preview | gpt-realtime-2.1-mini | deprecations page |
| session | (no type) | `session.type: "realtime"` | realtime-conversations guide |
| modalities | modalities: [text,audio] | `output_modalities: ["audio"]` | community GA threads (https://community.openai.com/t/how-to-use-ga-version-of-realtime-api-with-output-modalities-with-audio-and-text/1359916) |
| input format | input_audio_format: g711_ulaw | audio.input.format.type: "audio/pcmu" | server-events reference |
| output format | output_audio_format: g711_ulaw | audio.output.format.type: "audio/pcmu" | same |
| transcription | input_audio_transcription:{model:whisper-1} | audio.input.transcription:{model:"gpt-4o-mini-transcribe"} | placement/model UNVERIFIED |
| turn detection | turn_detection (top level) | audio.input.turn_detection | community example, UNVERIFIED vs reference |
| voice | voice: shimmer (top level) | audio.output.voice: "marin" | shimmer UNVERIFIED |
| audio delta | response.audio.delta | response.output_audio.delta | https://developers.openai.com/api/docs/guides/realtime (via search) |
| transcript delta | response.audio_transcript.delta | response.output_audio_transcript.delta | same |
| transcript done | response.audio_transcript.done | response.output_audio_transcript.done | inferred from delta rename; UNVERIFIED as exact string |
| text delta | response.text.delta | response.output_text.delta | same guide |
| input transcription done | conversation.item.input_audio_transcription.completed | unchanged (still documented; match by item_id) | https://developers.openai.com/ko-KR/api/docs/guides/realtime-transcription |
| speech started/stopped | input_audio_buffer.speech_started / speech_stopped | unchanged, UNVERIFIED (no official page reached) | - |
| response done | response.done | unchanged, UNVERIFIED (reference page exists: https://developers.openai.com/api/docs/api-reference/realtime-server-events/response/done) | - |
| cancel | response.cancel | unchanged, UNVERIFIED | - |
| text input item | conversation.item.create, content type input_text | unchanged `input_text` for user messages, UNVERIFIED | - |
| updated ack | session.updated | session.updated | https://developers.openai.com/api/docs/guides/realtime-conversations |
- Action for code: handle BOTH old and new audio/transcript event names defensively until tested against a live session; log unknown event types.

## 2. Chat model for JSON classification
- gpt-4o-mini: the deprecations page lists GPT-4o mini (gpt-4o-mini-2024-07-18) as deprecated with shutdown 2027-01-14 (snippet garbled; replacement named there as "gpt-6-luna" is UNVERIFIED). Older posts citing 2026-02-27 are superseded. https://developers.openai.com/api/docs/deprecations , https://community.openai.com/t/what-is-the-sunset-date-for-gpt-4o-mini/1371206
  - So it still works today (2026-11-28) but should be replaced before 2027-01-14.
- Cheapest suitable: UNVERIFIED. A secondary 2026 source lists gpt-5-nano at $0.05 in / $0.40 out per 1M vs $0.15/$0.60 for 4o-mini (https://venturebeat.com/ai/openai-is-ending-api-access-to-fan-favorite-gpt-4o-model-in-february-2026). Check the current pricing page; candidates: gpt-5-nano or the newest "mini" model.
- Chat Completions `response_format` json_schema / json_object: no source found in this session. UNVERIFIED (long-standing support, not retired as far as known). Reasoning models (gpt-5 family) use `max_completion_tokens` and reject non-default `temperature`: UNVERIFIED, test it.

## 3. Twilio
### Media Streams (bidirectional `<Connect><Stream>`)
Source: https://www.twilio.com/docs/voice/media-streams/websocket-messages (via search)
- Messages from Twilio: `connected`, `start` (sent once; includes `streamSid`, `callSid`, `accountSid`, `customParameters` object set via `<Parameter>` in TwiML), `media` (audio/x-mulaw, 8 kHz, base64), `stop`, and `mark` (bidirectional only; echoed back when queued audio before the mark finished playing), `dtmf`.
- To Twilio (bidirectional): only `media`, `mark`, `clear` accepted. `clear` empties the buffer and Twilio returns the pending marks. Use `clear` on barge-in (speech_started).
- No format changes found. Exact JSON field names: UNVERIFIED beyond the above.
- `<Parameter>` syntax: https://www.twilio.com/es-mx/docs/voice/twiml/stream (details UNVERIFIED).

### Webhook signature validation (Node)
Source: https://www.twilio.com/docs/usage/webhooks/webhooks-security , https://support.twilio.com/hc/en-us/articles/50535649249307-Fixing-Twilio-Request-Validation-403-Errors-Behind-a-Proxy
- `twilio.validateRequest(authToken, signatureHeader, fullUrl, postParams)` or Express `twilio.webhook()` middleware (validateExpressRequest). Header `X-Twilio-Signature`.
- The URL must be EXACTLY the public URL configured in the Twilio console/TwiML (scheme, host, path, query string, trailing slash). Mismatch is the most common failure.
- Behind a proxy/tunnel (ngrok, Cloud Run, etc.): set `app.set('trust proxy', true)` so protocol is https, or hardcode the public URL, or pass the middleware `protocol`/`host` overrides. Do not decode/re-encode the URL.
- WebSocket: Twilio docs say that when validating a WebSocket request the header name is lowercase `x-twilio-signature`, implying stream upgrade requests do carry a signature. Whether Media Streams specifically signs the upgrade request: UNVERIFIED (conflicts with common belief). Validate it if present, and also pass a one-time token in `<Parameter>` and check it in the `start` message's customParameters as a fallback.

### `<Dial>`
Source: https://www.twilio.com/docs/voice/twiml/dial , https://support.twilio.com/hc/en-us/articles/55048623661851-Programmable-Voice-Why-the-Dial-Action-URL-May-Not-Be-Called
- `timeout` default 30 s (max 600 in API terms is for Calls API; Dial max UNVERIFIED).
- `action` URL receives `DialCallStatus` (completed, busy, no-answer, failed, canceled) when the Dial ends; if the callee hangs up first the action fires; if the original caller hangs up first it usually does NOT. `no-answer` also covers rejected calls. https://www.twilio.com/docs/api/errors/34003
- Put fallback TwiML (e.g. `<Say>` + `<Record>` or voicemail) in the action handler for no-answer/busy.

### VoiceFallbackUrl
Source: https://www.twilio.com/docs/usage/security/availability-reliability , https://www.twilio.com/docs/voice/twilio-voice-failover-best-practices
- Fires when Twilio gets an HTTP error or connection failure from the primary Voice URL; valid TwiML from the fallback continues the call. Twilio passes `ErrorCode` and `ErrorUrl`.
- Explicit "5xx" wording and the exact timeout (commonly cited 15 s; one third-party page says 15 s): UNVERIFIED in official docs here.
- Fallback target can be a Studio Flow, TwiML Bin, Function, etc. A TwiML Bin containing `<Dial>+15551234567</Dial>` is valid TwiML, so forwarding to a number should work; no official page confirming this exact use was reached, UNVERIFIED but low risk. (Use a placeholder number; never commit real ones.)
- The fallback does NOT fire on Dial no-answer; use the Dial `action` for that.
- Recording/transcription disclosure: no Twilio page on consent was returned (UNVERIFIED). Practical note: an AI screener that records/transcribes should announce it at call start; some jurisdictions require all-party consent. Get legal advice.

### Addendum (coordinator follow-ups; WebSearch summaries only)
- (a) `<Connect><Stream>` close behavior. https://www.twilio.com/docs/voice/twiml/stream , https://www.twilio.com/docs/voice/media-streams
  - Summary of docs: these instructions "block subsequent TwiML instructions unless the WebSocket connection is disconnected"; Twilio resumes the remaining TwiML only after the server closes the WebSocket. Quote is from a search summary, not a verbatim page read: UNVERIFIED wording.
  - So a clean server close continues to the next verb after `</Connect>` (e.g. `<Dial>`), and the `<Connect action=...>` URL is requested if set. Prefer `action` for the handoff.
  - Crash/error/abnormal close behaves the same as a close: UNVERIFIED (no source). Also: the Stream reference says the only way to stop a bidirectional stream is to end the call (older note, conflicts). Test with a deliberate server crash before relying on it; keep VoiceFallbackUrl/Dial in `action` as backup.
- (b) Twimlets: no source found either way (no EOL notice, no current doc page returned). Status UNVERIFIED; do not depend on twimlets.com. Use a TwiML Bin or your own endpoint.
- TwiML Bins: docs only describe creating them in the Console (https://www.twilio.com/docs/serverless/twiml-bins/getting-started). No REST endpoint for creating Bins found: UNVERIFIED, assume Console-only. TwiML Apps do have a REST API (different resource). Alternative you can fully automate: `Calls` can use `url`/`twiml`, and Functions/your server can serve the fallback TwiML.
- IncomingPhoneNumbers update: yes, `POST /2010-04-01/Accounts/{AccountSid}/IncomingPhoneNumbers/{Sid}.json` accepts `VoiceUrl`, `VoiceMethod`, `VoiceFallbackUrl`, `VoiceFallbackMethod` (GET/POST, default POST). voice_url is ignored if `VoiceApplicationSid` or `TrunkSid` is set. https://www.twilio.com/docs/phone-numbers/api/incomingphonenumber-resource ; Node SDK: `client.incomingPhoneNumbers(sid).update({voiceUrl, voiceFallbackUrl})`.

## 4. ntfy
Source: https://docs.ntfy.sh/publish/#access-tokens (excerpt not retrieved; secondary: https://wiki.nixos.org/wiki/Ntfy)
- Access tokens are generated per user (`ntfy token add`), look like `tk_...`, and are sent as `Authorization: Bearer tk_...`. Basic auth with user:pass also works. Exact flags: UNVERIFIED.
- ntfy.sh topics are public by default: anyone who knows the topic name can publish and subscribe; the name is the only protection on the public server, so use a long random name (not guessable) or a self-hosted/reserved-topic setup with access control. https://docsearch.algolia.com/mcp/docs/repo/binwiederhier/ntfy
- Do not put call content/PII in notifications on a public topic.

## Top changes
1. Realtime is GA; beta shut down 2026-05-12; drop OpenAI-Beta header.
2. Model gpt-4o-mini-realtime-preview is gone; use gpt-realtime-2.1-mini (gpt-realtime-mini shuts down 2027-01-20).
3. session.update needs `type:"realtime"`; formats/voice/transcription/turn_detection move under `audio.input` / `audio.output`; mulaw is `audio/pcmu`.
4. Events renamed: response.output_audio.delta, response.output_audio_transcript.*.
5. Voice shimmer and whisper-1 unverified; use marin and gpt-4o-mini-transcribe, test live.
6. gpt-4o-mini chat shuts down 2027-01-14; plan a swap (gpt-5-nano or newer mini, UNVERIFIED).
7. Twilio Media Streams unchanged: use `clear` on barge-in, `mark` for playback tracking.
8. Validate X-Twilio-Signature with the exact public URL (trust proxy).
9. VoiceFallbackUrl handles HTTP errors/connection failure, not Dial no-answer.
10. ntfy topics are public; use a random name and bearer token.
