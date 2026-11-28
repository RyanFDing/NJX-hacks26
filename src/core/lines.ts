// Every fixed line the caller hears. Changing one of these changes what real callers hear;
// run the psychologist review (HANDOFF rule 10) first. See docs/SPEC.md "What the caller hears".

export const LINES = {
  /** Spoken by Twilio <Say> before the voice model joins, so it is said verbatim every time. */
  disclosure: "Hello. You've reached an automated assistant that answers calls for this number. I'll ask who's calling and why. It takes under a minute, and the call is transcribed.",
  askWho: 'Who are you calling for?',
  askName: 'Thank you. And what is your name?',
  askReason: 'What is it about, in a few words?',
  waiting: 'One moment, please.',
  /** Said once if there is still no decision 4 s after `waiting`. */
  stillChecking: 'Still checking, one moment.',
  forward: 'Thank you. Putting you through now.',
  unsure: "Thank you. I'll put you through now.",
  block: "I'm not able to put this call through. Please leave your name, your number and what it's about after the tone, and it will be passed on.",
  voicemailThanks: 'Thank you. Goodbye.',
  /** Said to a caller whose call came back from her own phone unanswered (loop guard). */
  notAvailable: "She isn't able to answer right now. Please leave your name, your number and what it's about after the tone, and it will be passed on.",
  fallbackQuestion: 'Could you tell me a little more about why you are calling?',
} as const;

/** Lines only the protected person hears when she picks up, before the call joins (Twilio <Number url>). */
export const WHISPER = {
  forwarded: 'This call was checked by GuardLine.',
  held: (familyName: string) =>
    `Careful. GuardLine could not check this caller. If they ask for money, gift cards or bank details, hang up and call ${familyName.trim() || 'your family'}.`,
  consent: 'GuardLine is now answering calls from numbers you have not saved. If that is all right with you, press 1.',
  consentThanks: 'Thank you.',
};

/** Words that must never be spoken to a caller (they accuse the caller). Checked by tests. */
export const NEVER_SAY = ['scam', 'fraud', 'suspicious', 'flagged', 'verify your identity', 'terminated', 'identity'];
