# Design note: a per-family owner role (not built)

**Why.** Security review 2 (H2): one `ADMIN_SECRET` covers every protected person on an install. Whoever holds it reads every transcript and saved fact, can change any person's real number, and can download the whole database. So today one install is for one family with one trusted admin, and unrelated families must not share an install. That is what the README, `docs/DEPLOY.md` and the public site now say.

**What it would do.** Three roles instead of two:

| role | sees | can change |
|---|---|---|
| operator (today's admin) | install health, the server check, the list of families, costs | create or remove a family, rotate the operator secret. **Not** calls, transcripts, facts or voice messages. |
| owner (one per family) | everything for that family's protected people | everything the admin can change today, for that family only: saved numbers, facts, preset, pause, delete-data, family codes |
| family code (today) | one person's calls, as she chose | narrowing what it sees, its own push setting |

**Contract.**
- A `families` table (`id`, `name`, `owner_secret_hash`, `created_at`); `recipients.family_id`.
- Sessions carry `role: 'operator' | 'owner' | 'family'` and `familyId`. `requireAdmin` splits into `requireOwner(rid)` (checks `recipient.family_id === session.familyId`) and `requireOperator`.
- `GET /api/recipients` for an operator returns only id, label, live state and `fallback_set`, never numbers or calls.
- Backup download moves to the owner and contains only that family's rows, or stays operator-only and encrypted with a key the operator does not hold.
- Session versions (already in `src/auth.ts` `currentVer`) are keyed on the owner secret hash, so rotating it signs out that family's sessions only.

**Hard parts.**
- The operator still runs the server and could read the SQLite file directly. The role only protects against the dashboard, not a hostile operator. That needs encryption at rest with per-family keys, which is a much bigger change.
- Migration: an existing install becomes one family whose owner secret is the current `ADMIN_SECRET`, and the operator secret is new.
- Twilio and OpenAI accounts are still the operator's, so the operator's Twilio console still shows call logs and recordings for every family.

**Psych risks.** The parent's consent call says "{family name} sees …". With an operator who is not family, the call would also have to say who runs the server. Until then, one install per family keeps that sentence true.

**Smallest test.** Two families on one install, each with an owner: try every `/api` route as each owner against the other family's ids and expect 404, as the family-code tests already do.
