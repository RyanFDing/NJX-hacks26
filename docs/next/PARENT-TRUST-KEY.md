# Design note: she saves a caller herself, during the call (not built)

From PRO-BAR "What the plan was missing: the first call from a real friend".

**Why.** Today only the family member can turn a caller into a saved number ("Always let this number through" in the dashboard). If her friend Linda calls from a new phone, Linda answers three questions every time until the family notices. Margaret is the one who knows Linda; she should be able to say so herself, without a dashboard.

**What it would do.** When GuardLine puts a call through cleanly, the whisper she hears ("This call was checked by GuardLine.") ends with one optional line: "If you know this person, press 9 at any time to let them straight through next time." Pressing 9 during the call (Twilio can listen for a digit on her leg) saves the caller's number as a saved number, and the family sees "Saved by Mom during a call" in the saved list. Nothing is asked after a caution or an emergency call.

**Contract.** A `saved_by` column on saved numbers (`family` or `her`), and a `/voice/her-key` route on her leg's `<Number url>` that gathers one digit without blocking the call. The caller never hears it.

**Hard parts.** Listening for a digit on her leg while the two are talking needs `<Gather>` in the whisper, which delays the connection; a background DTMF detector (Twilio's call-event features) may avoid that but was not checked from this session. A pressed 9 by accident saves a scammer who passed the screen; the family can remove it, and saved numbers still get a caution if the carrier says the caller ID failed verification.

**Psych risks.** One more thing to remember for a 78-year-old. Offer it only after she has used GuardLine for two weeks, and only in the whisper of clean calls.

**Smallest test.** Five older adults, a scripted friend call: do they press 9 when they know the caller, and never when they don't?
