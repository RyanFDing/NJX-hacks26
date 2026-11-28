# Design note: family group view (not built)

**Why.** Often two or three siblings share the worry. Today one install has one admin password and one optional family code per protected person, so siblings share a code.

**What it would do.** Each family member gets their own sign-in (a magic link by email or a code), sees the same person's calls, and chooses their own alerts (for example: one sibling gets caution pushes, another only the weekly summary). Actions are attributed: "Sam let this number through on Tuesday". Anyone in the group can see who else is in it.

**Contract.** A `members` table (`recipient_id`, `name`, `login`, `alert_level`), sessions carry `member_id`, and an `audit` table records trust, delete and settings changes. The parent's visibility choice applies to every member; no member can widen it.

**Hard parts.** Sign-in without passwords needs email sending (a provider account) or SMS; codes are the cheapest first step. Conflicting actions (one sibling trusts a number, another removes it) need an audit trail more than locking.

**Psych risks.** More watchers can feel like more surveillance to the parent. The parent's consent call should name how many people can see stopped calls, and the fridge card should list them.

**Smallest test.** Three families with two siblings each for two weeks: count duplicate calls to the parent after a caution push, and ask each parent whether they know who sees their calls.
