# GuardLine: would the finished product be a company?

Written 2026-11-28. One thing could not be done as worded: no competitor page or pricing page was opened from this session. Every competitor fact below comes from search summaries in `docs/research/MARKET-CARRIERS-LEGAL.md`, and every money figure is an estimate from `docs/COSTS.md` that has not been checked.

## Verdict

No, not as it stands. Finished, GuardLine is a good open-source tool that a handy family can run for one or a few older relatives. It is also a strong portfolio piece. It is not yet a company. On iPhones and Pixels, free built-in screening already does the core job: it asks who is calling and why. At least five startups already sell the "AI answers, family sees" idea, and one of them charges $49.99 a month. GuardLine's own cost, about $15 to $21 a month per person (an unchecked estimate), is above what carriers and call apps charge. Setup takes about an hour and three accounts. And GuardLine has not taken a single real phone call in its finished form. It won first place at the NJX × 1435 Capital hackathon (11-12 April 2026), but that demo dashboard ran on seeded fake calls. There is a narrow opening: older people on flip phones or landlines, whose families want to see what happened. To be a company in that niche, GuardLine would have to become what it chose not to be: a hosted service with payments, support, a legal opinion and real-call proof that it does not lose a real call.

## What the finished product would need to be a company

**Distribution.** Today a family finds the demo site and follows a README. That reaches engineers' parents, not the "Dana" in `docs/PSYCH-RESEARCH.md` (45, not technical, about 20 minutes of attention at 9:50 pm). A company would need a channel that already reaches worried adult children or older adults: senior living operators (Gini Help already sells there, per its site), elder-law or financial-advisor offices, or carriers. None of these has been talked to.

**Who pays.** The family member pays, not the older adult. That matches how the startups sell it. The comparable family-oversight products (Carefull, EverSafe) cost about $13 to $17 a month, per search summaries. In the open-source form there is no "who pays" at all. Each family pays Twilio, OpenAI and Fly.io directly, and Ryan earns nothing. Payments are on the not-building list (HANDOFF G9).

**Unit economics** (all from `docs/COSTS.md`, estimate, unverified):

| item | GuardLine cost |
|---|---|
| one stopped call | about $0.03 to $0.04 |
| one call put through (3 minutes) | about $0.09 to $0.11 |
| fixed per install (number, server, volume) | about $4.99 a month |
| one person, 5 unknown calls a day, if 3 in 5 are stopped (a guess) | about $15 a month |
| one person, 5 unknown calls a day, all put through | about $19 to $21 a month |
| ten people on one install (today one install is for one family, so ten people means a large family; see `docs/next/FAMILY-OWNER-ROLE.md`) | about $180 a month, about $18 each |

What families can pay today for something nearby (search summaries, unverified, links in the research file):

| product | price |
|---|---|
| Pixel Call Screen, iOS 26 Screen Unknown Callers, Samsung | free with the phone |
| carrier basic tiers (T-Mobile, Verizon, AT&T) | free |
| carrier paid tiers | about $3 to $4 a line; AT&T advanced $7 |
| Nomorobo mobile / Hiya / RoboKiller / YouMail | about $1.99 / $3 to $4 / $4.99 / $2.99 to $7.99 a month |
| Protect & Assist | $19.99 first month, then $49.99 a month |
| Carefull / EverSafe (money monitoring, not calls) | about $13 to $17 a month |

So the cost alone is roughly four to seven times the $3 to $4 carrier tiers, before support, payment fees or margin. A hosted GuardLine could only work at a price near Protect & Assist's. The reason to pay would have to be "she has a flip phone or landline and you can see what happened", not "it blocks spam". Cost also rises with every call put through, so the heaviest-targeted people are the most expensive to serve.

**Support load.** Setup is "about an hour the first time" (`docs/SPEC.md`): three accounts (Twilio, OpenAI, Fly.io), a Twilio trial upgrade, a deploy, carrier forwarding codes and a test call with her. The carrier codes were never checked against the carriers' pages. One third-party analysis says T-Mobile's conditional forwarding can look set but not work. The spec's own first open question is still unanswered: does a silenced iPhone call, or a rejected Android call, trigger the carrier's forwarding at all? Every one of these failures turns into a support ticket. Worse, the family may not notice until a call goes missing.

**Telephony and regulatory.** GuardLine rents numbers and minutes from Twilio and relies on each carrier's forwarding. It has no telephony of its own (G9). The caller's audio goes to OpenAI. Some 11 to 12 states are commonly listed as requiring every party's consent to record (lists differ). `docs/LEGAL-NOTES.md` lists 15 questions for a lawyer, and none has an answer. The biggest ones: is a transcript a "recording", is the opening line enough consent, who is liable if a real emergency is delayed, and does a hosted service carry more risk than open source. A company has to answer these before it takes money.

**Trust.** A company would hold strangers' call transcripts and older people's personal facts. Today those stay on each family's own server, which is easy to trust. A hosted version would need security reviews, a privacy policy and a record of never losing a real call. GuardLine has none of that yet, because it has no real calls yet.

## Who already does this today

All from search summaries, unverified; links as given in `docs/research/MARKET-CARRIERS-LEGAL.md`.

- **Google Pixel Call Screen and Scam Detection.** Free, on the phone, Pixel 7 and newer for automatic screening. Shows a live transcript and can hang up on spam. Google says not to use automatic screening together with call forwarding. No family view found. [Call Screen help](https://support.google.com/phoneapp/answer/9118387), [Scam Detection help](https://support.google.com/phoneapp/answer/15654065)
- **Apple iOS 26 Screen Unknown Callers.** Free on iPhone 11 and newer. It asks the caller for their name and reason, and can silence unknown callers. No family view found. Apple's own page was not found. [TechRadar](https://www.techradar.com/phones/iphone/call-screening-in-ios-26-has-finally-ended-my-spam-call-nightmare-heres-how-to-set-it-up), [MacRumors](https://macrumors.com/guide/ios-26-phone-app), [PIRG critique](https://pirg.org/articles/call-screening-in-iphone-ios26-nice-effort-to-combat-robocalls-but/)
- **Samsung.** Bixby Text Call (manual) and automatic Call Screening on the Galaxy S26, with an uneven rollout reported. [9to5Google](https://9to5google.com/2022/11/28/samsung-bixby-text-call/), [Samsung support](https://www.samsung.com/ie/support/mobile-devices/how-to-use-the-call-screening-feature-with-ai-assistant-on-the-samsung-galaxy-s26-series/), [Android Authority](https://www.androidauthority.com/one-ui-8-5-automatic-call-screening-3599737)
- **Carrier suites: T-Mobile Scam Shield, Verizon Call Filter, AT&T ActiveArmor.** Free spam labelling and blocking for cell lines, plus paid tiers. They have the network-wide spam data GuardLine lacks. No family dashboard or AI conversation found. [AT&T](https://www.att.com/support/article/wireless/000116671), [Robokiller comparison](https://robokiller.com/blog/t-mobile-scam-shield-vs-verizon-call-filter-comparison/)
- **Call apps.** Hiya, with an AI screener and a paid "AI Phone" app ([App Store](https://apps.apple.com/app/986999874), [Hiya](https://hiya.com/products/apps/hiya-ai-phone)). Truecaller Assistant, with AI screening in Premium ([Cision](https://news.cision.com/truecaller-ab/r/truecaller-launches-ai-powered-assistant-to-filter-out-fraud-and-scam-calls,c3638308)). Nomorobo, a blocklist that is free on VoIP landlines ([comparison](https://fitsmallbusiness.com/call-blocker-app/)). RoboKiller ([vendor blog](https://robokiller.com/blog/best-paid-call-blocker-apps-us-2026/)). YouMail ([comparison](https://www.whistleout.com/CellPhones/Apps/best-spam-blocker-apps)).
- **AI-for-seniors startups.** These are the direct competitors. All are vendor claims, none tested, and their traction is unknown.
  - [CallClara](https://callclara.ai/) answers calls the senior does not pick up and emails the family a summary and transcript.
  - [Scammer Guardian](https://www.scammerguardian.com/blog/best-scam-call-blocker-for-seniors-2026) answers every unknown call and decides in 2 to 3 seconds.
  - [Gini Help](https://ginihelp.com/for-senior-living) screens unknown calls and also sells to senior living.
  - [Protect & Assist](https://www.einpresswire.com/article/955634557/protect-assist-launches-ai-call-screening-for-parents-phones-as-senior-fraud-losses-reach-7-7-billion) listens to the start of a connected call, can hang up and alerts family, at $49.99 a month.
  - [SafeCall.ai](https://safecall.ai/) offers screening, blocking and call summaries for families.

## Where GuardLine is actually better

- **Any phone.** It works through the carrier's call forwarding or a new number, so it can cover a flip phone or a landline. None of the phone-maker features can do that. There is a catch. On a phone with no "silence unknown callers" setting, her phone rings first and GuardLine only gets the calls she lets ring out, unless the family uses a new number (route B).
- **The family can see what happened.** The family gets a dashboard of stopped and cautioned calls, push alerts with no caller names or numbers in them, and voice messages from stopped callers. None of the OS features or carrier suites offer a family view. The startups claim to, so this is only better than the free options.
- **Fail open, written as rules in code.** A call goes through if the voice model drops or fails to start (within about 5 s), if our server crashes mid-call (`<Dial>` after `<Connect>`), and, once the Twilio-hosted backup is on, if the server is down. The same happens if the screener errors or takes more than 8 s, if 3 follow-up questions are used up, or if 75 s pass with no decision. Emergency claims are never blocked. Blocking needs a near-certain score and a named red flag (`src/core/decision.ts`). Tests cover these paths. None has been seen on a real call.
- **The caution whisper.** When GuardLine is unsure, she hears "Careful..." before the call connects. The warning reaches the person on the line, not just a relative's phone.
- **Open source and self-hosted.** Call records stay on a server the family rents in their own account (Fly.io by default); there is no GuardLine company that holds them. The call audio, and so what is said, passes through Twilio and OpenAI under their rules, and voice messages stay in the family's Twilio account until deleted. Anyone can read the rules that decide a call.
- **Her own consent.** Before her number goes live, GuardLine calls her and she presses 1 (or 2 to keep it off). The family can skip that call and turn it on anyway; GuardLine then asks her on the first call it puts through cleanly, so calls before that are screened without her yes. The default family view keeps nothing about calls that went through cleanly. None of the competitors were found to do this.

## Where GuardLine is actually worse

- **Setup.** It takes about an hour and three accounts with a card, compared with one toggle in iPhone or Pixel settings. Most families who need it most will not finish.
- **Cost per call.** About $0.03 to $0.11 per screened call and about $15 to $21 a month per person, against free OS features and $0 to $7 carrier tiers (estimate, unverified).
- **No carrier-level spam data.** It judges each call from one conversation. Carriers and Hiya/Truecaller see millions of calls and know a robocall number before it rings.
- **Forwarding is fragile.** It depends on carrier codes nobody has checked, on forwarding behaviour that is still an open question, and on Pixel's own advice not to mix screening with forwarding. Anyone holding her phone can turn forwarding off with one dial code. No check was found in the code that warns the family when forwarding stops; only the weekly summary's quiet-week note ("If it seems wrong, make a test call") hints at it.
- **Skilled scams mostly get through with a caution.** The spec says so plainly: with fail-open rules, a convincing scam usually rings through with a caution. A caller who says it's an emergency is always put through with a warning, and that includes the grandchild-in-an-emergency script. The promise is a warning, not a block.
- **No real-world measurements.** There is no catch rate, no false-block rate, no time-to-connect from real calls, and no family has used it. The only measure is a scripted red-team set of 208 invented calls with no real model (`docs/REDTEAM.md`): on calls written after the rules were tuned, keyword rules alone cautioned 17 of 20 scams and 1 of 17 ordinary calls, and no real caller was stopped. It shows the safety rules hold, not how well a real screener catches scams.

## What would change this verdict

1. **Real calls, no lost real callers.** At least 10 families run it for 30 days on real calls. Zero legitimate calls are lost, and every call that was stopped or hung up gets reviewed by the family.
2. **Setup a non-engineer can finish.** At least 8 of 10 non-technical family members finish setup and the test call in under 60 minutes with no help.
3. **Forwarding works on the real lines.** Tests on Verizon, AT&T and T-Mobile cell lines and at least one landline confirm that unknown calls reach GuardLine and saved contacts ring normally.
4. **People keep it on.** At least 7 of 10 families still have forwarding on after 90 days, and the older adult says she wants to keep it.
5. **Someone will pay above cost.** At least 10 families pre-pay for a hosted version at a price above the about $21 a month worst-case cost. The price would also have to cover support. A lawyer must also have answered the consent and liability questions in `docs/LEGAL-NOTES.md`.
