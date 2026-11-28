VERDICT: CHANGES (9)

Psychologist review of the PRO-BAR dashboard and setup (setup step 8, not-live notice, Settings, caution-only "Call {label}", redacted rows, sample opening signed in). Reviewed at 390px screenshots from `scripts/check-dashboard.mjs`, plus code in `public/app.js`, `src/core/lines.ts`, `site/dashboard-src/mock-api.js`. Desktop screenshots were not examined. Not repeated from earlier PSYCH reviews.

## Arrival state
Dana, 46, 11 PM, 20 minutes, her mother Margaret (78) on the sofa beside her, phone in hand. She has just read the step 8 script aloud, and Margaret hears every word of it. Dana wants Mom to say yes without a fight; Margaret wants not to be managed. In week two Dana opens the dashboard with one question: "Is it on, and did anything happen?"

## PRO-BAR line check (as worded, true to the code?)
- B1 consent before live: TRUE. `go-live` needs `consent_at` unless `without_consent`; the setup call is `SETUP_CALL.consent`; the no-branch words match B1 ("Your phone will ring as it always did"). Fallback kept and labelled. But see BLOCKER 1, MAJOR 2 and 3.
- The ask script: wording matches PRO-BAR except it is shipped with a false sentence (BLOCKER 1).
- M3 "No details kept ({label}'s choice)": as worded, but true only on the setup-call path (MINOR 8).
- M4 "Call {label}" only on caution calls: implemented. Rows carry no call action. The home banner drifts (MAJOR 6).
- M6 "Delete {label}'s call history from GuardLine any time": as worded, shown in Settings. TRUE.
- Weekly summary "counts only": TRUE (`src/weekly-summary.ts` exists and skips off or declined people).
- Visibility read-only, "Only {label} can choose to share every call, by pressing 1": TRUE (API returns 403 to the family). Good.
- Sample opens signed in with the fictional-data banner: done. Sample rows mirror defaults, except the voicemail leak (MAJOR 4).

## BLOCKER

### 1. Step 8 ask script: "One button press turns it off" is false, and it is said to Margaret's face
What Dana experiences: she reads the script aloud. Margaret hears "one button press turns it off", says "ok, a month". Later she looks for the button. The spoken line on her own phone after yes says the opposite: `consentYes` = "To turn it off, tell {family}." On the phone, turning it off is a dashboard Pause (admin) or carrier codes. The script also calls it only "a receptionist", while the call that follows begins "This is GuardLine, a computer voice". Margaret's yes is the thing the product sells ("your parent says yes first"), so a yes obtained on a wrong sentence undermines it. Label: reported from code (my inference on Margaret's reaction).
Fix, exact words:
"{Label}, there's a computer receptionist for numbers you don't know. It asks who's calling and why. Friends and the doctor you've saved ring straight through. I only hear about the scam ones. If you ever want it off, tell me and I'll switch it off. Try it for a month?"
Also change the `hears` list item 4 only if the server line changes. Add under the script, small: "Say this in your own words if you like. Don't promise anything GuardLine can't do."
Test: read the script to five people, then ask "How would you turn it off?" Pass: they say "tell my daughter". Fail if any say "press something". Backfires for: a parent who wanted a self-serve off switch; then say so and consider a real key press, not a sentence.

## MAJOR

### 2. Step 8 opening line contradicts the fallback beneath it
"GuardLine only starts answering once {L} has said yes on their own phone." sits above the link "Turn it on now and let GuardLine ask {L} on the first call", which does exactly the opposite. Overclaim, and it is the line Dana reads to herself. Replace with: "The best way: {L} says yes on their own phone, with you beside them. That takes a minute." The fallback line then stands as an honest exception. Test: five readers explain in their own words what happens if they use the link; none should say "it waits for her yes".

### 3. The fallback link is always visible, stays after it is on, and its dialog hides the real cost
The link is a quiet underlined link directly under the primary button, which is the easiest way to skip Margaret at 11 PM when she says "I'm tired, ask me tomorrow". It also stays after GuardLine is already on (screenshot 18), which is a dead end: nothing to do, but still offered. Fixes: (a) show it only when not live and no yes recorded; (b) rename "I can't call {L} now. Turn it on and ask on the first call"; (c) add to the dialog body, first: "While a real caller waits, {L} will be asked a yes or no question. That can feel rushed or confusing." Keep "Only do this if you cannot call {L} now." Make Cancel the default focused button. Test: watch whether Dana, with her mother hesitating, taps it; number to watch: share of setups using `without_consent`. If above 1 in 4, the primary path is too heavy. Backfires for: someone with a parent who cannot take a call at night; they get a rushed question later, which is why (c) matters.

### 4. "Mom did not pick up" rows show a clean caller's number words, and sit under "Voice messages from callers GuardLine stopped"
Home, sample too: the missed call, which GuardLine had already put through, is listed under the heading "stopped" and shows "Transcript: Hi, it is Sam from next door, please call me back" plus a "Put through" explanation. That is what the page says it will never show Dana for clean calls ("listed without a number, name or what was said"), and it makes Margaret's neighbour's message readable by her daughter. This is the surveillance feeling M3 was meant to remove. Label: observed in screenshot 03 and `mock-api.js` c10.
Fix: heading "Voice messages left for {L}" is wrong too. Decide one: for put-through calls that went to voicemail show only "A caller left {L} a voice message. Nothing is shown unless {L} shares it." with no player and no transcript; keep player and transcript for stopped callers only, where the message was addressed to the family. In the sample mirror the same. Test: show Dana's mother the screen, ask "can your daughter read what your neighbour said?" Pass: "no".

### 5. A "no" is shown as a red alarm, with a standing "Ask again" button
Declined notice uses the stop style (red) and permanently offers "Ask {L} again on the phone". In week two Dana opens a red box about her own mother's decision, with a button inviting a second ask. The words "ask what worried them" are kind; the colour and button are pressure. The page also keeps saying "Grandpa chose: you see the details of stopped calls..." under a product that is off (screenshot 04).
Fix: neutral notice style (not `.stop`). Text: "{L} said no, so GuardLine is off. {L}'s phone rings as before. That is {L}'s decision." Move "Ask again" into a collapsed "If {L} changes their mind" link, shown on Settings only, not on the home page. Hide the "chose: you see..." line and the empty "Voice messages" and "Callers who hung up" blocks when declined. Test: five people read the screen; ask "Is something wrong?". Pass: none say yes. Backfires for: a family that wants a fast re-ask once the parent changes their mind; Settings still has it, so the cost is two taps.

### 6. Caution banner on home: "call Mom now" is urgency and implies live watching
"If Mom may still be on the phone, call Mom now." with a filled primary "Call Mom now", and "Ask how Mom is first." in small text below it. PRO-BAR M4 specified "Call Mom" with the hint "Ask how she is first", placed before the action. The banner (shown for 24 hours, on top of home) pushes a fast call to a woman who has just been warned on her own phone, which is the "being watched" feeling. The detail page (`Call {L}` + hint beside it) is right.
Fix, exact: heading "A call came through with a caution". Body: "(555) 555-0202, Saturday 9:14 AM. {L} heard a warning on the call." Hint first: "If you call, ask how {L} is first." Button: "Call {L}" (secondary style, not primary). Delete "now" and the "may still be on the phone" clause. Test: 5 people, ask "would you call right now?"; look for fewer "yes, straight away, in a panic" answers than today. Backfires for: a real emergency where the family should call at once; the warning in the whisper already tells her to call family, so Dana's call is not the only line of defence.

## MINOR

### 7. Disabled "Turn on GuardLine" gives no reason; Skip and Finish are visible before there is anything to skip
Screenshot 17: a faded button with nothing explaining it, and "Skip the test for now" and "Finish setup" already below it. Add under the button when disabled: "This turns on once {L} has said yes." Hide "Skip the test" until GuardLine is on. Also confirm that the primary button is really disabled after live (screenshot 18 shows it bright; the poll may have been captured early). Test: Dana, with no help, says what to do next.

### 8. "(Mom's choice)" is not true on the fallback path, and odd on saved numbers
On the fallback path Mom has not yet heard "{family} will see the calls GuardLine stops or warns you about" (the first-call consent whisper does not say it). The "Saved number rang" row also says "No details kept (Mom's choice)", but saved numbers are never screened. Fix: show "(Mom's choice)" only when `consent_at` is set, otherwise "No details kept."; saved row: "Rang straight through. Not screened." Add the same visibility sentence to the first-call consent line later (`LINES.consent`). Label: my inference from `consentUrl` text.

### 9. Does it feel professional? Mostly yes; three things still read as an operator console
Good: icon rows, day groups, one banner, consistent outcome words, calm Settings copy. Weak: (a) the nav wraps to two rows at 390px and "Family-only fact" is a label nobody outside the team would parse; use "A secret question" or put it under People; (b) Settings is eight cards deep with "Server check", "A copy of your data" and "ntfy access token (optional)" in the same stack as "Is GuardLine on?"; put everything below "Mom's data" under an "Advanced" disclosure; (c) page titles mix names and labels ("Harold's calls", "Grandpa chose..."), so use the label throughout or say "Harold (Grandpa)" once. Test: show Settings to five people for 10 seconds, ask what it is for; they should say "to turn it on or off".

## What works, do not change
"Said yes: {L} said yes on the phone on {date}." as a green record; the Pause dialog; the visibility card with "Only {L} can choose..."; "Delete {L}'s call history from GuardLine any time"; weekly summary "counts only"; sample banner; the 3-step test call causes list; the "If {L} does not want this, stop here. Nothing is wrong." line.

## Where the team and the person pull apart
The team needs a yes recorded so the promise "your parent says yes first" is true; the fallback link and the "Ask again" button both lower the cost of getting it, at the price of Margaret's room to say no. Where a fix has to choose, it removes pressure (findings 3, 5, 6).
