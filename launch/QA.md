# GuardLine: the 15 hardest questions

Written 2026-11-28. Each answer is two sentences; Q7 adds the required server-down wording word for word. Money figures are from `docs/COSTS.md` (estimate, unverified: the pricing pages were not opened from this session). Competitor facts are from search summaries in `docs/research/MARKET-CARRIERS-LEGAL.md` (unverified). GuardLine has not yet taken a real phone call in its finished form.

**1. Why not just use iPhone or Pixel call screening?**
If she has an iPhone 11 or newer or a recent Pixel, the free built-in screening does the core job, and for many families that is the right answer. GuardLine is for the people those features miss: flip phones, landlines and other phones, families who want to see stopped calls and hear the voice messages, and a caution spoken to her when a call is doubtful.

**2. What if a real emergency call gets blocked?**
GuardLine is built never to block one: a caller who says it's an emergency is always put through, with a warning to her, and numbers the family saves under "Hospital and emergency" skip screening entirely. Blocking needs a near-certain score plus a named red flag, and even a blocked caller can leave a message that sends the family a high-priority alert, but none of this has been tested on a real call yet.

**3. What stops a scammer from just saying the right words?**
Not much, and the spec says so: a skilled scam will usually be put through with a caution rather than stopped. What it gets in return is a spoken warning to her before the call joins ("if they ask for money, gift cards or bank details, hang up"), plus an alert to the family while the call may still be going on.

**4. What does a call cost, and who pays?**
By the estimate in `docs/COSTS.md` (unverified), a stopped call costs about 3 to 4 cents, a call put through for 3 minutes about 9 to 11 cents, and one person with 5 unknown calls a day about $15 to $21 a month including the number and server. The family pays Twilio, OpenAI and Fly.io directly on their own accounts and GuardLine charges nothing; there is no spending cap: 100 extra stopped calls in a month would add about $3 to $4, and a call that is put through adds about 2 cents a minute while she is on it.

**5. Is this legal under call-recording consent laws?**
We do not know yet, and we do not claim it is legal everywhere: about 11 to 12 states are commonly listed as needing every party's consent, and `docs/LEGAL-NOTES.md` lists 15 questions for a lawyer, none answered. GuardLine does not store call audio (voice messages callers leave are kept in the family's Twilio account until deleted), but it says at the start that an automated assistant is answering and the call is transcribed, and the caller's audio passes through Twilio and OpenAI.

**6. Why would an older parent accept this?**
She may not, and the research says adult children tend to want monitoring more than their parents do and underrate how much the parents understand. So the setup starts with a conversation with her, the default family view shows details only of stopped, cautioned and hung-up calls (other calls are listed with their time only), and GuardLine counts as confirmed only when she presses 1 on her own phone.

**7. What happens when the server is down?**
If GuardLine's server is down, calls ring straight to her once the backup is on. Your dashboard shows whether it is. If the voice model drops, GuardLine tells Twilio to put the call through; if our server itself dies mid-call, Twilio runs the dial step that follows the stream. Tests cover the fail-open code paths, but whether Twilio really behaves this way on a live call is still on the "Needs Ryan" list.

**8. How do you know it works? What is the catch rate?**
There is no real-world catch rate, false-block rate or time-to-connect, because no real calls have been screened by the finished product. The only measure is a scripted red-team set of 208 invented calls with no real model (`docs/REDTEAM.md`): on a holdout set written after the rules were tuned, the keyword rules alone cautioned 17 of 20 scams and 1 of 17 ordinary calls, and no real caller in any set was stopped, so treat it as a check of the safety rules, not a catch rate.

**9. What about voice cloning, where the caller sounds like her grandson?**
GuardLine does not detect cloned voices, and that is on the not-building list. It judges what the caller says, not how they sound, so a cloned grandson who says it's an emergency is put through with a caution, and the family code word the FTC and AARP advise is still needed.

**10. Why not run it as a hosted service?**
Every screened call costs real money, a hosted service would hold strangers' transcripts, and it would need payments, support and answers to the legal questions first, so it is on the not-building list for now. Self-hosting keeps each family's records on their own server, at the price of an hour of setup.

**11. How does a family set it up?**
The setup screens say it plainly: about an hour the first time, 30 to 45 minutes to create the Twilio, OpenAI and Fly.io accounts and deploy, then about 15 minutes of guided setup in the dashboard. The guided part covers her details, her GuardLine number, carrier call forwarding with the dial codes, saved and emergency numbers, alerts, and a test call that should show up on screen (the step can be skipped).

**12. What happens to the data?**
Call records stay on the family's own server, transcripts expire after a retention period they choose (default 30 days), transcripts of calls put through cleanly are not kept by default, and a delete-everything button also removes voice messages from Twilio. Audio passes through Twilio and OpenAI to screen the call, and push alerts never contain a caller's name, number or what was said (only the word the family uses for her, like "Mom"), because ntfy topics can be guessed.

**13. What if her carrier forwarding breaks?**
Then unknown calls ring her phone directly and unscreened, so nothing is lost but nothing is protected, and the carrier codes in the setup guide have not been checked against the carriers' own pages. The test call in setup is the only real check today; later, only the weekly summary's quiet-week note ("If it seems wrong, make a test call") hints that forwarding may have stopped.

**14. CallClara, Scammer Guardian, Gini Help, Protect & Assist and SafeCall already do this. Why you?**
They already sell the "AI answers, family is told" idea, one of them (Protect & Assist) at $49.99 a month, so GuardLine is not first, and their real traction is unknown. GuardLine's differences are that it is open source and self-hosted, its fail-open rules are public code, she hears the caution herself and gives her own consent, and it costs about $15 to $21 a month per person by estimate, but none of that has been proven on real calls.

**15. What would you build next?**
First, a real test call on a real phone and a red-team run with recorded answers from a live model, so there is at least one honest number. After that come the design notes already planned for SMS screening and a family group view, and a hosted version only if real families show they would pay above cost.
