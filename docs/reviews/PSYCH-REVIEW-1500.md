Psychologist review of user-facing text changes (text.diff), project GuardLine, for the 1500 relay pre-submission text pass.

VERDICT: CHANGES (6)  -- no BLOCKER; 2 MAJOR, 4 MINOR. No manipulation found. Evidence labels: all findings are my inference from reading the code and text; nothing here was user-tested.

## MAJOR

### 1. site/app.js:466 - "If you pasted a key, check that it is right." fires when the key is probably fine
Who: demo visitor / judge using their own key.
Experience: The hint is added only when the error is NOT "known" (a 401/403 already gives "your key was not accepted", site/app.js:372) and not a timeout. So it appears for (a) network/fetch failures ("the provider could not be reached") and (b) an unreadable model reply. In both, the key is usually fine. A visitor on bad wifi or behind a CORS/proxy block is told to doubt a correct key, may paste it again elsewhere, and a judge reads "the demo blames me". The real bad-key case never shows the hint, so it adds nothing there.
Evidence: from code paths at site/app.js:372-374, 464-466. (my inference)
Fix: drop the hint, and give each case its own cause. Replace the template tail
  `${own.mode === 'live' && !known && err.name !== 'AbortError' ? ' If you pasted a key, check that it is right.' : ''}`
with
  `${own.mode === 'live' && /fetch|network/i.test(err.message) ? ' Check your internet connection and try again.' : ''}`
(the "your key was not accepted" message already covers a wrong key).
Test: in live mode, (1) type a junk key, (2) go offline in devtools, (3) block the provider host. Each message should name the true cause. Watch: no message mentions the key unless the provider returned 401/403.
Backfires for: a visitor whose key is truly malformed in a way that gives a non-401 error; they get no key hint. Acceptable, since the provider's own error says "your key" for 401/403.

### 2. README.md:39 and :30 - the "not tested" caveat comes after the card step, and it contradicts the time estimate
Who: family member who sets it up (a child, not an engineer).
Experience: At line 30 they read "about an hour" and "30 to 45 minutes to make three accounts and deploy". They read the list (line 36: Fly.io "needs a card"), and only then, at line 39, learn the deploy script has never run against a real Fly.io account and they should "expect to fix a flag or two". "Flag" is developer jargon. A careful relative has already decided to commit an hour and may have put in a card. A hurried one skips a plain paragraph between a list and a code block. The honest line costs trust if found late.
Evidence: placement and wording as read. (my inference)
Fix: move the caveat directly under the **Time** line (README.md:30) and rewrite it:
  "**Not tested yet:** the deploy script has never been run against a real Fly.io account, so the hour above may not hold, and a step may fail. If it stops with an error, nothing is lost: copy the message and ask someone technical, or see `docs/DEPLOY.md`. Do not enter payment details anywhere the guide did not ask for them."
and change line 30 "about an hour the first time (our estimate)" to "about an hour the first time if the deploy works first time (our estimate)". Delete line 39.
Test: show README to three non-technical relatives; ask "what happens if the deploy fails and what would you do?" All three should say "ask someone technical", none should say "I'd google a flag".
Backfires for: a technical helper, who finds it slightly long. Cost is small.

## MINOR

### 3. launch/DEMO.md:12 (and the same line in site/launch/DEMO.md:12) - spoken line is awkward to say aloud and vague
"by press accounts of the FTC's latest figures" is clumsy in a voice-over, and "latest" is undated, so a judge cannot tell which report to look up. The deck caption names Dec 2025.
Fix: "When a scam starts with a phone call, people over sixty lose a median of three thousand dollars, according to press coverage of the FTC's December report."
Test: read it aloud once; it should take one breath and need no restart. A judge should be able to search "FTC older adults December 2025" and find it.

### 4. launch/deck/index.html:107 (identical in site/launch/deck/index.html) - on-slide "not yet checked against the FTC PDF" reads as a confession in front of a judge
It is honest and must stay honest, but a slide caption is the wrong place for a to-do. The right fix is to open the FTC PDF before presenting (docs/DECISIONS.md:8 already says so). If that is impossible before 18:30, use a shorter caption that is still true:
  "Source: FTC older-adults report, Dec 2025, as reported by InvestmentNews and PPC Land."
and say aloud "press coverage; I have not opened the FTC PDF itself". Do not drop the press attribution. If the PDF is opened and the number matches, cite the page and drop both qualifiers.
Backfires for: nobody, as long as the attribution stays. Removing it would be the harm.

### 5. public/app.js:347 - error page does not say the password is fine
The change is right (a server outage no longer looks like a wrong password). But the page says only "Something went wrong / GuardLine could not load this page." A family member who was just about to type a password still may wonder. Also report(e) at line 346 may leave a stale error banner above the page; check it does not stack two messages.
Fix: replace 'GuardLine could not load this page.' with
  'GuardLine could not reach its server. Your sign-in has not been checked yet. Wait a minute, then try again.'
Test: stop the server, open the dashboard; ask someone "what do you do now?" Expect "wait and press Try again", not "reset my password".

### 6. public/app.js:611 - "By default:" is accurate but opaque; and 40-second claims elsewhere still say only 40
(a) The old "Mom chose:" was false before she answered; the fix protects her (it no longer claims she agreed to something she has not). But "By default: you see..." leaves the family member asking "default of what?" Line 580 already tells them she has not answered. Make the link explicit. Replace `'By default'` with `\`Until ${L} chooses\``. Result: "Until Mom chooses: you see the details of stopped calls and calls put through with a caution. Other calls are listed without details."
Check that the 'all' branch (line 610) can only appear after she chose; src/api.ts:232 suggests it requires her yes, so "chose" there is true.
(b) README.md:21 now says "about 40 seconds, or about 55 when it asks a follow-up", but launch/deck/index.html:221 still shows "~40 s" and launch/DEMO.md:17 says "about forty seconds". Make them agree: deck "~40 to 55 s"; DEMO line 7 "about forty seconds, a little more if it asks a follow-up, by our estimate". A judge who reads both sees one number, not two.

## Checked and fine
- launch/VERDICT.md:37: "roughly four to seven times the $3 to $4 carrier tiers" matches $15 to $21 a month against $3 to $4 (3.75x to 7x). Fine. It is an estimate and the file marks it so. The ratio would be larger against $1.99 apps, so it is not overstated.
- The innocent caller is not affected by any change here; no caller-facing text was altered.
- The older adult is better served by #6a (no false claim that she chose) and by the error page (no one locked out into a password reset that does nothing).
- Deck link on the URL: harmless.
