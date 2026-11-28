// Every fixed line the caller hears. Changing one of these changes what real callers hear;
// run the psychologist review (HANDOFF rule 10) first. See docs/SPEC.md "What the caller hears".

export const LINES = {
  /** Spoken by Twilio <Say> before the voice model joins, so it is said verbatim every time. */
  disclosure: 'Hello. This is an automated assistant that answers calls for this number. It takes about a minute, and the call is transcribed to check it.',
  askWho: 'Who are you calling for?',
  askName: 'Thank you. And what is your name?',
  askReason: 'What is it about, in a few words?',
  waiting: 'One moment, please.',
  forward: 'Thank you. Putting you through now.',
  unsure: "Thank you. I'll put you through now.",
  block: "I'm not able to put this call through. If you need to reach them, please leave a short message after the tone.",
  voicemailThanks: 'Thank you. Your message will be passed on. Goodbye.',
  fallbackQuestion: 'Could you tell me a little more about why you are calling?',
} as const;

/** Words that must never be spoken to a caller (they accuse the caller). Checked by tests. */
export const NEVER_SAY = ['scam', 'fraud', 'suspicious', 'flagged', 'verify your identity', 'terminated'];
