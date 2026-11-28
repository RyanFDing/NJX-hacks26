Psychologist research of GuardLine's three people (older adult, family setter-upper, innocent caller), project GuardLine, for turning the hackathon winner into a real product a family can set up in 15 minutes plus a free public demo.

# PSYCH-RESEARCH: the three people who matter

Written 2026-11-28 (PST, before the 19:00 deadline). Mode: research.
Labels: **measured** (a number from a study or product data), **reported** (what people or a source say they experienced, or a source's own claim), **my inference** (my reasoning; it can be wrong).

Evidence limits, stated first. (1) reddit.com, pirg.org, hothardware.com and connect.mayoclinic.org could not be fetched in this session (network allow-list), so I have no verbatim Reddit/AARP-forum quotes; where a forum post is cited it comes through a search summary of a news article, not my own reading of the thread. (2) Nothing I found measures how often clinic or pharmacy calls are lost to screening. (3) Hang-up figures for AI voices come from vendor-run surveys. (4) Dyad studies are small and about sensors and trackers, not call screening. Everything below should be read with that. Where this file says "no evidence found", that is the finding.

What the product does today, from the code (read, not guessed): the receptionist opens with "Hi there, thanks for calling. Who were you trying to reach today?" (`src/voice-session.ts:88`). It does not say it is automated. It is told never to say the protected person's name first and to end the call politely if the caller names someone unrelated (`:92`, `:109`). Alerts put the person's name and the caller's number and the screener's reasoning in the push text (`src/alerts.ts:23-50`).

---

## 1. The older adult being protected

**Arrival state (one specific person).** Margaret, 78, widowed, lives alone, a landline-style flip phone or an iPhone her son set up and she mostly does not touch. It is 10:40 on a Tuesday; she is in the kitchen with a cup of tea. The phone rings with a number she does not know. She gets several scam calls a week, so her first feeling is a flinch, and her second is "what if it is the pharmacy, or the hospital, or Linda from church on a new phone". Her attention is low and divided; she will give a call about 3 rings. She does not want to be rude, does not want to be told she is "being protected", and does not want her daughter reading about her calls. She is not stupid and is tired of being treated as if she were. (my inference, composite; grounded below)

**Motivation, in her words (reported/inferred).** Not "block scams". The job is "let me answer my phone without being afraid of it, and still hear from the people who matter". Value arrives the first time a scam call never rings her and a real call does, with zero taps from her.

**What the evidence says**
- Scam exposure is real and costly. **Measured:** adults 60+ reported about $3 billion lost to fraud in 2025, roughly five times 2020; six-figure losses were 6% of loss reports but 70% of dollars; the FTC estimates true losses are far higher because most victims do not report ([FTC older adults report Dec 2025](https://www.ftc.gov/system/files/ftc_gov/pdf/P144400-OlderAdultsReportDec2025.pdf), via [secondary coverage](https://ppc.land/older-americans-lost-3-billion-to-fraud-in-2025-ftc-tells-congress/)). **Measured (2024 data):** 41% of older adults who lost $10K or more to a business or government imposter scam said a phone call was the first contact ([FTC data spotlight, Aug 2025](https://ftc.gov/news-events/data-visualizations/data-spotlight/2025/08/false-alarm-real-scam-how-scammers-are-stealing-older-adults-life-savings)).
- Privacy and independence are one value to her, not two. **Measured (small qualitative):** in 28 interviews (18 older women, 10 adult children), privacy was the most-cited concern for both groups, and participants saw large overlap between privacy, independence, identity and freedom ([Berridge & Wetle 2019, Gerontologist](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6840614/); [study page](https://digital.lib.washington.edu/researchworks/items/0370bf3f-7bb3-402d-ad8a-3b8d9424318c)). Adult children preferred each technology more than their mothers did and underestimated the mothers' ability to understand it and the importance of involving them in the decision. Sample: low-income women with chronic conditions, and the tech was location trackers, in-home sensors and webcams, not phones.
- She may trade privacy for staying independent. **Reported (literature review summary):** older adults will trade privacy for the ability to keep living independently, and often do not want their children to worry or to have busier lives because of them ([PMC6452276](https://pmc.ncbi.nlm.nih.gov/articles/PMC6452276) as surfaced by search). My inference: she will accept screening she understands and controls; she will resent screening done to her.
- Guides for caregivers say the most useful setting is screening unknown numbers, because scam numbers change faster than blocklists ([Brevy caregiver guide](https://brevy.com/caregiver/stop-scam-calls-and-texts-elderly-parent), **reported**, a content site, not a study).
- Family code words are the standard advice for the grandparent/voice-clone scam ([FTC family emergency scams](https://consumer.ftc.gov/scams/family-emergency-scams); [AARP grandparent scam](https://www.aarp.org/money/scams-fraud/grandparent/)). **Reported:** experts also note people forget a code word under stress ([CBS News](https://www.cbsnews.com/amp/news/elder-scams-family-safe-word)). GuardLine is a phone-level filter, so it does not remove her need for the code word at the moment a grandchild "calls".

**Journey table (older adult)**

| Step | Thinks | Feels | Misreads / drops because | Fix |
|---|---|---|---|---|
| Told about it by her daughter (first contact, probably a phone call or a visit) | "She thinks I cannot cope." | Embarrassed, defensive | Hears "we are watching your calls" | Daughter's script (below) frames it as the *phone number being screened*, and names what the daughter will and will not see. Parent says yes out loud before setup. |
| Setup day: new number or forwarding | "Will my friends still reach me? Do I give out a new number?" | Anxious, confused | Gives up on a new number; or a friend gets "not in service" | Prefer carrier forwarding so her number stays hers; if a new number, a printed card for her fridge. Nothing she must do on the phone. |
| First real call from a stranger (pharmacy) | "Who is that voice?" (she is not the one on the line; the caller is) | Not applicable until she is told | She hears her pharmacist describe a "robot" asked questions and feels exposed | After a screened call connects, the bridge words are plain: "A call for you." |
| First scam call stopped | Does not notice | Nothing (the best outcome) | She never learns it worked | Weekly plain line to her, not only the daughter: "This week 6 calls were stopped; 2 were real people and went through." Measure whether she wants it. |
| A real call is blocked or delayed | "Why did Linda not call?" | Hurt, lonely, then angry at the product | Silent loss; she blames the phone or herself | Fail open on doubt (HANDOFF rule 9); daughter and she see a "missed because screened" list; one tap to trust that number. |
| Week two | "Is this still needed? I never see it." | Indifferent, or suspicious about what is logged | Turns it off or stops forwarding because it feels like surveillance | Her own off switch for the daughter's view of *real friends'* calls; see finding 3. |

**Return/quit (my inference):** nothing "brings her back"; she should not have to come back. The risk is the quiet quit: she or a visitor unplugs/unforwards it after one lost call from someone she loves.

---

## 2. The family member who sets it up

**Arrival state.** Dana, 45, daughter, two hours away, works, has two kids, not an engineer. It is 9:50 pm on a weeknight after another call in which her mother said "a man called about my Medicare and I gave him some numbers, I think it is fine". Dana is scared, a bit guilty about not being closer, and has about 20 minutes of attention. She will do the task if a page says "this takes 15 minutes", and she will quit at the first unexplained word: "Twilio", "webhook", "ntfy topic", "API key", "SIP". She is also afraid of the second failure: that she sets it up wrong and her mother misses a hospital call. (my inference, composite)

**Motivation.** "Make it stop happening to Mom" and "let me stop checking." Value moment: the test call appears on her screen and her mother's phone still rings normally. She needs that inside 15 minutes.

**Evidence**
- Adult children are the default tech support for parents, with strain. **Reported (surveys, some vendor-run):** a 2020 Australian study found 44% of older people seeking tech help went first to adult children, and many said the children lacked patience or willingness ([The Conversation via Phys.org](https://phys.org/news/2020-01-seniors-struggle-technology-kids-wont.html)); an AT&T survey of 30-to-38-year-olds found over 70% glad or relieved to help but 34% needing help themselves ([AT&T 2019](https://about.att.com/newsroom/2019/tech_caregiving.html)). These are old and partly commercial; treat as direction only.
- Adult children want the monitoring more than their parents do and underestimate the parents' understanding (Berridge & Wetle, above, **measured**, small sample). **Measured (Gerontologist 2019):** surrogate-decision-making family members weighted safety and physical health above autonomy and relationships more than the older adults did; the authors call for shared decision-making tools to prevent caregiver overreach ([Berridge et al. via search summary](https://pmc.ncbi.nlm.nih.gov/articles/PMC6452276)). My inference: Dana will want to see everything; the product should make the *kind* decision for her (see finding 3).
- Alert fatigue is real in monitoring but has not been measured for family call alerts. **Reported/measured, clinical:** up to 90% of critical-care alarms are false in some studies ([PMC7270842](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7270842/)); an elder-care alerting paper says caregivers can become desensitized, delay, or ignore even valid alerts ([PMC12608296](https://pmc.ncbi.nlm.nih.gov/articles/PMC12608296)); a dementia-caregiver monitoring study lists false alarms among barriers and found more alerts in month one only modestly associated with a better system review ([UMN](https://experts.umn.edu/en/publications/dementia-caregivers-experiences-and-reactions-to-remote-activity-/)). These are hospital or dementia settings, so how it transfers is **my inference**: GuardLine today sends a push for *every* screened call including "Call Cleared" (`src/alerts.ts:43`). At 5 unknown calls a day that is 35 pushes a week for a worried person who will mute it by week two.
- Ongoing, revisable consent is what the ethics literature asks for ([Designing for dignity, PMC12411420](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12411420/); [Springer 2023](https://link.springer.com/doi/10.1007/s41649-023-00256-3)), **reported** (conceptual papers, not trials).

**Journey table (family member)**

| Step | Thinks | Feels | Misreads / drops because | Fix |
|---|---|---|---|---|
| Lands on demo site | "Is this a scam site?" | Wary | Page looks like every "senior safety" ad | First screen: what it does in one line, a sample call clearly labelled sample, no countdown, no fear imagery. |
| Plays "Be the caller" | "Would this have caught the Medicare call?" | Curious, hopeful | Thinks the demo is the real thing | Label every call "sample"; show the call to the *legitimate* pharmacy too, so she sees it lets Mom's real calls through. |
| Reads costs | "Do I need a credit card and my own accounts?" | Suspicious of a trap | Surprise per-call bill | One plain sentence of real monthly cost with the provider link (HANDOFF G1/G8); say who is billed. |
| Creates accounts (telephony, model) | "I only wanted to protect Mom." | Overwhelmed | Drops at the first account form (my inference: highest drop-off step) | Ask for the fewest accounts; each step one screen, one thing, a "done" tick; never show a key or URL she must understand. |
| Asks Mom | "What do I say?" | Dreading it | Mom hears control | Provide the script (below) and a checkbox "Mom agreed on: [date]" that is *not* a gate to setup but shown in the dashboard. |
| Adds trusted numbers | "I do not have all her friends' numbers." | Guilty | Stops with 3 numbers; Mom's pharmacy and church are missed | Import from Mom's contacts on Mom's phone (with Mom), plus a "calls we let through" list to promote in one tap. |
| Test call | "Does it work? Will Mom's phone ring right?" | Tense, relieved | Test works on her own phone but not through Mom's carrier | Test from the daughter's phone to Mom's *real* number and confirm Mom's phone rings, with a human check. Say "I will call you now, did it ring?" |
| Week one alerts | "Another buzz." | Anxious then numb | Mutes ntfy | Default: push only for "blocked a likely scam" and "connected with a warning"; daily digest for the rest. |
| Week two | "Nothing happened; is it working?" | Doubt, or complacency | Cancels, or never looks again | Weekly one-line proof ("12 calls this week: 9 stopped, 3 let through, 0 missed that you flagged"). Evidence it did something, honest when quiet. |

---

## 3. The innocent caller questioned by a machine

**Arrival state.** Priya, a scheduler at a doctor's office, has 60 calls to make before lunch to confirm appointments. She dials Margaret's number from the clinic's main line, expecting a human or a voicemail. A voice asks "who were you trying to reach today?" She has no script for this and eight more patients to call. She hangs up after the second question and moves on; Margaret's appointment slot is given away. Other callers: a delivery driver at a door with a package (will hang up and leave a card), a home-care agency, an old friend on a new number, and a grandchild calling from a friend's phone, frightened, whose first words are "Grandma, it is me" (not Margaret's legal name). (my inference, composite)

**Evidence**
- Screening produces missed legitimate calls. **Reported:** Pixel 6 owners complained calls, including from a doctor's office about setting up appointments, were being declined without a missed-call notice ([HotHardware via search summary](https://hothardware.com/news/pixel-6-owners-fed-up-with-calls-blocked)); a reviewer says pharmacies, doctors' offices, delivery drivers and schools call from unsaved numbers and some callers hang up before the greeting ends ([Tech Advisor](https://www.techadvisor.com/article/3245344/pixel-11-call-for-me-sounds-amazing-until-you-get-blocked.html), [search summary of CyberGuy/Fox](https://www.foxnews.com/tech/make-unknown-callers-explain-why-theyre-calling)). Reviewers say legitimate callers like a doctor or delivery service "can identify themselves" with iPhone's screening, while one account found a delivery driver "just hangs up" ([MacRumors](https://www.macrumors.com/how-to/get-iphone-ask-callers-before-answer/), [Tom's Guide](https://www.tomsguide.com/phones/iphones/i-havent-answered-a-scam-call-in-months-this-hidden-iphone-feature-is-why), via search summaries). Nobody measured the rate; I found no study. The FCC and FTC themselves warn that blocking can catch legitimate calls ([FCC consumer guide](https://www.fcc.gov/node/239281); [FTC](https://consumer.ftc.gov/articles/how-block-unwanted-calls)).
- Platform screens are short and let saved contacts bypass them (Google [Call Screen help](https://support.google.com/phoneapp/answer/9118387); Apple's "Ask Reason for Calling" per MacRumors). GuardLine asks three things plus up to five rounds of follow-ups (README), which is heavier than the phone makers' flows. **My inference:** more questions means more hang-ups; HANDOFF G7 already asks to measure questions and time to connect.
- People hang up on AI voices. **Reported (vendor surveys, not comparable):** 22% would hang up immediately on AI ([Answering Service Care via Yahoo/Entrepreneur](https://www.entrepreneur.com/building-a-business/grow-your-business/this-global-survey-reveals-a-brutal-truth-about-ai-in-customer-service-heres-what-every-leader-needs-to-hear)); 31% in a separate 6,000-person customer-service survey; abandonment of roughly 25-30% with disclosed AI versus about 4% with humans in one write-up; a spokesperson said boomers were most prone to hang up, with no underlying data seen. Also: 73% unlikely to trust an AI voice assistant to make simple calls ([Clutch/Ciklum](https://www.mediapost.com/publications/article/336191/73-dont-trust-conversational-ai-voice-assistants.html)); 81% say voice assistants should declare they are robots ([CX Today](https://www.cxtoday.com/contact-center/why-ai-disclosure-could-make-or-break-customer-trust/)). Two things pull apart: callers say they want disclosure, and disclosed AI loses more of them. My inference: disclosure is still required (honesty rule; some states require consent to record), so the design job is to make the machine's first ten seconds short and clearly purposeful.
- Voice-clone scams make "it is me, Grandma" the highest-risk and highest-stakes real call. **Reported by the FTC:** a short clip is enough to clone a relative's voice; do not trust the voice; hang up and call the relative back on a known number ([FTC](https://consumer.ftc.gov/scams/family-emergency-scams)). So a real grandchild on a friend's phone looks exactly like the scam GuardLine exists to stop. There is no clean answer; see open questions.

**Journey table (innocent caller)**

| Step | Thinks | Feels | Misreads / drops because | Fix |
|---|---|---|---|---|
| Hears "Hi there, thanks for calling. Who were you trying to reach today?" | "Who is this? A person?" | Confused, suspicious | No disclosure, so a later "I am an automated assistant" reads as a trick (61% would feel uncomfortable on learning a voice was AI, **reported**, Clutch) | Say first: that it is an automated assistant, that it helps this person decide, how long (one question), then ask. |
| "Who were you trying to reach?" | "I dialled the number, you know who I want." | Irritated | Caller says a nickname, "Grandma" or "Mrs M"; the prompt hangs up on "completely unrelated" names (`voice-session.ts:92`) | Accept any relation word or any name; never end the call on name mismatch alone, route to the screener. |
| "And who am I speaking with?" | Fine | Neutral | Gives only first name | Accept it. |
| "What is this call about?" | "My appointment confirmation." | Neutral or rushed | Dumps a long reason, or hangs up if hurried | Let a short reason be enough; ask at most one follow-up for obvious low-risk reasons. |
| "One moment while I check on that" then silence | "Am I on hold? Did it drop?" | Doubt, abandonment | Long silent gap reads as the call dying; clinics hang up first | Fill the gap with one honest sentence ("Connecting you now" or "Still checking, one moment"), keep it under a few seconds, measure. |
| Connected, or blocked | Connected: relief. Blocked: "I am being treated like a scammer." | Insulted if blocked wrongly | Real caller blocked with no way to be heard | Never block on one weak signal; a blocked caller gets a way through ("If you are a real person who needs her, press 1 to leave a message / I'll tell her you called"). |
| The pharmacy's automated dialler | Recorded message talking to a machine | Nothing | Two machines talk | Allow-list the pharmacy and clinic numbers during setup; this is the cheapest fix. |

---

## The 5 findings that should change the plan

**1. The caller's first ten seconds must say it is automated, and never hang up on a name mismatch. Fix before anything else (BLOCKER).**
Today the greeting does not disclose an AI and the prompt ends the call if the caller names someone "unrelated" (`src/voice-session.ts:88-92`). The people most likely to say a "different" name are exactly the callers you want: a grandchild saying "Grandma", a nurse saying "Mrs M", a scheduler saying the patient's first name. Evidence: callers say they want disclosure (**reported**, 81%, [CX Today](https://www.cxtoday.com/contact-center/why-ai-disclosure-could-make-or-break-customer-trust/)); disclosed AI loses more callers (**reported**, vendor surveys); screening misses real doctor and delivery calls (**reported**, Pixel/iPhone coverage above). Change: put the disclosure first, remove the hang-up-on-name-mismatch rule so only the screener can block, and let the receptionist accept any name or relation word. Test: run the 20 legitimate scripted calls (G7) with a "Grandma" caller and a first-name-only scheduler, count questions and seconds to connect and calls ended by the machine; target zero mismatch hang-ups.

**2. Fail open and protect real calls is the product promise, so make "missed because screened" visible to both Mom and Dana. (MAJOR)**
Clinic and pharmacy calls come from numbers she has not saved, they hang up on machines, and no one measured how often (**reported**, no rate found). The harm of a lost doctor call is larger than the harm of a scam that rings through once (my inference). Change: during setup the daughter must add her mother's pharmacy, clinic and 3 closest people from Mom's own contacts before the test call; a "calls we let through but warned about" and "callers who hung up on the assistant" list sits at the top of the dashboard with a one-tap "trust this number"; after any hang-up before a decision, the default is a warning push and the next call from that number rings straight through once. Test: five parents, one week of replayed real-looking call logs; count how many "real" callers the parent can identify and recover; watch the number of real-caller hang-ups per week.

**3. Design consent with the parent as the owner, not just a user. (MAJOR)**
Adult children favour monitoring more and underestimate their parent's understanding (**measured**, Berridge & Wetle, small sample); the literature asks for ongoing, revisable consent (**reported**). The product today gives the daughter a dashboard with transcripts of every call, including friends' calls. Change: the setup requires a first screen the *parent* sees (or hears from the daughter) with three plain sentences and a "Mom agreed" record; the parent can pick "Dana sees: scam calls only / everything"; trusted-friend calls are never transcribed; the parent has a yes/no per-item control and a way to stop it (a printed number to call or a physical switch is out of scope). Words in the next section. Test: show five older adults (and their adult children separately) two versions of the dashboard summary, "every call" versus "scam calls only"; ask each to say, in their own words, what the other person sees; track whether the parents say they would keep it on.

**4. Alerts: default to quiet; send fewer, plainer, safer pushes. (MAJOR)**
Every screened call triggers a push today, including "Call Cleared", with the parent's name, the number and the screener's reasoning in a topic that anyone can guess (`src/alerts.ts:23-50`). Alarm fatigue is established in hospital and dementia settings (**measured/reported**, above); for family call alerts it is **my inference**, but the failure mode is concrete: mute by week two, then miss the one urgent alert. Change: default pushes only for "stopped a likely scam" (once per caller number per day) and "connected with a warning"; "cleared" calls roll into a weekly summary; push text says only that something happened ("GuardLine stopped 1 call for your mother. Open to see"), with no number, name or reasoning. Test: for each of 10 families, count mutes and the median time to open an urgent alert in weeks one and three; a drop in open rate between weeks of more than half means the default is too loud.

**5. Setup is the make-or-break step for Dana: one parent-facing conversation, one test call to Mom's real phone, the fewest accounts she has to understand. (MAJOR)**
The family member is a worried non-engineer with about 20 minutes of attention who will leave at the first unexplained term (my inference); adult children already carry the tech-support load and some resent more of it (**reported**, The Conversation/AT&T, partly vendor-run). The old guides for call blocking all say "save the doctor and pharmacy numbers" first (**reported**, Brevy; FCC/FTC false-positive warnings). Change: ordered steps with "done" ticks; first screen is the conversation with Mom (script below); trusted contacts before the test call; the last step is a test call from Dana to her mother's real number that asks Dana and, by phone, her mother "did it ring?"; show the real monthly cost on the first screen with the provider link. Test: time five non-engineers with a prototype, no help; target at least 4 of 5 finish inside 15 minutes and each says in one sentence what to do if Mom's phone does not ring.

---

## Words to use and avoid

Tone: plain, short, calm. No humour on the call, none in alerts. No fake urgency in push text. Everything that talks to a stranger says what it is.

**Spoken receptionist lines (the caller's side)**

| Moment | Use | Avoid | Why |
|---|---|---|---|
| Open | "Hello. This is an automated assistant. I help [Margaret] decide which calls to put through. It takes under a minute. Who is calling, please?" | "Hi there, thanks for calling. Who were you trying to reach today?" (no disclosure) | Disclosure up front; 81% want it (**reported**). Do not say the protected person's name first if the safety rule stays; use "the person you called" instead of a name. |
| Name | "Thank you. And what is your name?" | "Who am I speaking with?" (sounds like an interrogation) | Plain, one question at a time. |
| Reason | "What is it about, in a few words?" | "What is this call about today?" (feels like a form) | "In a few words" cuts rambling; short reasons are enough. |
| Holding | "Thank you. Connecting you now." or, if slower, "One moment, still checking." | Total silence; "Let me check on that for you" (implies a judgment) | A silent gap reads as a dropped call. |
| Forward | "Putting you through." | "You have been approved." | The caller should not feel graded. |
| Cannot decide | "I cannot be sure, so I will connect you. She may ask you to confirm who you are." | "We have flagged this call." | Honest about the doubt without insulting the caller. |
| Block | "I am not able to put this call through. If you are a person who needs [her], please leave your name and number after the tone." | "Your call has been identified as a scam." / any accusation | A wrongly blocked caller needs a way back; an accusation to a real clinic is an insult. |
| Never say | "scam", "fraud", "suspicious", "verify your identity", "for your protection" | | These words are the accusation. The caller is not the suspect, the call is being checked. |

**Alert text (the family side)**

| Use | Avoid |
|---|---|
| "GuardLine stopped 1 call for your mother. Open to see." | "SCAM BLOCKED", "URGENT", rotating-light tags, any exclamation marks |
| "A call came through with a caution. Open to see." | "Suspicious call connecting to Margaret Smith", the number, the caller's name or the screener's reasoning in the push (ntfy topics are guessable; HANDOFF G5) |
| Weekly: "This week: 14 calls checked. 9 stopped. 5 put through. 0 callers hung up before we could decide." | Daily "Call Cleared" pushes; "Trust score: 0.83" (a number that looks precise and invites false certainty) |
| "She said it is fine to see scam calls. She asked not to see friends' calls." | "Monitoring", "surveillance", "your parent's activity" |

**Words for Dana to say to her mother (put on the first setup screen, not hidden)**
- Use: "Strangers will hear a machine ask who they are before the phone rings. Your friends and the pharmacy will not be asked anything. You can turn it off any time, and I will not see your friends' calls unless you say so."
- Avoid: "This is for your own safety", "so I can keep an eye on you", "you can't tell the difference", "after what happened".

---

## Who each recommendation backfires for

| Recommendation | Backfires for | How |
|---|---|---|
| Disclose "automated assistant" first (finding 1) | Callers who hang up on any machine (22 to 31% in vendor surveys, **reported**); clinic staff with 60 calls to make | More real calls lost than with a human-sounding voice. Mitigated only by shortness and allow-listing; nothing here removes the cost. A caller who is a scammer will not hang up on a machine. |
| Remove hang-up on name mismatch (finding 1) | Margaret, if a scammer uses that gap to be passed to the screener who is fooled | The screener gets more work and any model error becomes a "warn and connect". Fail-open accepts that cost deliberately. |
| Quiet alerts, weekly digest (finding 4) | A family whose parent is being targeted *right now* | A scam that gets through "with a caution" arrives as a quiet entry, not a loud one; if the warning push is muted too, the family finds out late. A parent in the middle of a scam call wants the loud one. |
| Per-item consent, "scam calls only" view (finding 3) | A daughter whose mother has early dementia and cannot judge the settings | Safety may require the daughter to see everything; the control that protects dignity for one parent withholds safety from another. The product cannot judge capacity; this needs a human and possibly a lawyer. |
| A "Mom agreed" record (finding 3) | Mom, if Dana ticks the box without asking | The record becomes a false claim of consent. It should be something Mom sees or says, not a checkbox Dana controls. |
| Allow-list the pharmacy and clinic first (finding 2) | A clinic or pharmacy that changes its outbound number (clinics often use several lines, my inference) | The real call is screened after all; Mom believes they are safe. The "hung up on the assistant" list is the backstop. |
| Weekly proof summary (finding 5) | A quiet week | "0 stopped" reads as "it does nothing" and she cancels. The line must report honestly and may say "no scam calls this week" as good news. |
| One test call to Mom's real phone (finding 5) | Mom, who is woken or startled by an unknown test call at an odd hour | Dana must tell her mother when it will happen, in the script. |
| Offering carrier forwarding so her number stays hers (setup) | A parent on a carrier or plan where forwarding is unreliable or off by default | Calls silently bypass screening and the family thinks she is protected. The test call must prove the route, not just the number. |

---

## Open questions

1. How many real callers hang up in the first ten seconds of a disclosed assistant, split by caller type (clinic, delivery, family)? Nobody has published this; the scripted G7 tests will give a first number, and a real pilot a second.
2. Will the pharmacy's and clinic's own automated dialler talk to GuardLine at all? If a machine cannot answer "who are you calling", it fails and the pharmacy gets nothing. Allow-listing may be the only path; need the numbers.
3. The grandchild on a friend's phone saying "Grandma, it is me": the FTC says do not trust the voice, and a real emergency looks the same. What should the receptionist ask that a real grandchild can answer in five seconds and a cloned voice cannot? (The family code word has known weaknesses under stress, **reported**.)
4. How much of her call history does Margaret think her daughter can see, and how much is she comfortable with? There is no measured answer for phone screening specifically; the nearest evidence is about sensors and trackers.
5. Who is told? If a visiting friend or a carer answers Margaret's phone, do they know the number is screened?
6. Recording consent: some US states need every party's consent. Questions for a lawyer go in `docs/LEGAL-NOTES.md` (HANDOFF G7); I give no legal conclusions.
7. Alarm fatigue for *family call alerts* has not been measured; the numbers cited are from hospitals and dementia care. Needs a ten-family pilot.
8. Can older adults and their children be reached for the five-person tests above? That is a task for Ryan, not this session.

---

Not done as worded: no verbatim Reddit, AARP-forum or app-store review quotes (reddit.com and some other hosts were not reachable here; the "own words" evidence is secondhand via news and search summaries and is labelled **reported**); the full set of requested apps' reviews (RoboKiller, Truecaller, Nomorobo, T-Mobile Scam Shield) turned up no first-hand complaints in search, so none are cited. Vault copy written to `~/vault/raw/psych-2026-11-28-guardline-three-people-research.md`.
