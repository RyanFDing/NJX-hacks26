VERDICT: CHANGES (17)

# Psychologist review: GuardLine launch kit (pitch deck, demo scripts, VERDICT, QA, public demo site)

Mode: review. Written 2026-11-28, PST, before the 19:00 deadline. Reviewed: `launch/deck/index.html` (12 slides), `launch/DEMO.md`, `launch/VERDICT.md`, `launch/QA.md`, `site/index.html`, `site/app.js`. The brief said `launch/site/`; the site lives in `site/` (built output is what `npm run build:site` makes). I ran `npm run build:site` and `scripts/check-site.mjs --shots` (all checks passed) and looked at the 390 px screenshots: home, sample calls, one stopped call, be-the-caller, how-it-works. I also ran the stage script's three typed lines through `scanRedFlags` and they trigger the caution as DEMO.md says. Not seen: dark mode, the result screens for the pharmacy and hospital runs, the deck on a projector, any real phone audio.
Labels: **measured** (I ran it), **reported** (in the repo's research files), **my inference**. Nothing here is measured on real viewers.
Count: 3 BLOCKER, 7 MAJOR, 7 MINOR.

## Arrival states

- **Judge or investor.** Has seen forty decks today, gives this one three minutes. Will ask two questions of any "AI protects seniors" pitch: "does it work on a real call?" and "why not iPhone's free screening?". Rewards a team that says its own limits first. Punishes one whose claim is later found stronger than its evidence.
- **Friend in a group chat.** Tapped a link on a phone, probably on a sofa, with ten seconds. Wants to know what it is and to poke it. Will play the caller and try to fool it. Has no idea what "the model" or "an OpenAI key" is.
- **Margaret, 78, inside the pitch.** Fictional. Appears only as the person the pitch is about. The deck should let her be a competent person with a reason for what she does.

## The hard part, said plainly

The kit is, on the whole, unusually honest: sample runs are labelled, money is labelled estimate on slides 10 and the site, and slide 7 admits two paths need a real-phone test. The weak spots are all in the spoken words (DEMO.md) and in three deck lines, because the team wants the pitch to sound finished and the person judging it will reward "finished". Where the spoken line is stronger than the slide beside it, the judge hears the spoken line. That is where HANDOFF rule 8 is broken.

## What I checked against HANDOFF rule 8

| Claim | Where | Status |
|---|---|---|
| Sample runs labelled | slide 4, site (banner, tag, per-call "Sample") | Good |
| Prices labelled estimate | slide 10, site "What it costs", home | Good on screen; broken in speech: B2 |
| "Model reads it" | video 5, stage 1:10 | Scripted answer, spoken as live: B3 |
| Real call taken at hackathon | slide 8 | Not supported anywhere: B1 |
| Every fail-open path tested | stage 2:25 | Slide 7 says two need a real phone: M1 |
| Any phone, flip phone, landline | slide 3, 11 | Open question in SPEC and VERDICT: M3 |
| $3,000 median loss | video 2 | Unverified, spoken as fact: M5 |
| Consent by her press 1 and press 2 | stage 2:40 | Matches `lines.ts` (press 2 exists now) |

---

## BLOCKER

### B1. Slide 8 (and slide 1): "The hackathon build did [take a real phone call], on stage" and "This deck is the finished product"

- **What the person experiences.** The investor reads "It's live" in a 46 px headline, then in 14 px grey: "the finished product has not yet taken a real phone call. The hackathon build did, on stage." `launch/VERDICT.md` says the opposite of the second sentence: the hackathon demo dashboard "ran on seeded fake calls". Nothing in the repo (HANDOFF, SPEC, DECISIONS) supports a real call on stage. A judge who knows the hackathon, or who reads VERDICT, sees the deck say something the repo does not back. That one line makes every other number on the slide suspect. Slide 1's "This deck is the finished product" reads as "the product exists and runs".
- **Evidence.** Repo contradiction (**measured**: grep of docs, HANDOFF, README found no real-call record). Effect on trust: **my inference**.
- **Fix, exact words.** Slide 8 small line: "Honest status: the finished product has not yet taken a real phone call. The hackathon version was shown with sample calls." (If Ryan can show a real stage call happened, put in the real fact instead.) Slide 1 small line: "First place, NJX × 1435 Capital hackathon, April 2026. This deck describes the finished product. It has not yet taken a real call." Move that status sentence up on slide 8, directly under the URL, same size as the bullets.
- **Test.** Hand slides 1 and 8 to two people and ask "has this taken a real phone call?". Both must answer "not yet".
- **Backfires for:** nobody; it costs a little drama.

### B2. DEMO.md video line 11 and stage 2:40: "about twenty dollars a month at today's list prices" / "cents a call ... at list prices"

- **What the person experiences.** The viewer hears a price said as fact and "today's list prices", which says someone looked them up today. COSTS.md says every unit price came from search summaries, and the pricing pages were never opened. On the video, line 11 shows the "Be the caller" page and the URL, not the cost table, so the "estimate" label is not on screen when the number is spoken. On stage the slide 10 label is up, but the speaker's words still say "list prices".
- **Evidence.** HANDOFF rule 8 and `docs/COSTS.md` header (**measured**).
- **Fix, exact words.** Video 11: "Open source, runs on your own accounts. My estimate is about twenty dollars a month for five unknown calls a day. The prices behind it are from search summaries and I haven't checked them yet. Try being the caller yourself." Stage 2:40: "By my estimate, cents a call, about twenty dollars a month for five unknown calls a day. I haven't checked the pricing pages yet. It's open source; a family sets it up in about an hour, with Mom beside them, and she confirms it herself by pressing 1, or turns it off with 2." Also show the slide 10 table in video 11 instead of only the URL.
- **Test.** Read the new lines aloud to someone and ask "did he check the prices?". They must say no.

### B3. DEMO.md video 5 and stage 1:10: "A model reads that, but code decides" / "With a model, here's the same call"

- **What the person experiences.** The viewer thinks a live model just judged the grandson call. On screen it is a scripted caller with a pre-written model answer run through the real decision rules (slide 4 and the site both say so in small print). The red "Stopped" is the product's best moment, and it is the moment where the spoken line claims more than ran. Stage 1:10 just showed the offline mode putting the same call through with a caution, then says "with a model, here's the same call". A sharp judge will ask "did a model really say that?".
- **Evidence.** `site/app.js` `scriptedJudge` (**measured**); rule 8.
- **Fix, exact words.** Video 5: "He asks for bail money and says don't tell Mom. In this sample the model's answer is pre-written, but the rules that turn it into a decision are the real ones: stopping a call needs a near-certain score and a named reason." Stage 1:10: "With no model, the rules can only add a caution; they never stop a call on keywords alone. In the real product a model judges it. Here is a sample run, the model's answer pre-written, through the same decision rules."
- **Test.** After the demo, ask two people "was a live model running?". Both must say "no, it was a sample".

---

## MAJOR

### M1. Stage 2:25 "We test every one of those paths" and video 10 "If GuardLine breaks, the call rings through"

- **What the person experiences.** Says "every". Slide 7, shown at that moment, says: "The server-crash and fallback paths still need a real-phone test." The judge reads the slide and hears the opposite. Video 10 states the fail-open result as a fact for the whole product, and "It never blocks on a guess" is a design rule, not an observed result.
- **Evidence.** Slide 7 footer, QA #7 (**measured**).
- **Fix.** Stage 2:25: "If the server dies mid-call, Twilio is set to ring her anyway. If the model is slow, it rings her with a caution. Each of those paths has an automated test. Two of them still need a real-phone test." Video 10: "GuardLine is built so that if it breaks, the call rings through. It is built never to block on a guess."
- **Test.** Slide and speech should say the same count of untested paths.

### M2. Slide 2 headline and the whole deck: Margaret is blamed in the headline and never has a voice

- **What the person experiences.** (a) Slide 2's headline, "Mom, what did you tell him?", is the family's accusation, in 44 px. A 70-plus viewer or a viewer with a parent hears a scold. `docs/PSYCH-RESEARCH.md` reports adult children underrate their parents and want monitoring more than parents do; this line performs it. It also frames the scam as her mistake, which is the guilt the product is trying not to create. (b) "She doesn't want an app" speaks for her. (c) Slides 1 to 12 never say she agrees. The product has her press 1 to keep it or 2 to turn it off (`lines.ts` `consent`), and the dashboard says "Not confirmed by her yet". The pitch drops its best dignity feature, and slide 1 ("answers the phone for your mom", "You see every stopped call") reads as surveillance of a passive person. The site home does the same: "answers strangers for your mom or dad", "You see every stopped call", and no word that she says yes first.
- **Evidence.** `docs/PSYCH-RESEARCH.md`, `docs/reviews/PSYCH-SPEC-AUDIT.md` (**reported**); the reading of the headline is **my inference**.
- **Fix, exact words.**
  - Slide 2 headline: "She picks up because it might be the pharmacy." Slide 2 paragraphs: "Your mother lives two hours away and answers every call, because it might be the pharmacy or the doctor. Twice this month a caller said he was from Medicare. Once he said he was her grandson." / "You can't screen her calls, and 'don't pick up' would mean she misses the doctor."
  - Slide 3, add under the flow: "She decides. On the first screened call she hears who set it up and presses 1 to keep it or 2 to turn it off."
  - Site home facts list, add as first bullet: "**She says yes first.** The first time, your parent hears who set it up and presses 1 to keep it or 2 to turn it off."
- **Test.** Show slide 2 to five people over 60 and five adult children; ask "who looks careless here?". Predict: none say the mother.
- **Backfires for:** a viewer who wanted the emotional "Mom, what did you tell him?" hook; the pharmacy line is a quieter hook, so check it holds the first 10 seconds.

### M3. Slide 3, slide 11 and DEMO: "Works on any phone, flip phones and landlines included ... her phone silences unsaved numbers"

- **What the person experiences.** The judge hears universal coverage. VERDICT and SPEC say the opposite in places: a flip phone has no "silence unknown callers" setting, so her phone rings first and GuardLine only gets calls she lets ring out unless the family uses a new number; the carrier codes are unchecked; whether a silenced iPhone call triggers carrier forwarding is the spec's first open question. A judge who has worked on telecom will stop trusting you here.
- **Evidence.** `launch/VERDICT.md` "Any phone" and "Forwarding is fragile" (**measured**: repo text).
- **Fix, exact words.** Slide 3 last paragraph: "Saved numbers ring straight through, untouched. Meant for any phone, flip phones and landlines included, through carrier forwarding or a new number. Forwarding on real carriers is not yet tested." Slide 11, GuardLine line: "any phone (carrier forwarding, not yet tested on real lines), fail-open by design, ...".
- **Test.** Ask a viewer "which phones has this been tried on?". Right answer: none yet.

### M4. DEMO.md video line 1: "This is my friend's mom. Fictional, but you know her. She answers every call, in case it's the pharmacy."

- **What the person experiences.** "Fictional, but you know her" invites the viewer to fill in a stereotype of a confused old woman. "So scammers reach her too" puts the cause on her. Calling her "my friend's mom" blurs real and fictional on a video that exists to prove it is sample data.
- **Evidence.** **My inference**; the stereotype risk is named in `docs/PSYCH-RESEARCH.md` (**reported**).
- **Fix, exact words.** Line 1: "Meet Margaret, seventy-eight. She's fictional. She answers every call, because it might be the pharmacy." Line 2: "Scam callers dial everyone, and when a scam starts with a phone call, the median loss for people over sixty was about three thousand dollars, as the FTC reported it." Stage 0:10: "Margaret, our fictional example, answers every call in case it's the pharmacy. 'Don't pick up' means she misses the doctor."
- **Test.** Ask three viewers to describe Margaret in one word; "confused" or "helpless" means the line failed.

### M5. DEMO.md video 2: the $3,000 stated as fact

- **What the person experiences.** "The median loss for people over sixty was three thousand dollars last year." The slide labels it as read through press coverage; the voice says it as a fact. The checklist at the bottom of DEMO.md itself says "open the PDF before quoting".
- **Evidence.** DEMO.md claims checklist, slide 2 source line (**measured**).
- **Fix.** Either open the FTC PDF and quote it, or use the words in M4 line 2 ("as the FTC reported it", with the slide's caption on screen reading "read through press coverage"). Do not say "last year" until the report's year is confirmed.
- **Test.** The number appears with its label in the same frame it is said in.

### M6. Slide 1, slide 5: "Scams get stopped ... Real callers get through" and "No accusations, ever"; slide 5 omits the biggest limit

- **What the person experiences.** Slide 1 promises scams are stopped or cautioned and real callers get through. VERDICT and the site's "Honest limits" say a careful scammer is mostly put through with a caution, and some real callers hang up on any automated assistant. The site tells the friend this; the deck, which the investor sees, does not. The investor then finds it in VERDICT and wonders what else the deck left out. "Ever" is also an absolute the product cannot guarantee (a caller can say "I'm not a scammer" and so on, and a hold or stop is still an accusation to some).
- **Evidence.** `launch/VERDICT.md` "Skilled scams mostly get through with a caution"; site "Honest limits" (**measured**).
- **Fix, exact words.** Slide 1: "Callers she hasn't saved hear an automated assistant first. Likely scams are stopped, or ring through with a spoken caution. Callers who answer the three questions are put through. You see every stopped call." Slide 5, third bullet: "The innocent caller hears three polite questions and 'Putting you through now.' They never hear the word scam." Slide 5, add a fourth bullet: "A careful scammer may still be put through, with the caution. That is the price of never stopping a real hospital call."
- **Test.** Ask a viewer "what happens to a clever scammer?". Right answer: "she gets a warning, but it may still ring."

### M7. Slides 10 and 11: the investor's first two questions are answered with "never" and no comparison

- **What the person experiences.** Slide 11 says phones screen "never for the family" (from search summaries, labelled elsewhere on the slide, but this sentence is absolute) and carriers "label spam". It does not say that built-in screening is free and carrier tiers cost about $3 to $7 a line, so GuardLine at $19 to $21 is several times more expensive. VERDICT says so. QA #1 and #14 answer it well; the deck does not. The investor asks "why not the free one?" at slide 10 and gets silence until Q&A.
- **Evidence.** `launch/VERDICT.md` price table (**reported**: search summaries); my reading of the investor's question is **my inference**.
- **Fix, exact words.** Slide 11, bullet 2: "Phones screen for their owners now (iPhone, Pixel), for free. They do not cover flip phones or landlines, and I found no family view." Slide 10, add a muted line under the table: "For comparison (search summaries): built-in phone screening is free; carrier call filters about $3 to $7 a line. GuardLine's reason to exist is flip phones, landlines and the family view, not price."
- **Test.** Ask an investor-type viewer "what is the cheaper alternative?". The slide should answer before they ask.

---

## MINOR

### m1. Slide 9: the big "0" and "≤ 1" read as real-world results
The kicker says "Scripted tests", but the numerals are 80 px and the word "scripted" is in the card text only for the first one. Fix: card 1 "emergency callers stopped across every scripted emergency call (invented calls)"; card 2 "follow-up question at most, for each scripted real caller". Also check "160+" against the real `npm test` count before the stage.

### m2. Slide 11 bullet 3: "Scams moved to the phone and got personal: cloned voices, 'grandson in jail'"
Unsupported trend claim with a fear note, and QA #9 says GuardLine does not detect cloned voices. Fix: "Scam calls now imitate relatives ('grandson in jail'). GuardLine does not detect cloned voices; the family code word still matters."

### m3. Slide 8: "Paste your own OpenAI key to run the real screener"
A presenter inviting a room to paste an API key on a phone. The site hides it under "Advanced"; the slide should too. Fix: "Optional, advanced: run the real screener with your own OpenAI key (kept in the tab only)."

### m4. Site "Be the caller": ten scripted scenarios come before "Type your own" and the start button is below an "Advanced" fold
The friend who wants to try to fool it has to scroll about 1,400 px on a 390 px phone. Evidence: screenshot `site-try.png` (**measured**). Fix: add under the intro line: "Want to try to fool it? <a href="#own-title">Type your own call</a>." Also change "Who judges your call?" to "Who decides?" and "No model: keyword rules only" to "Simple keyword rules (no AI)".
Test: time from page open to the first typed reply; target under 20 seconds.

### m5. Stage 1:50, hospital sample: the nurse's caller experience
"We choose the nurse" is the right trade and a good line. Add the dignity half: "The nurse hears nothing different. Only Margaret hears the caution, and a spoken caution before a call about her son is a cost we accept." The product choice is fine; the pitch should say who pays for it.

### m6. DEMO.md optional live-call beat: "show the dashboard entry, which will say 'put through with a caution'"
A promise about an untested path. Fix: "...which should say 'put through with a caution'. If it says something else, say what it says."

### m7. Money ranges differ across the kit
Deck and site say $19 to $21 (all put through); QA #4 and VERDICT say $15 to $21 (realistic mix to worst case). Both are estimates, but a judge comparing documents sees two numbers. Fix: on slide 10 and the site add "($15 with a realistic mix)", or state "up to about $21" everywhere.

---

## Portrayal check (what I found good and should not lose)

- The innocent caller: slide 5's "three polite questions and 'Putting you through now'", video 7 "The caller never hears the word scam", the site's "Some real callers hang up on any automated assistant. Save the numbers that matter" are respectful and honest.
- The older adult: "Saved numbers ring straight through" and "only she hears" the caution give her the warning directly rather than only telling the family. Keep it. M2 is about adding her consent and removing blame, not about the tone of the product, which is plain and non-alarming.
- The family member: no guilt copy anywhere except slide 2's headline. The site and the how-it-works page are plain, with no countdown, scarcity or fear statistics beyond the FTC figure (M5).
- The site first screen, on a phone: banner "Demo with sample data. Every call on this site is fictional" is first, the lead says what it does in one paragraph, the primary button is the best moment, and the price carries "estimate". Passes for a friend who gives it ten seconds. M2's site bullet and m4 are the only changes.
