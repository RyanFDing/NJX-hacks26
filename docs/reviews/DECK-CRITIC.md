VERDICT: No, not as it stands: the problem lands and the safety design is the most careful I will see today, but the demo is a pre-written text chat for a voice product, the stage script never shows the ask or a team, and the "why not just use my iPhone" answer is buried in small print on slide 11. The top four fixes below could move it into the top 3.

# GuardLine deck: a tired judge's critique

Reviewed 2026-11-28, about 04:25 PST: `launch/deck/index.html` (12 slides, read as source) and `launch/DEMO.md`. I checked the claims against `README.md`, `docs/SPEC.md`, `docs/COSTS.md`, `docs/REDTEAM.md`, `launch/VERDICT.md` and `launch/QA.md`, and briefly against `docs/AUDIT.md` and `site/`. I did not open the deck in a browser, so the density notes come from word counts and font sizes in the CSS, not from looking at the slides.

Quoted lines in "Judge, in the moment" are my own reaction. Fixes are the smallest change I could find: replacement words or a new slide order.

---

## Findings, ranked by points lost

### 1. The demo moment is a scripted text chat, and the live part ends in an anticlimax (slide 4; DEMO.md 0:45 to 1:30)

**Judge, in the moment:** "OK, you're the scammer, you type 'bail money, don't tell Mom' and... it puts the call through with a caution? Because there's no model? Then you tap a *different* button and a pre-written answer says 'Stopped'. So I never saw the real thing stop anything. And it's a phone product, but I never heard a phone."

**Why it lands:** This is the one moment I will remember, and right now it shows two things: the live path doesn't stop the scam, and the "Stopped" result is labelled "Scripted caller and pre-written model answer". Being honest about it is right. But the order makes the product look weaker than it is. Also, the demo button says "Hear a scam call get stopped", yet `site/` has no audio at all (no `speechSynthesis`, no audio files). A judge who taps "Hear" and gets silent text bubbles feels misled.

**Smallest fix:**
- Run the real screener live. The demo already has "Advanced: use your own OpenAI key" (SPEC, demo walkthrough step 4). Paste the presenter's key before going on stage, then let a judge call out the scam line while you type it. Whatever comes back, "Stopped" or "Put through with a caution", it is a real result. Rehearse it five times so you know what to expect.
- Change the 1:10 line to: "That's the real screening model, live, on a line one of you just gave me. Same decision code that runs on her phone."
- Read the bubbles aloud in two voices: the presenter as GuardLine, a teammate as the "grandson". A voice product needs voices in the room.
- If any real test call works before 19:00, do the "optional live-call beat" and put a phone on speaker. A phone ringing on stage beats any slide. If no test call has worked, don't attempt it.
- On slide 4, change the footnote "Try it: the 'Hear a scam call get stopped' button on the demo." to "Try it: 'Hear a scam call get stopped' on the demo (text, sample run)". Better still, rename the button "Watch a scam call get stopped".

### 2. The stage script never shows the ask, the numbers or the competitor slide (DEMO.md; slides 9, 11, 12)

**Judge, in the moment:** "And... it ends on a URL. What do you want from us? Who are you?"

**Why it lands:** The 3-minute script uses slides 1, 2, 3, 7, 10 and 8, in that order. Slides 4, 5, 6, 9, 11 and 12 never appear on the projector. The ask (slide 12) and the differentiation (slide 11) are the two slides that decide prize rankings, and the closing beat skips both.

**Smallest fix:** New stage order, same 3 minutes:
- 0:00, slide 1.
- 0:10, slide 2.
- 0:30, slide 3.
- 0:45, the live demo (fix 1).
- 1:30, slide 5, the caution she hears.
- 1:50, the dashboard.
- 2:05, the new comparison slide (fix 3).
- 2:20, slide 7, the fail-open table, said in one line.
- 2:35, slide 12, the ask, with the URL and a QR code added to that slide.

Drop slides 6, 9 and 10 from the spoken run and keep them for Q&A. Cut the 2:40 money line to "Cents a call, paid by the family, about twenty dollars a month." The current 40-word line does not fit into 15 seconds.

### 3. "Why not just use my iPhone?" is my first question, and the answer is buried (slide 11, 14px card)

**Judge, in the moment:** "iOS 26 already asks who's calling and why. Pixel already does this. Next."

**Why it lands:** I think this by slide 3, and the answer waits until slide 11, in `.small` text, after "Why now". Then the "GuardLine" line lists "any phone" and "$20 a month at cost". But CallClara also answers calls the senior doesn't pick up, so "any phone" doesn't set GuardLine apart from the startups. And "$20 a month" loses to "free". The differences that are actually unique get one comma each: she hears the caution herself, she gives her own consent, the rules are public code, the data stays on the family's own server.

**Smallest fix:** Make a new slide 4 from the slide 11 card: a three-column table under the title "Built-in screening protects the phone. GuardLine protects her."

| | iPhone / Pixel | AI-for-seniors startups | GuardLine |
|---|---|---|---|
| Flip phone or landline | No | Some | Yes, via call forwarding |
| Family sees stopped calls | No | Yes | Yes, plus voice messages |
| She hears a warning before a doubtful call | No | Not found | Yes |
| She confirms it herself | n/a | Not found | Yes, presses 1 |
| Rules you can read | No | No | Open source |

Footnote: "Competitor features from public product pages; not tested by us." Then cut slide 11 down to the three "Why now" bullets, or merge them into slide 2.

### 4. No team, and "First place, April 2026" raises a question the deck never answers (slide 1)

**Judge, in the moment:** "You already won with this? Then what did you build since April? And who are you? I never saw a name or a face."

**Why it lands:** No slide names the team, their roles or why they care. "First place" without "since then" reads like a re-pitch. The real story since April is strong, and the deck leaves it out. `docs/AUDIT.md` found the winning build had no login on any API route and no Twilio signature check, and it was built for one person only. The finished product fixes all of that, adds fail-open on every path, guided setup and a public demo. That is the closest thing to traction they have.

**Smallest fix:** Replace the slide 1 line "First place, NJX × 1435 Capital hackathon, April 2026. This deck is the finished product." with:

> "Won first place at NJX × 1435 Capital, April 2026. Since then: audited our own winning build, closed its open dashboard and forgeable webhooks, and made every failure ring her phone. Built by [name], [one line on why]."

Use real names. If there is a true family story behind the project, put it here. If there isn't, leave the "why" out.

### 5. "Works on any phone, flip phones and landlines included" is stronger than the product (slide 3)

**Judge, in the moment:** "Any phone? My mom's flip phone has no 'silence unknown callers' setting."

**Why it lands:** The deck states this as fact, but it depends on things nobody has tested:
- The carrier forwarding codes were never checked against the carriers' own pages.
- SPEC's first open question is still unanswered: does a silenced iPhone call trigger no-answer forwarding at all?
- VERDICT says that on a phone with no silencing setting, her phone rings first and GuardLine only gets the calls she lets ring out.

A judge who knows phones will catch this, and one caught overclaim makes me doubt every other claim. The sentence is also hard to follow: "her carrier forwards calls she doesn't answer, her phone silences unsaved numbers".

**Smallest fix:** Replace the slide 3 footnote with:

> "Saved numbers ring straight through. Built for any phone with call forwarding, flip phones and landlines included: unsaved numbers go to GuardLine instead of ringing her. Carrier-by-carrier tests are next."

### 6. "It's live" contradicts "has not yet taken a real phone call" on the same slide, and slide 1 says the deck is the product (slides 8 and 1)

**Judge, in the moment:** "Live, but it's never taken a call? Which is it? And 'this deck is the finished product' — the deck is the product?"

**Why it lands:** The demo website is live. The phone product is not proven. Putting "It's live" in the kicker over a disclaimer looks like spin, even though the disclaimer itself is admirable.

The line "The hackathon build did, on stage" is backed only by one README sentence. VERDICT says the April demo dashboard "ran on seeded fake calls". If a judge from April is in the room and remembers otherwise, credibility is gone. Also, "About an hour the first time, then a 9-step guided setup" reads as an hour plus the setup. README says the hour already includes the 15-minute setup.

**Smallest fix:**
- Slide 8 kicker: change "It's live" to "Try it now".
- Slide 8 status line: "Honest status: the demo is live; the finished phone line has not yet taken a real call." Add "The April build took a real call on stage." only if a teammate personally saw it.
- Slide 8 second bullet: "To protect a real person: open source, on your own Twilio, OpenAI and Fly.io accounts; about an hour including a 9-step guided setup with her beside you."
- Slide 1: delete "This deck is the finished product." (fix 4 replaces that line).

### 7. There is no business model, and the money slide's headline sounds like a price that loses to free (slide 10)

**Judge, in the moment:** "Twenty dollars a month, against free on the iPhone? And who pays *you*? Nobody?"

**Why it lands:** "About $19 to $21 a month" is the worst case: every call put through. COSTS.md's realistic mix is about $15. So the headline undersells the cost case while setting it against a free competitor. Nothing in the deck says how this becomes a business. QA.md #4 confirms "GuardLine itself charges nothing."

You don't need a business today, but a judge needs to see that you have thought about one. VERDICT.md already contains the honest version: a hosted plan for families whose parent has a flip phone or landline, priced near Protect & Assist's $49.99. That is a hypothesis to test, not a promise.

**Smallest fix:**
- Slide 10 title: "Cents per call. About $15 to $21 a month, at cost."
- Add the row: "Comparable family service (Protect & Assist) | $49.99 a month, list price"
- Add one line under the table: "Business model to test in the pilot: a hosted plan for families whose parent has a flip phone or landline. The bar: 10 families pre-pay above our ~$21 cost."

### 8. The numbers slide leads with a vanity metric and hides the one number I'd want (slide 9)

**Judge, in the moment:** "160 tests. Great, I don't care. Does it catch scams? Oh, it's in 11-pixel grey text at the bottom."

**Why it lands:**
- The test count is filler.
- "0 emergency callers stopped, across every scripted emergency call" sounds bigger than "6 scripts".
- "≤ 1 follow-up" comes from hand-written model answers, not from a model.

Meanwhile, the safety result that matters is in the footnote: no legitimate or emergency call is ever blocked, and rules alone never block (0 of 60). So is the catch figure, correctly labelled as in-sample. The deck must not call 37 of 40 a catch rate, but hiding it undersells the work.

**Smallest fix:** Three new cards, with the slide's "Scripted tests" label kept:
- **0 of 20**: "scripted real callers stopped, hospital and police included; no emergency call ever stopped".
- **37 of 40**: "scripted scams got a caution from keyword rules alone (no model; rules tuned on these same scripts)".
- **~40 s**: "for a scripted real caller to be put through (estimate)".

Footnote: "Invented calls, written and tuned by us; no live catch rate yet. docs/REDTEAM.md". Drop the 160+ card.

### 9. Source notes read like confessions (slides 2, 10, 11)

**Judge, in the moment:** "'Read through press coverage, search summary, not the PDF.' You didn't open your own source?"

**Why it lands:** Flagging that something is unverified is right. Wording it as what you didn't do makes the slide look unfinished. There are four sources: the FTC PDF and the Twilio, OpenAI and Fly.io pricing pages. Checking all four takes about 15 minutes and fits before 19:00.

**Smallest fix:**
- If you checked them, the footnotes become "Source: FTC, Protecting Older Consumers, Dec 2025" and "Estimate at Twilio, OpenAI and Fly.io list prices, Nov 2026. Arithmetic: docs/COSTS.md."
- If you could not, use "Source: FTC older-adults report, Dec 2025 (figure as reported in press coverage)" and "Estimate from published list prices; to be re-checked."
- Either way, delete the full PDF URL from slide 2. Nobody can read it on a projector.

### 10. Walls of text (slides 1, 3, 6, 11)

**Judge, in the moment:** "I'm reading instead of listening."

**Why it lands:** Slide 1 has a 4-sentence subtitle under the title. Slide 6 has a 40-word paragraph listing timeouts. The slide 11 card holds 60 words at 14px. Slide 3 ends with a long, hard-to-parse footnote (fix 5).

**Smallest fix:**
- Slide 1 subtitle: "Strangers get three polite questions. Scams get stopped or come with a warning. Real callers get through."
- Slide 6 paragraph: "Fixed rules turn the proposal into what happens. Blocking needs a near-certain score and a named reason. Same code runs in the public demo."
- Move the list of timeouts to Q&A.
- Slide 11 becomes the comparison table (fix 3).

### 11. "My friend's mom" on stage, "Fictional" in the video (DEMO.md 0:10 vs video line 1)

**Judge, in the moment, if they find out later:** "So that story was made up?"

**Why it lands:** The 90-second video says "Fictional, but you know her." The stage line says "My friend's mom answers every call", which sounds like a real person. That is a small honesty gap in a pitch whose strength is honesty.

**Smallest fix:** Stage 0:10: "Picture your mom. She answers every call in case it's the pharmacy..." Or use the real story, if there is one.

### 12. The ask is fine for investors but gives the judges nothing to do in the room (slide 12)

**Judge, in the moment:** "Ten families, an elder-law advisor, credits. Sensible. I'm not going to remember any of it."

**Why it lands:** It is concrete and honest, which is good. But nothing on it can be done in the room, and the URL sits on a different slide.

**Smallest fix:**
- Make the first ask bullet: "Your parent has a flip phone or a landline and gets scam calls? Be pilot family 1 of 10: scan the code."
- Add the URL and a QR code to slide 12.
- Keep the advisor and credits bullets.

### 13. Minor wording that a skeptic can pick at

- **Slide 5:** "No accusations, ever." Back it up: "The caller never hears 'scam' or 'fraud' (tested)."
- **DEMO 2:25:** "We test every one of those paths." Make it "Every one of those paths has an automated test; real-phone tests are next." This matches the footnote on slide 7.
- **Slide 4:** "Her phone never rang." This is a sample run. Make it "Her phone doesn't ring."

---

## Three things that work and must not be cut

1. **"It answers the phone for your mom." with "Mom, what did you tell him?" and the "don't pick up means she misses the doctor" line (slides 1 and 2, stage 0:00 to 0:30).** I feel the problem within 20 seconds, the hands-up opener gets the room involved, and the $3,000 figure is specific without being dramatic. Keep all of it.
2. **The caution she hears herself, and "A real nurse and a scammer sound the same, so we choose the nurse." (slide 5, stage 1:30 to 1:50).** This is the one idea I haven't seen in the other 39 "AI for seniors" pitches. It turns the obvious weakness (it can't tell an emergency scam from a real one) into a principle. Say that line exactly as written.
3. **"The model proposes. Code decides." and the fail-open table (slides 6 and 7).** This answers "what if the AI blocks the hospital?" before I can ask it, and it separates this team from the AI-wrapper pitches. Keep the table. Keep the honest footnote "still needs a real-phone test", because it makes everything else on the slide believable.

Also keep the "Sample run" and "Estimate" labels. Their honesty is a strength; fix 9 only shortens their wording.
