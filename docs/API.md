# GuardLine server API (v2)

All `/api` routes need a session, except `POST /api/login`. JSON in and out. Errors are `{ "error": "plain sentence" }` with a 4xx/5xx status. The dashboard is served from `public/` on the same origin, so the session cookie works without CORS.

## Sessions

| method | path | body | result |
|---|---|---|---|
| POST | `/api/login` | `{ "secret": "..." }` (the admin password or a family code) | `200 { role: "admin" \| "family", recipientId?: string }` and an HttpOnly cookie `gl_session` (7 days). `401` on a wrong secret. `429` after 10 wrong tries in 15 minutes from one address (an IPv6 address counts by its /64), or after 100 wrong tries in 15 minutes from all addresses together. A request with the correct admin secret as a `Bearer` header is still accepted while an address is locked out. Changes (any non-GET) need an `Origin` equal to `PUBLIC_BASE_URL`. |
| GET | `/api/session` | | `200 { role: "admin" \| "family", recipientId?: string }` when signed in, `200 { role: null }` when not (no 401, so the sign-in page loads without a console error). |
| POST | `/api/logout` | | `200 { ok: true }`, cookie cleared. Ends every session of that role (or that family code), so a copied cookie stops working; other devices with the same login are signed out too. |
| GET | `/api/me` | | `200 { role, recipientId? }` or `401` |

Scripts may send `Authorization: Bearer <ADMIN_SECRET>` instead of the cookie.

An **admin** sees every protected person. A **family** session sees only its own person (`recipientId`); any other `:rid` returns `404`.

## Protected people (recipients)

```ts
interface Recipient {
  id: string;
  name: string;              // her first name as callers say it, e.g. "Margaret"
  label: string;             // relation word used in pushes, e.g. "Mom"
  family_name: string;       // family member's first name, used in the caution line
  real_number: string;       // E.164
  guardline_number: string;  // E.164, the Twilio number
  route: 'A' | 'B';          // A = carrier forwarding + silence unknown callers; B = new number
  carrier: string | null;    // 'verizon' | 'att' | 'tmobile' | 'other' | null
  visibility: 'concerns' | 'all';
  alert_forwarded: boolean;  // push for cleanly put-through calls too (default false)
  retention_days: number;    // 1..365, default 30
  ntfy_server: string;       // default https://ntfy.sh
  ntfy_topic: string;        // random, generated
  has_ntfy_token: boolean;   // the token itself is never returned
  consent_at: string | null; // set when she pressed 1 on her phone
  declined_at: string | null; // set when she pressed 2: GuardLine stops answering her calls until an admin resumes it
  preset: 'clear' | 'warn_more' | 'never_stop'; // how strict: 'clear' = Stop only clear scams (recommended); see GET /api/presets
  weekly_summary: boolean;    // one counts-only summary push a week (default on), sent between 5 and 9 PM in time_zone when known
  time_zone: string | null;  // IANA name from the setup browser; admin may PATCH it
  visibility_declined_at: string | null; // she pressed 2 on the share-every-call question; asking again is refused (409) for 30 days
  reached_at: string | null; // first call logged for her (the setup test can be seen); cleared when real_number changes
  live_at: string | null;     // screening is on. Null until she says yes on the setup call (or the admin goes live with the first-call fallback); calls to a number that is not live are dialled to her from the GuardLine number with no questions, and are not kept. A new `real_number` resets `live_at` and `consent_at`
  fallback_set: boolean;     // last setup check found a fallback URL on the number
  has_family_code: boolean;
  created_at: string;
}
```

| method | path | who | body / notes |
|---|---|---|---|
| GET | `/api/recipients` | admin: all; family: own | `Recipient[]` |
| POST | `/api/recipients` | admin | `{ name, label, family_name, real_number, guardline_number, route?, carrier?, time_zone? }` → `201 Recipient`. Numbers may be typed in any US format; they are normalised. `409` if the GuardLine number is already used. |
| GET | `/api/recipients/:rid` | both | `Recipient` |
| PATCH | `/api/recipients/:rid` | admin (all fields); family (only `visibility` narrowing and `alert_forwarded`; sending any other field, such as `live`, `preset`, `weekly_summary`, `retention_days`, names, numbers, `route`, `carrier`, `time_zone`, `ntfy_*` or `declined_at`, returns 403, as does widening `visibility`) | any subset of the create fields plus `visibility` (`'concerns'` only: widening to `'all'` needs her key press via setup/call-her), `live: false` (pause), `alert_forwarded`, `retention_days`, `preset`, `weekly_summary`, `time_zone`, `ntfy_server`, `ntfy_token` (send `""` to clear; a new `ntfy_server` without a token drops the old token); admin may send `declined_at: null` to resume after she said no |
| DELETE | `/api/recipients/:rid` | admin | Removes the person and all their data, including voice messages in Twilio and the Twilio fallback flow. `200 { ok, recordings, recordings_pending, fallback_removed }` |
| POST | `/api/recipients/:rid/delete-data` | admin | Deletes all calls, voice messages (also in Twilio), saved numbers and facts for this person; keeps the settings. `200 { deleted: { calls, contacts, facts, recordings }, recordings_pending }` where `recordings_pending` counts voice messages Twilio did not delete yet (retried hourly). |
| POST | `/api/recipients/:rid/family-code` | admin | Makes a new family code (shown once): `200 { code }`. Replaces any old one. |
| DELETE | `/api/recipients/:rid/family-code` | admin | Removes the family code. |

## Calls

```ts
interface Call {
  id: string;
  recipient_id: string;
  caller_number: string;
  caller_name: string | null;
  stated_purpose: string | null;
  outcome: 'forwarded' | 'held' | 'blocked' | 'whitelisted' | 'hung_up' | 'missed'; // missed: she did not answer a call GuardLine put through; the caller was offered a voice message (decision_source 'loop')
  decision_source: string | null; // trusted | emergency | emergency_claim | screener | timeout | error | max_rounds | callback | caller | loop | direct (rang through unchecked: restart or Twilio error) | busy (too many calls at once: put through with a caution, unchecked)
  sure: boolean | null;            // true when the screener was confident; the score itself is not exposed
  risk_reasoning: string | null;
  red_flags: string[];
  questions_asked: number | null;
  screening_ms: number | null;
  transcript: { role: 'caller' | 'receptionist'; text: string; timestamp: string }[] | null;
  has_voicemail: boolean;
  voicemail_seconds: number | null;
  voicemail_text: string | null; // written transcript of the voice message (may arrive a few seconds after the message)
  details_kept: boolean;           // false: listed by her choice with no number, name, reason or transcript (decision_source is then null, except 'direct' so an unchecked call still says so)
  is_test: boolean;                // the family's own setup test call
  created_at: string;
}
```

| method | path | notes |
|---|---|---|
| GET | `/api/recipients/:rid/calls?limit=50&since=ISO` | newest first, `limit` 1..200. With visibility `concerns`, calls put through cleanly or from saved numbers are listed with `details_kept: false` and no number, name, reason or transcript ("Put through. No details kept (her choice)."). |
| GET | `/api/recipients/:rid/calls/:id` | |
| POST | `/api/recipients/:rid/calls/:id/test` | admin: mark the family's own setup test call (left out of the caution banner and the week's counts) |
| GET | `/api/recipients/:rid/calls/:id/voicemail` | `audio/mpeg` stream, proxied from Twilio |
| POST | `/api/recipients/:rid/calls/:id/trust` | admin: `{ name? }` adds the caller's number to the saved list → `201 Contact` |
| GET | `/api/recipients/:rid/summary` | `{ week: { checked, stopped, caution, put_through, hung_up, messages, not_checked }, last_call_at }` (last 7 days; `messages` counts only messages the family may hear; `not_checked` counts calls that rang through unchecked because GuardLine had a problem or too many calls came at once, and they are not in `checked`; test calls and missed calls are left out) |

## Saved numbers and facts

```ts
interface Contact { id: string; phone_number: string; name: string; kind: 'trusted' | 'emergency'; relationship: string | null; }
interface Fact { id: string; fact: string; created_at: string; }
```

| method | path | body |
|---|---|---|
| GET | `/api/recipients/:rid/contacts` | |
| POST | `/api/recipients/:rid/contacts` | admin: `{ phone_number, name, kind?, relationship? }` → `201 Contact`; `409` if already saved |
| DELETE | `/api/recipients/:rid/contacts/:id` | admin |
| GET | `/api/recipients/:rid/facts` | admin |
| POST | `/api/recipients/:rid/facts` | admin: `{ fact }` (max 200 characters) → `201 Fact` |
| DELETE | `/api/recipients/:rid/facts/:id` | admin |

## Alerts and setup

| method | path | notes |
|---|---|---|
| POST | `/api/recipients/:rid/alerts/test` | Sends the loud test push. `200 { ok: true }` or `502 { error }` if ntfy refused. |
| GET | `/api/recipients/:rid/setup/status` | admin. `{ twilio_account: 'full' \| 'trial' \| 'unknown', number_found: boolean, voice_url_ok: boolean, fallback_set: boolean, fallback_twiml: string, voice_url: string, contacts: number, consent_at, last_call_at }` |
| POST | `/api/recipients/:rid/setup/connect-number` | admin. Points the Twilio number's voice URL at this server (needs the number to be in the server's Twilio account). `200 status` as above, or `400 { error }` with a plain reason. |
| POST | `/api/recipients/:rid/setup/call-her` | admin. `{ purpose: 'consent' \| 'visibility' }`. GuardLine rings her real number from her GuardLine number and asks: consent (1 yes turns screening on, 2 no keeps it off and tells the family, 3 repeats), or visibility (1 lets the family see every call, 2 keeps it to stopped and cautioned calls). `200 { ok, purpose }` or `502 { error }`. |
| POST | `/api/recipients/:rid/go-live` | admin. Turns screening on. Needs her yes (`consent_at`); with `{ without_consent: true }` it goes live and GuardLine asks her on the first call it puts through cleanly (fallback). `409` if she said no or has not said yes. |
| POST | `/api/recipients/:rid/setup/auto-fallback` | admin. Creates a Twilio-hosted Studio flow that rings her and sets it as the number's fallback URL, so calls still reach her if this server is down. `200 status`, or `502 { error }` saying to use the manual TwiML Bin steps. |
| GET | `/api/doctor` | admin. `{ checks: { name, level: 'ok' \| 'warn' \| 'fail', detail, fix? }[] }`: plain-language checks of the address, database, Twilio, the model provider and ntfy. Read-only. |
| GET | `/api/service-status` | any session. `{ ok, consecutive_failures, last_failure_at, last_success_at }`: `ok` is false after 3 screening failures in a row (the family also gets one push). |
| GET | `/api/backup` | admin. Downloads a copy of the whole database (`application/vnd.sqlite3`, attachment), without the session signing key. |
| GET | `/api/presets` | `{ id, name, meaning }[]`: the three settings with the words to show. |
| GET | `/api/forwarding-codes` | `{ verizon: {...}, att: {...}, tmobile: {...} }` with `on`, `off`, `source` (link) and `verified: false` |

## Voice webhooks (Twilio only)

All `/voice/*` routes check `X-Twilio-Signature` against `PUBLIC_BASE_URL + path` and return `403` otherwise.

`POST /voice/incoming`, `/voice/whisper`, `/voice/consent`, `/voice/setup-call`, `/voice/visibility`, `/voice/after-dial`, `/voice/voicemail`, `/voice/recording`, `/voice/status`. WebSocket `/media-stream` accepts a stream only with the one-time token the incoming-call TwiML put in its `<Parameter>`.

`GET /health` → `{ status: "ok", version: "..." }` (no auth, no data); 503 `{ status: "database unavailable" }` if the database cannot be read.
