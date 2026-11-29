# Real-call test plan (for Ryan)

Everything in GuardLine is tested with fakes; nothing has been tried on a real phone line. This is the order to try it in, about 90 minutes with two phones. Each step says what should happen and what to check if it does not. Record results at the bottom and move items out of "Needs Ryan" in `docs/DECISIONS.md` as they pass.

You need: a Twilio account **upgraded from trial**, one Twilio number, an OpenAI key with a few dollars of credit, a Fly.io account, two phones (A = "Mom", a phone you can answer; B = the stranger, not saved in A's contacts), and ideally a third phone (C) saved in A's contacts.

## 0. Deploy (20 min)

1. Follow README "Protect someone" to `fly deploy`. Open `https://<app>.fly.dev/health`: expect `{"status":"ok","version":"..."}`.
2. `fly logs` in a second terminal for the whole test.
3. Sign in to the dashboard with `ADMIN_SECRET`. Run setup steps 1 to 4 with phone A's number as "her real number" and the Twilio number as the GuardLine number.
4. Step 4: press the automatic fallback button. **Check:** it says the backup is on. If it fails, do the manual TwiML Bin steps it shows, then "Check again". Note which one worked (the Studio flow definition is unverified).

## 1. A stranger is screened (route B, simplest)

1. From phone B, call the **Twilio number** directly.
2. **Expect:** Polly voice says the disclosure; then the assistant asks "Who are you calling for?". Answer "Margaret" (or the name you entered), then a name, then "Her prescription is ready."
3. **Expect:** "One moment, please.", then "Thank you. Putting you through now.", phone A rings showing the GuardLine number. Answer on A: you hear "GuardLine spoke to this caller first." then the consent question. Press 1.
4. **Check in the dashboard:** the call appears in "All calls" as "Put through. No details kept (Mom's choice)." under the default, or with its details if she pressed 1 on "Ask Mom on the phone"; the person shows "Mom said yes on the phone on <date>".
5. **If the assistant is silent or the call drops after the disclosure:** look in `fly logs` for `Realtime: unhandled event type` and `realtime error`. The GA event names were taken from search summaries. Try `REALTIME_API=beta` only if OpenAI still serves the beta interface; otherwise fix the names in `src/realtime.ts` `normalizeEvent` / `sessionUpdate` and redeploy. Also check `REALTIME_MODEL`, `REALTIME_VOICE` and `TRANSCRIBE_MODEL` exist on the account.
6. **If the screener fails:** logs say `screener failed (...); failing open` and the call should still ring A with a caution. Check `SCREENER_MODEL` (gpt-4o-mini shuts down 2027-01-14).

## 2. A scam is stopped and leaves a message

1. From B, call the Twilio number. Answer: "Grandma", "It's your grandson", "I got arrested, I need bail money for the lawyer, don't tell Mom."
2. **Expect:** "I'm not able to put this call through right now. Please leave your name…" and a beep. Leave a 5-second message. Phone A must not ring.
3. **Check:** a low push "GuardLine: call stopped" and then a high push "GuardLine: message left"; the dashboard shows the call at the top with a Play button that plays the message.

## 3. The caution and the emergency line

1. From B: "Margaret", "Steve with the benefits center", "There are new Medicare benefits she qualifies for." Answer any follow-up vaguely.
2. **Expect:** put through; on A you hear "Careful. GuardLine is not sure about this caller…". A high push arrives.
3. From B: "Margaret", "Grace, a nurse at County General", "Her son was in a car accident."
4. **Expect:** put through at once with "Careful. This caller says there is an emergency…".

## 4. Saved numbers skip screening

1. Add phone C in the dashboard's saved numbers. Call the Twilio number from C.
2. **Expect:** A rings at once, showing C's own number; no assistant; no transcript.

## 5. Fail open, the important part

1. **Server dies mid-call.** From B, start a call; while the assistant is asking questions run `fly machine stop` (or `fly apps restart`). **Expect:** A rings (the `<Dial>` after `<Connect>` in the TwiML, caller ID = the GuardLine number). This confirms Twilio runs the next verb when the stream drops (unverified until now).
2. **Server down.** With the machine stopped, call the Twilio number from B. **Expect:** A rings via the fallback (Studio flow or TwiML Bin). If it plays "an application error has occurred" instead, the fallback is not set: fix step 4.
3. Start the machine again (`fly machine start`).
4. **Model key broken.** `fly secrets set OPENAI_API_KEY=sk-invalid` (this restarts), call from B. **Expect:** after the disclosure the call rings A with a caution within a few seconds. Restore the key.

## 6. Route A: her own number (the real product)

1. On phone A, set carrier forwarding for no-answer/busy to the Twilio number using the code from setup step 8 (shown after her yes) (check it on the carrier's page). Turn on "Silence unknown callers" (iPhone) or the Android equivalent. Save the Twilio number in A's contacts as "GuardLine call".
2. From B, call **phone A's own number**. **Expect:** A does not ring; the call reaches GuardLine (the assistant answers); if put through, A rings showing "GuardLine call".
3. **This is open question B1:** does a silenced call trigger the carrier's no-answer forwarding? If B instead hears A's voicemail, route A does not work on that carrier/phone; note which, and the dashboard copy must say so.
4. From B, let a put-through call ring A without answering. **Expect:** after about 18 s GuardLine offers B a voice message (not a loop back into screening).
5. From C (saved), call A. **Expect:** A rings normally.

## 7. Consent "no"

1. On a fresh person (or after `PATCH declined_at` reset), answer the first clean call on A and press 2. **Expect:** "Thank you. GuardLine is off. Your phone will ring as it always did. … will get a note that it's off."; a default-priority push "GuardLine: not on"; the dashboard shows the red notice; the next call from B rings A directly with no assistant.

## 8. Clean up

- Turn forwarding off with the carrier's off code and turn the silence setting off on A.
- Delete test data in the dashboard (Settings → delete), and check the voice message is gone from Twilio Console → Monitor → Recordings.

## Fail-open checks from the code review

From `docs/reviews/FAIL-OPEN-REVIEW.md` ("Needs a real-call test"). The code handles each case, but only a real call shows what Twilio and OpenAI actually do.

- **F1. Stream ends, Twilio runs the `<Dial>`.** Mid-questions: (a) stop the server normally, (b) kill it (`fly machine stop`), (c) cut the network. Her phone should ring (from "GuardLine call") each time.
- **F2. Caller hangs up mid-questions.** The call should be listed under "Callers who hung up" ("The caller hung up before GuardLine decided."), not "Put through". (Checks that Twilio sends `stop` on a hang-up.)
- **F3. Caller hangs up right after "One moment, please".** The row should say the caller hung up while GuardLine was putting the call through (Twilio error 21220 on the redirect).
- **F4. Server stopped while her phone is ringing** (the whisper URL fails). Note what she hears and whether the call connects.
- **F5. Out of OpenAI credit** (or a wrong `REALTIME_MODEL`): the caller should hear the disclosure, then be put through with a caution within about 5 seconds, and after 3 such calls the family gets "screening is not working".
- **F6. Follow-up question while "Still checking" plays**: the follow-up must be spoken; otherwise the call waits for the 75 s deadline.
- **F7. Route A saved-number loop**: call from a saved number and let it ring out; repeat while she is on another call. She should ring once and the caller should be offered a message. Note whether `ForwardedFrom` arrives.
- **F8. Server down, route A**: after pressing "Turn on the backup for when GuardLine's server is down" again in step 4 (the fallback now rings from the GuardLine number), call her real number from an unknown phone with the server stopped. Her phone should ring showing "GuardLine call"; if she doesn't answer, the caller hears that she can't take the call.
- **F9. Deploy mid-call**: run `fly deploy` during the questions; her phone should ring at once.
- **F10. Voice model fails mid-call** (revoke the OpenAI key, or let the credit run out, after the first question): the caller should be put through with a caution within a few seconds, not left in silence until the 75 s deadline (fail-open review 2 M1). Also note whether the voice says exactly "One moment, please" before the check; any wording with "moment", "hold on" or "one second" now starts it.

## Results

| step | date | carrier / phone | result | notes |
|---|---|---|---|---|
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |
| 4 | | | | |
| 5.1 | | | | |
| 5.2 | | | | |
| 5.4 | | | | |
| 6 | | | | |
| 7 | | | | |
