Psychologist review: launch/walkthrough/index.html (new) and the fact-check diff 9c95f01..34e96c8 (deck, DEMO, VERDICT, QA). Branch finish, 2026-11-28.

VERDICT: CHANGES (11)

No blockers. Nothing manipulative found: no fake urgency, no guilt, the fictional and sample labels are clear, and the unverified figures are marked as unverified. Checked and passing: QA Q9, Q11, Q12, Q13; deck slides 5, 8, 9, 10, 11, 12; the DEMO claims rows; the walkthrough notice, controls, caption, transcripts, whispers, "Only Margaret hears, before the call joins:", the cost table and the footer. At 390 px wide the page does not scroll sideways, and it runs 1:36, so the footer's "a little over a minute and a half" is true.

Arrival state: a judge or a curious adult child opens a shared link with about 2 minutes of attention. They want to know in one pass whether this is real, whether it is honest, and whether it would embarrass or spy on Mom. They will take any number they see as a fact and repeat it.

Note: every spoken line in the walkthrough is tested against `launch/DEMO.md` (`tests/launch-walkthrough.test.ts`). Any change to a spoken line has to be made in both files.

---

## MAJOR

### 1. Deck slide 4 heading contradicts its own kicker (and the DEMO 2:05 line does the same)
- **What the person experiences:** the kicker is "Why not just use her iPhone?" If it is her iPhone, then she is the phone's owner, so the heading says built-in screening *is* for her. A judge sees the contradiction and the real difference (flip phone or landline, the warning in her ear, the family told) is never named. To Dana, and to Margaret if she sees it, "for her and her family" makes the family sound like a second user of her calls, which is what M3 forbids. **My inference**, from reading the kicker and heading together.
- **Current:** `Built-in screening is for the phone's owner. GuardLine is for her and her family.`
- **Replace with:** `Built-in screening needs a smartphone and tells no one else. GuardLine also works on a flip phone or landline, and tells her family about stopped and doubtful calls only.`
- **DEMO.md 2:05, current:** `"iPhones and Pixels screen calls for the phone's owner. GuardLine works for her: on a flip phone or a landline, with the warning in her ear and the family in the loop."`
- **Replace with:** `"iPhones and Pixels screen calls only on a smartphone, and tell no one else. GuardLine works on a flip phone or a landline too, with the warning in her ear and the family told about the doubtful calls."`
- **Test:** show the slide for 10 seconds to 5 people, then ask "What does GuardLine do that her iPhone doesn't?" Pass if at least 4 of 5 name the flip phone or landline, or the family being told.
- **Backfires for:** nobody in particular. If a judge asks about Pixel's in-call warnings, the table row already answers that.

### 2. QA Q4: the bill-flood answer has a wrong "so", understates the top cost, and gives no dollar figure
- **What the person experiences:** Dana's real question is "could this cost me $200 one month?" The answer gives per-call cents joined to "no spending cap" with "so", as if the missing cap set the price. "11 cents" is the cost of a 3-minute put-through call. A scam that is put through with a caution costs more the longer she stays on the line, so "3 to 11 cents" is not a ceiling. **Measured, from the repo:** `docs/COSTS.md` gives a stopped call at about $0.04 and Twilio's two legs at $0.0085 + $0.014 a minute. There is no spend cap in `src/` for real calls; the only limit is the webhook rate limit in `src/index.ts`, which is 300 requests a minute.
- **Current:** `…and GuardLine itself charges nothing; there is no spending cap, so a flood of scam calls adds about 3 to 11 cents per call to the bill.`
- **Replace with:** `…and GuardLine itself charges nothing. There is no spending cap. Each stopped call costs about 3 to 4 cents, so 100 extra stopped calls in a month add about $3 to $4; a call that is put through adds about 2 cents a minute while she is on it (estimate, unverified).`
- **Test:** give 5 adult children the answer and ask "What is the most a bad month could cost?" Pass if at least 4 of 5 give a dollar figure in the right range instead of "I don't know".
- **Backfires for:** a reader who stops at "no spending cap". The $3 to $4 figure that follows in the same sentence is the remedy.

### 3. The "$3,000 median loss" reads as "every older person loses $3,000"
- **What the person experiences:** the FTC's median loss is counted only over people who reported losing money. "People over sixty lose a median of three thousand dollars" turns that into a figure for everyone. That inflates the fear for families, and it is the kind of overclaim a judge who knows the report will catch. The narration also says "over sixty" while the card says "60 and over". **Reported**: this is how FTC Consumer Sentinel median losses are defined. The exact figure is still unchecked, as the page already says.
- **Walkthrough line 2 and the DEMO.md 90-second line, current:** `When a scam starts with a phone call, people over sixty lose a median of three thousand dollars, according to press coverage of the FTC's December report.`
- **Replace with:** `When a scam starts with a phone call, people sixty and over who lost money lost a median of three thousand dollars, according to press coverage of the FTC's December report.`
- **Walkthrough stat card, current:** `median loss` → **replace with:** `median loss, among those who lost money`
- **Deck slide 2 card (outside the diff, same claim), current:** `median loss when a scam starts with a phone call, people 60+, 2025` → **replace with:** `median loss for people 60+ who lost money to a scam that started with a phone call, 2025`
- **Test:** ask 5 viewers "How much does a typical 70-year-old lose to phone scams?" Today expect "$3,000". After the change, pass if they say "those who lost money lost about $3,000".
- **Backfires for:** nobody. The number is unchanged.

## MINOR

### 4. VERDICT: the data-location sentence suggests a company exists, and "own server" hides that the server is rented
- **Current:** `Call records stay on the family's own server, not in a GuardLine company database (the call audio still passes through Twilio and OpenAI under their rules, and voice messages sit in the family's Twilio account until deleted), and anyone can read the rules that decide a call.`
- **Replace with:** `Call records stay on a server in the family's own Fly.io account; there is no GuardLine company that holds them. The call audio, and so what is said, passes through Twilio and OpenAI under their rules, and voice messages stay in the family's Twilio account until deleted. Anyone can read the rules that decide a call.`
- **Why:** "not in a GuardLine company database" denies something nobody asked about and implies there is a company. The long bracket buries the part M6 says must be plain, that what is said also goes to the AI provider. **My inference.**

### 5. Walkthrough cost note: does not answer "can scam calls run up my bill?"
- Families are one of this page's audiences, and this is their first fear about paying on their own accounts (M2 asks for exactly this answer).
- **Current:** `From list prices read in search summaries, not yet checked on the providers' pages. Paid by the family, on their own accounts.`
- **Replace with:** `From list prices read in search summaries, not yet checked on the providers' pages. Paid by the family, on their own accounts. There is no spending cap; each extra stopped call adds about 3 to 4 cents.`

### 6. Walkthrough "What happens when something breaks": tells a different story from deck slide 8
- Deck slide 8 says a slow or failed model means "Put through with a caution within 8 s". The walkthrough leaves out the caution, and "the screening fails during the call" is vague. A judge who compares the two sees two versions.
- **Current:** `The AI does not answer in time: the call rings her.` → **replace with:** `The AI does not answer within 8 seconds: the call rings her, with a caution first.`
- **Current:** `The screening fails during the call: the call rings her.` → **replace with:** `The voice assistant drops or our server crashes mid-call: the call still rings her.`
- Leave the third item as it is (it is PRO-BAR B2's required wording).

### 7. Walkthrough home: "the real demo" sits next to "No real call was made"
- **Current:** `This opens the real demo. The walkthrough taps it for you next.`
- **Replace with:** `This button opens the demo site, with the same sample calls. Here, the walkthrough taps it for you.`
- Clicking the pill also leaves the walkthrough in the middle of playing. Consider opening it in a new tab (for the engineers).

### 8. Walkthrough stopped-call result: "The call did not ring" is ambiguous
- The caller did hear ringing; what did not ring was her phone. The narration and deck slide 5 both say "Her phone doesn't ring."
- **Current:** `The call did not ring. The caller was asked to leave a message for her family.`
- **Replace with:** `Her phone did not ring. The caller was asked to leave a message, which goes to her family.`

### 9. Narration: the voice switches between "our" and "my"
- Line 7 says "by our estimate" and the deck says "our", but the cost line, spoken by the browser's voice, says "My" and "I".
- **Current (walkthrough and DEMO.md):** `My estimate is about fifteen to twenty-one dollars a month for five unknown calls a day. The prices behind it come from search summaries, and I haven't checked them on the providers' pages yet. It's open source; try being the caller yourself.`
- **Replace with:** `Our estimate is about fifteen to twenty-one dollars a month for five unknown calls a day. The prices behind it come from search summaries, and we haven't checked them on the providers' pages yet. It's open source; try being the caller yourself.`

### 10. Walkthrough header does not name the product
- Someone opening a shared link sees no "GuardLine" until the screen card appears.
- **Current:** `The demo video, playing by itself` → **replace with:** `GuardLine: the demo video, playing by itself`

### 11. Walkthrough final card: spelling
- **Current:** `Open source, MIT licence.` → **replace with:** `Open source, MIT license.` (the repo's LICENSE file and the rest of the kit use US spelling).

---

Outside this diff, for the planner (PRO-BAR B1): deck slide 4's row "She confirms it herself — Yes, presses 1 (setup call, or her first put-through call)" and VERDICT's "The family can skip that call and turn it on anyway" both describe a number that can go live without her yes. B1's test says it cannot. Until the code matches B1, a more honest cell is: `Yes, presses 1 (setup call; if the family skips it, her first put-through call)`.
