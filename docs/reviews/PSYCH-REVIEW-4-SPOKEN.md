VERDICT: CHANGES (7)

Psychologist review of the new setup-call, whisper and push lines, project GuardLine, for "finish: make the consent real before her number goes live". Earlier reviews are not repeated. Evidence labels: my inference unless stated. Timing check: 05:49 PST 2026-11-28, deadline 19:00.

Arrival state. Margaret, 78, is on her sofa with her daughter Dana next to her. Dana has just said "it'll only take a minute". Her phone rings from a number saved as "GuardLine call". She expects a scam or a robot. She is a little wary and a little eager to please. She has about one hearing of attention. Dana is watching her hands. Dana wants a yes. Margaret wants not to look foolish or difficult in front of her daughter. Those two pull apart, and the spoken lines decide who wins.

## BLOCKER

**B1. The "no key" line does not say what state she is in.**
`SETUP_CALL.noKey` = "No key was pressed, so nothing has changed. Goodbye."
Experience: a woman who froze, was told to wait, or missed the 8 s window hears "nothing has changed". She cannot tell if GuardLine is on, off or half set up. Dana hears it too and may say "just press 1, Mum". That turns a non-answer into the pressed 1 the team wants. It is also the likeliest outcome for a 78-year-old who is being asked to act on a keypad, which is why it carries the weight of the consent.
Fix, for the consent call: "No key was pressed, so GuardLine is not turned on. Your phone is just as it was. Dana can call you again whenever you like. Goodbye." For the visibility call: "No key was pressed, so Dana will only see calls that were stopped or came with a warning. Goodbye." Use two different lines, because "nothing has changed" is true of different things in each. Make `noKey` take the question type.
Test: five people aged 65+ listen to the line, then answer "is it on?". Pass: 5 of 5 say off for the consent call. Also check in code that no key never enables screening.

**B2. "Press 2" is a real choice only if saying no is safe to do aloud beside Dana, and `consentNo` is not safe.**
`WHISPER.consentNo` = "Thank you. GuardLine is off. Your phone will ring as it always did. {family} will get a note that it's off."
Experience on the setup call: "is off" and "as it always did" assume it was on, but it never was. So it sounds like she has broken something. "{family} will get a note" is a threat said out loud, in front of that person, a second after Margaret has said no. It tells her she has been reported. This is the line most likely to make her press 1 on the replay, or to hang up quietly. On the first-call version, where she is alone, the note is fair. Beside Dana it is pressure.
Fix, the setup-call version (a new line, not shared): "Thank you. GuardLine will stay off. Nothing about your phone changes. Dana will be told you chose that. Goodbye." Keep the tell, because secrecy would be dishonest, but state it as her choice and keep it short. Also say it before the question, not just after (see M1), so that a "2" is made knowing it.
Test: role-play with ten pairs, parent and adult child. After the call, ask the parent "could you have said no if you wanted?". Watch the percentage who press 2 when told to decline beforehand. Backfires for a parent who wants the note to be kept from the child, which is the exact reason the line must be said before the choice.

## MAJOR

**M1. The consent question is buried and omits the two things she would object to.**
`SETUP_CALL.consent`: five sentences before "press 1", about 60 words, around 25 s of Polly. In one hearing she retains the first sentence and the last. The first sentence is a greeting plus "calling because Dana is setting it up with you", so it is a statement about Dana, not about her. The middle ("answer first and ask who is calling") is the thing she is agreeing to. She is never told that (a) the caller may be recorded or leave a message that Dana can hear, (b) Dana is told her answer. Hearing about those after she pressed 1 is a hidden cost.
Fix (about 45 words, four short sentences, question last, key repeated once):
"Hello Margaret. This is GuardLine, a computer voice, calling with Dana's help. If a number you have not saved calls you, GuardLine will answer first and ask who it is. Dana can see those calls. Saved numbers ring straight through. Press 1 for yes. Press 2 for no. Press 3 to hear this again."
Drop "You can turn it off any time" from here and put it in `consentYes`. Pauses: add `<break time="600ms"/>` after the third sentence if the say helper supports SSML.
Test: play to five people aged 70+, then ask them to say what Dana can see and what to press for no. Pass: 4 of 5. Backfires for anyone who finds the shorter text vague, which is why the visibility call exists.

**M2. `consentYes` ("Thank you. GuardLine is now on. Goodbye.") gives her nothing to hold on to.**
She has said yes under Dana's eye and hears one flat sentence. She cannot picture what happens next, and has no way out. Doubt on day two ("did I agree to something?") is how she quits in week two.
Fix: "Thank you. GuardLine is on. Your saved numbers ring as always. To turn it off, tell Dana, or call this number and press 2. Goodbye." If calling back does not do that, say only "tell Dana or call us" with the real route. Do not promise a route that does not exist.
Test: call her back the next day, ask "how would you turn it off?". Pass: she names a real route.

**M3. The visibility question frames "everything" as the default and presses 1 first.**
`SETUP_CALL.visibility`: "... would like to see every call GuardLine checks for you, including calls that were put through without a problem. If that is all right, press 1. To keep it to ... press 2."
Experience: it reads as Dana's request, listed first, with "all right" attached to the surveillance option. The privacy-keeping option comes second and sounds like the awkward refusal. Dana is beside her. This is the one place the plan said "needs the parent's own key press" (PRO-BAR M3), so how the question is built is how real that press is. It does not say what "see" means (who called? what was said?). It also does not say the default if she presses nothing.
Fix: "Dana asks to see every call GuardLine checks, even the ordinary ones. That means who called and what was said. If you would rather Dana only sees stopped calls and warnings, press 2. If you are happy for Dana to see every call, press 1. If you press nothing, Dana only sees stopped calls and warnings." Put the privacy option and the default first in meaning, but keep 1 = yes to the question asked so that the keys match the other call. Add "press 3 to hear this again", which this call does not offer while the consent call does.
Test: ten pairs, count how many parents press 1 with the child present versus alone (phone another day, or ask the child to leave). A gap above 20 points means the choice is not free. Backfires for a family where she does want Dana to see everything; she can still choose 1.

**M4. `declined` push turns Dana's feeling of rejection into a to-do for her mother.**
"{who} pressed 2 to say no. GuardLine has stopped and {who}'s calls ring through as before. Please talk with {who}." (priority high, tag no_entry).
Experience: Dana is told to "talk with" her mother, at high priority, with a no-entry icon. It reads as a nudge to go and change her mind. "GuardLine has stopped" is wrong during setup: it never started. A parent who said no deserves a push that does not read as a failure.
Fix: title "GuardLine: not turned on". Body: "{who} chose not to turn on GuardLine. Her calls ring through as before. It is her decision. If you want to, ask what worried her." Priority default, not high. For the case where she turns it off after being live, keep "turned off" with the same last two sentences.
Test: show Dana's push to five adult children and ask what they would do next. Pass: nobody says "ring her and ask her to reconsider". Backfires for a family where the daughter wants to know urgently because her mother is at risk; the dashboard still shows it.

## MINOR

**m1. `voicemail` push: "A stopped caller left a message for {who}. Listen in case it's real."**
"Stopped caller" is GuardLine's own word; Dana just thinks "stopped by what?". "In case it's real" is the right idea but sounds like the message may be real and the screening wrong. Dana's worry spikes at high priority. Also her mother does not know the message goes to Dana unless M1 is changed.
Fix: "A caller GuardLine stopped left a message for {who}. Most are not real. Open to listen." Keep priority high only if the transcript contains a money or emergency word, else default. Test: A/B on open rate and on "I felt alarmed" in a five-person read-through.

**m2. Polly voice on her own phone.** A synthetic voice calling from "GuardLine call" is exactly what scam calls sound like. The first words must say it is a computer from the family's helper, with Dana's name in the first sentence, not after "This is GuardLine". M1's fix covers it; ask Dana to say "it will call you now" first, which belongs in the setup screen copy. Also set the voice rate to about 90% and use a slower pause between sentences.

**m3. Hang-up midway.** If she hangs up during the question, no key was pressed, so B1's line is never heard. Make sure the family screen then shows "Margaret hung up. Nothing was turned on. Call again?" and send no push that says she declined. Test: an integration test that a hang-up before a key creates no `declined` alert.

**m4. Name use.** `consent` says "Hello Margaret". Good. `visibilityAll` and `visibilityConcerns` end with "Goodbye" with no reassurance about changing it later. Add "You can change this whenever you like." to both. Do the same on `consentYes` only if the route exists.

## Where the team and the person pull apart
The team needs a recorded yes. Margaret needs to be able to say no or nothing without it counting as a failure in front of her daughter. B1, B2, M3 and M4 are the same fault: each line makes the non-yes outcome sound broken, reported or awkward. Every fix makes "off" and "no key" calm and equally dignified, which may lower the yes rate. That is the honest cost.

## Order of information, in short
Who and why (computer voice, with Dana's help), what happens to unsaved callers, who sees it, what she gets to choose, the keys, then the repeat key. Sentences of 8 to 12 words. One idea each.
