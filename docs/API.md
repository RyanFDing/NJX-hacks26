# GuardLine server API (v2)

All `/api` routes need a session, except `POST /api/login`. JSON in and out. Errors are `{ "error": "plain sentence" }` with a 4xx/5xx status. The dashboard is served from `public/` on the same origin, so the session cookie works without CORS.

## Sessions

| method | path | body | result |
|---|---|---|---|
| POST | `/api/login` | `{ "secret": "..." }` (the admin password, an owner secret or a family code) | `200 { role: "admin" \| "owner" \| "family", recipientId?: string, familyId?: string }` and an HttpOnly cookie `gl_session` (7 days). `401` on a wrong secret. `429` after 10 wrong tries in 15 minutes from one address (an IPv6 address counts by its /64), or after 100 wrong tries in 15 minutes from all addresses together. A request with the correct admin secret as a `Bearer` header (admin only; an owner secret is not accepted there) is still accepted while an address is locked out. Changes (any non-GET) need an `Origin` equal to `PUBLIC_BASE_URL`. |
| GET | `/api/session` | | `200 { role: "admin" \| "owner" \| "family", recipientId?: string, familyId?: string }` when signed in, `200 { role: null }` when not (no 401, so the sign-in page loads without a console error). |
| POST | `/api/logout` | | `200 { ok: true }`, cookie cleared. Ends every session of that role (or that family code), so a copied cookie stops working; other devices with the same login are signed out too. |
| GET | `/api/me` | | `200 { role, recipientId?, familyId?, family_name? }` or `401`. `familyId` and `family_name` are set for an owner. |

Scripts may send `Authorization: Bearer <ADMIN_SECRET>` instead of the cookie. This works for the admin only.

## Roles

- **Admin** (`ADMIN_SECRET`). Manages the people who have no family. Creates, renames and removes families. For a family's people the admin sees counts only, never calls, transcripts, saved numbers, facts or real phone numbers. GuardLine (Twilio) numbers belong to a family: the admin gives them (see Families). The server check (`/api/doctor`) names a family's number as "a person in <family name>" and does not show a family's alert server address.
- **Owner** (a family's owner secret, sent to `POST /api/login`). Does everything the admin can do, for that family's people only: setup, facts, saved numbers, family codes, and a backup of their own family. An owner may only use a GuardLine number the admin gave their family, and may only have GuardLine ring a real US or Canadian +1 number: not a Caribbean +1 country, not premium rate (900 area code, 976 exchange). The admin is not limited this way, because the admin pays the bill.
- **Family code**. Unchanged. It sees one person's calls, as she chose.

People with no family are the install's own. They behave exactly as before, so a one-family install needs no change.

A session asking about a person it may not see gets `404`. The admin cannot see a person who belongs to a family, and an owner cannot see another family's people.

Honest limit: whoever runs the server can still read the database file and the Twilio console. The owner role keeps families apart in the dashboard and the API only.

Below, "manager" means admin or owner. A route marked "manager" is open to the admin (for people with no family) and to the owner (for their family's people). Anyone else gets `403`.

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
  declined_at: string | null; // set when she pressed 2: GuardLine stops answering her calls until a manager resumes it
  preset: 'clear' | 'warn_more' | 'never_stop'; // how strict: 'clear' = Stop only clear scams (recommended); see GET /api/presets
  weekly_summary: boolean;    // one counts-only summary push a week (default on), sent between 5 and 9 PM in time_zone when known
  time_zone: string | null;  // IANA name from the setup browser; admin may PATCH it
  visibility_declined_at: string | null; // she pressed 2 on the share-every-call question; asking again is refused (409) for 30 days
  reached_at: string | null; // first call logged for her (the setup test can be seen); cleared when real_number changes
  live_at: string | null;     // screening is on. Null until she says yes on the setup call (or the admin or owner goes live with the first-call fallback); calls to a number that is not live are dialled to her from the GuardLine number with no questions, and are not kept. A new `real_number` resets `live_at` and `consent_at`
  fallback_set: boolean;     // last setup check found a fallback URL on the number
  has_family_code: boolean;
  created_at: string;
}
```

| method | path | who | body / notes |
|---|---|---|---|
| GET | `/api/recipients` | admin: people with no family; owner: their family's; family: own | `Recipient[]` |
| POST | `/api/recipients` | manager | `{ name, label, family_name, real_number, guardline_number, route?, carrier?, time_zone? }` → `201 Recipient`. Numbers may be typed in any US format; they are normalised. `409` if the GuardLine number is already used, if an owner's family already has 10 people, or if the admin uses a number given to a family. `403` if an owner uses a GuardLine number not given to their family. `400` if an owner's real number is not a US or Canadian number, or is premium rate. A person an owner adds belongs to that owner's family; one the admin adds has no family. |
| GET | `/api/recipients/:rid` | any session that may see her | `Recipient` |
| PATCH | `/api/recipients/:rid` | manager (all fields); family (only `visibility` narrowing and `alert_forwarded`; sending any other field, such as `live`, `preset`, `weekly_summary`, `retention_days`, names, numbers, `route`, `carrier`, `time_zone`, `ntfy_*` or `declined_at`, returns 403, as does widening `visibility`) | any subset of the create fields plus `visibility` (`'concerns'` only: widening to `'all'` needs her key press via setup/call-her), `live: false` (pause), `alert_forwarded`, `retention_days`, `preset`, `weekly_summary`, `time_zone`, `ntfy_server`, `ntfy_token` (send `""` to clear; a new `ntfy_server` without a token drops the old token); a manager may send `declined_at: null` to resume after she said no. The same number rules as POST apply (`403`, `409`, `400`) when `guardline_number` or `real_number` changes |
| DELETE | `/api/recipients/:rid` | manager | Removes the person and all their data, including voice messages in Twilio and the Twilio fallback flow. `200 { ok, recordings, recordings_pending, fallback_removed }` |
| POST | `/api/recipients/:rid/delete-data` | manager | Deletes all calls, voice messages (also in Twilio), saved numbers and facts for this person; keeps the settings. `200 { deleted: { calls, contacts, facts, recordings }, recordings_pending }` where `recordings_pending` counts voice messages Twilio did not delete yet (retried hourly). |
| POST | `/api/recipients/:rid/family-code` | manager | Makes a new family code (shown once): `200 { code }`. Replaces any old one. |
| DELETE | `/api/recipients/:rid/family-code` | manager | Removes the family code. |

## Families

Only the admin creates and removes families. A family's owner reads and changes their own family. No route here returns a call, transcript, saved number, fact or phone number.

```ts
interface Family {
  id: string;
  name: string;
  owner_reset_at: string | null; // set when the admin issued a new owner secret
  created_at: string;
  own_password: boolean;         // false until the owner makes their own secret; false again after an admin reset
  numbers: string[];             // GuardLine numbers the admin gave this family
  people: number;                // how many protected people
  live: number;                  // how many have screening on
  fallback_set: boolean;         // every person has the Twilio fallback set (false when there are no people)
}
```

| method | path | who | body / result |
|---|---|---|---|
| GET | `/api/families` | admin | `Family[]` |
| POST | `/api/families` | admin | `{ name, adopt?: string[], numbers?: string[] }` (`name` up to 60 characters; `adopt` up to 50 person ids; `numbers` up to 20 GuardLine numbers) → `201 { family, owner_secret }`. The `owner_secret` is shown once and is not stored in plain text. `adopt` moves people who have no family into the new family, all or none. Once moved, the admin can no longer see their calls, and the GuardLine numbers of adopted people become the family's. `400` for a missing name, an `adopt` that is not a list of ids, an id that is not a person with no family, or a `numbers` that is not a list of valid numbers. `409` if a number is taken as under the numbers route below. |
| PATCH | `/api/families/:fid` | admin | `{ name }` → `200 Family`. `400` for a missing name. `404` if no such family. |
| POST | `/api/families/:fid/owner-secret` | admin | For a lost secret. → `200 { family, owner_secret }` (shown once). The old secret and all owner sessions stop working. It sets `owner_reset_at`, which the owner sees in `GET /api/family`. It also sets `own_password` back to false. The admin knows the first owner secret until the owner replaces it with `POST /api/family/owner-secret`; `own_password` shows whether they have. `404` if no such family. |
| POST | `/api/families/:fid/numbers` | admin | `{ number }` gives a GuardLine number to the family → `201 Family`. `400` if the number does not look right. `409` if another family has it or one of the install's own people uses it. |
| DELETE | `/api/families/:fid/numbers/:number` | admin | Takes a number back → `200 Family`. `409` while a person uses it. `404` if it is not the family's. |
| DELETE | `/api/families/:fid` | admin | `{ "confirm": "<family name>" }`, exactly the family's name. First replaces the owner secret (signing the owner out, so no one adds a person during removal), then removes every person in the family with their data, including voice messages in Twilio, then the family and its numbers. `200 { ok, people, recordings, recordings_pending, fallbacks_left }`. `400` if `confirm` does not match. `404` if no such family. |
| GET | `/api/family` | owner | `Family` for the owner's own family, including `owner_reset_at`, `own_password` and `numbers`. `403` for any other role. |
| POST | `/api/family/owner-secret` | owner | The owner replaces their own secret → `200 { owner_secret }` (shown once). It ends every other owner session. This session gets a fresh cookie and stays signed in. `403` for any other role. |

Every `/api/families/:fid` route is admin only (`403` otherwise). A session that is not the admin gets `403` on `/api/families`.

## Limits

- An owner may place 10 setup calls (`setup/call-her`) per family in 24 hours. The count is kept in memory and starts over when the server restarts. The admin has no limit.
- A family may have 10 protected people when the owner adds them. The admin's own list has no limit here.
- An owner may only use GuardLine numbers the admin gave their family, and may only set a real number that is a US or Canadian +1 number, not Caribbean and not premium rate. The admin is not limited this way.
- A number stays the family's after the person using it is removed. It is never handed to another family's person by accident, because callers forwarded by the old person's carrier would reach the new family. Only the admin takes it back.

## Moving an existing install to families

An existing install keeps working with no change: every person is already one with no family, managed by the admin.

To split it:

1. The admin creates one family per household with `POST /api/families`, putting that household's person ids in `adopt`. Adopted people's GuardLine numbers become the family's. For more numbers, put them in `numbers` or use `POST /api/families/:fid/numbers`.
2. The admin hands each `owner_secret` to its owner in person.
3. The owner signs in and calls `POST /api/family/owner-secret`, so only the family knows the secret. `own_password` on the family shows true once they have.

If an owner loses their secret, the admin issues a new one with `POST /api/families/:fid/owner-secret`.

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
| POST | `/api/recipients/:rid/calls/:id/test` | manager: mark the family's own setup test call (left out of the caution banner and the week's counts) |
| GET | `/api/recipients/:rid/calls/:id/voicemail` | `audio/mpeg` stream, proxied from Twilio |
| POST | `/api/recipients/:rid/calls/:id/trust` | manager: `{ name? }` adds the caller's number to the saved list → `201 Contact` |
| GET | `/api/recipients/:rid/summary` | `{ week: { checked, stopped, caution, put_through, hung_up, messages, not_checked }, last_call_at }` (last 7 days; `messages` counts only messages the family may hear; `not_checked` counts calls that rang through unchecked because GuardLine had a problem or too many calls came at once, and they are not in `checked`; test calls and missed calls are left out) |

## Saved numbers and facts

```ts
interface Contact { id: string; phone_number: string; name: string; kind: 'trusted' | 'emergency'; relationship: string | null; }
interface Fact { id: string; fact: string; created_at: string; }
```

| method | path | body |
|---|---|---|
| GET | `/api/recipients/:rid/contacts` | |
| POST | `/api/recipients/:rid/contacts` | manager: `{ phone_number, name, kind?, relationship? }` → `201 Contact`; `409` if already saved |
| DELETE | `/api/recipients/:rid/contacts/:id` | manager |
| GET | `/api/recipients/:rid/facts` | manager |
| POST | `/api/recipients/:rid/facts` | manager: `{ fact }` (max 200 characters) → `201 Fact` |
| DELETE | `/api/recipients/:rid/facts/:id` | manager |

## Alerts and setup

| method | path | notes |
|---|---|---|
| POST | `/api/recipients/:rid/alerts/test` | Sends the loud test push. `200 { ok: true }` or `502 { error }` if ntfy refused. |
| GET | `/api/recipients/:rid/setup/status` | manager. `{ twilio_account: 'full' \| 'trial' \| 'unknown', number_found: boolean, voice_url_ok: boolean, fallback_set: boolean, fallback_twiml: string, voice_url: string, contacts: number, consent_at, last_call_at }` |
| POST | `/api/recipients/:rid/setup/connect-number` | manager. Points the Twilio number's voice URL at this server (needs the number to be in the server's Twilio account). `200 status` as above, or `400 { error }` with a plain reason. |
| POST | `/api/recipients/:rid/setup/call-her` | manager. `{ purpose: 'consent' \| 'visibility' }`. GuardLine rings her real number from her GuardLine number and asks: consent (1 yes turns screening on, 2 no keeps it off and tells the family, 3 repeats), or visibility (1 lets the family see every call, 2 keeps it to stopped and cautioned calls). `200 { ok, purpose }`, `409` if she said no before, `429` when an owner has placed 10 setup calls in 24 hours (the admin has no limit), or `502 { error }`. |
| POST | `/api/recipients/:rid/go-live` | manager. Turns screening on. Needs her yes (`consent_at`); with `{ without_consent: true }` it goes live and GuardLine asks her on the first call it puts through cleanly (fallback). `409` if she said no or has not said yes. |
| POST | `/api/recipients/:rid/setup/auto-fallback` | manager. Creates a Twilio-hosted Studio flow that rings her and sets it as the number's fallback URL, so calls still reach her if this server is down. `200 status`, or `502 { error }` saying to use the manual TwiML Bin steps. |
| GET | `/api/doctor` | admin only. `{ checks: { name, level: 'ok' \| 'warn' \| 'fail', detail, fix? }[] }`: plain-language checks of the address, database, Twilio, the model provider and ntfy. Read-only. |
| GET | `/api/service-status` | any session. `{ ok, consecutive_failures, last_failure_at, last_success_at }`: `ok` is false after 3 screening failures in a row (the family also gets one push). |
| GET | `/api/backup` | manager. Downloads a copy of the database (`application/vnd.sqlite3`, attachment). The admin's copy holds only the people with no family, and drops calls whose person no longer exists. An owner's copy holds only their family. Neither has the session signing key or the owner secret hashes. |
| GET | `/api/presets` | `{ id, name, meaning }[]`: the three settings with the words to show. |
| GET | `/api/forwarding-codes` | `{ verizon: {...}, att: {...}, tmobile: {...} }` with `on`, `off`, `source` (link) and `verified: false` |

## Voice webhooks (Twilio only)

All `/voice/*` routes check `X-Twilio-Signature` against `PUBLIC_BASE_URL + path` and return `403` otherwise.

`POST /voice/incoming`, `/voice/whisper`, `/voice/consent`, `/voice/setup-call`, `/voice/visibility`, `/voice/after-dial`, `/voice/voicemail`, `/voice/recording`, `/voice/status`. WebSocket `/media-stream` accepts a stream only with the one-time token the incoming-call TwiML put in its `<Parameter>`.

`GET /health` → `{ status: "ok", version: "..." }` (no auth, no data); 503 `{ status: "database unavailable" }` if the database cannot be read.
