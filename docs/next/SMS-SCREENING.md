# Design note: SMS screening (not built)

**Why.** Text scams ("your package is on hold, pay $1.99", "Hi Mom, new number") now reach older adults as often as calls. GuardLine already owns the number and the decision core.

**What it would do.** Texts to her GuardLine number from unsaved numbers go to the same screener with a text prompt (no voice, no questions). Outcome: forward the text to her phone with a prefix ("Checked by GuardLine:" or "Careful, GuardLine is not sure about this text:"), or hold it for the family with a high push. Links are never forwarded in held texts; the family sees them in the dashboard. Saved numbers pass straight through.

**Contract.** Reuse `applyGates` with the same rules: a text is only held (never silently dropped) when the model is near-certain and names a reason; emergency words always forward with a caution. Add `channel: 'call' | 'sms'` to the call record.

**Hard parts.** Route A does not work for SMS: carriers do not forward texts on no answer, so SMS screening needs route B (she uses the GuardLine number) or an app. US A2P 10DLC registration is required to send texts from a Twilio number at volume; for one person forwarding a handful of texts it may still be required. Cost: about $0.008 per text each way (search summary, unverified) plus a screener call.

**Psych risks.** A delayed text from a grandchild feels like a lost text. Never hold a text for longer than the screener's 8 s timeout; on timeout, forward with a caution.

**Smallest test.** Five families on route B for two weeks: count texts held, texts the family released, and texts she says she missed.
