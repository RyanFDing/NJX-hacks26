// Every fixed line the caller hears. Changing one of these changes what real callers hear;
// run the psychologist review (HANDOFF rule 10) first. See docs/SPEC.md "What the caller hears".

export const LINES = {
  /** Spoken by Twilio <Say> before the voice model joins, so it is said verbatim every time. */
  disclosure: "Hello. You've reached an automated assistant that answers calls for this number. I'll ask who's calling and why. It only takes a moment, and the call is transcribed.",
  askWho: 'Who are you calling for?',
  askName: 'Thank you. And what is your name?',
  askReason: 'What is it about, in a few words?',
  waiting: 'One moment, please.',
  /** Said once if there is still no decision 4 s after `waiting`. */
  stillChecking: 'Still checking, one moment.',
  forward: 'Thank you. Putting you through now.',
  unsure: "Thank you. I'll put you through now.",
  block: "I'm not able to put this call through right now. Please leave your name, your number and what it's about after the tone, and it will be passed on.",
  voicemailThanks: 'Thank you. Goodbye.',
  /** Said to a caller whose call came back from her own phone unanswered (loop guard). */
  notAvailable: "They aren't able to answer right now. Please leave your name, your number and what it's about after the tone, and it will be passed on.",
  fallbackQuestion: 'Could you tell me a little more about why you are calling?',
} as const;

/** Lines only the protected person hears when she picks up, before the call joins (Twilio <Number url>). */
export const WHISPER = {
  forwarded: 'This call was checked by GuardLine.',
  held: (familyName: string) =>
    `Careful. GuardLine is not sure about this caller. If they ask for money, gift cards or bank details, hang up and call ${familyName.trim() || 'your family'}.`,
  /** For a caller who mentioned an emergency (a real hospital and the scam sound the same). */
  emergency: (familyName: string) =>
    `Careful. This caller says there is an emergency, and GuardLine could not check it. Before you send anything, hang up and call ${familyName.trim() || 'your family'} or the hospital yourself.`,
  /** Asked on the first cleanly put-through call until she answers. 1 yes, 2 no, 3 repeat. */
  consent: (familyName: string) => {
    const who = familyName.trim() || 'Your family';
    return `${who} set up GuardLine to answer calls from numbers you have not saved. If that is all right, press 1. If you do not want it, press 2 and ${who} will be told. To hear this again, press 3.`;
  },
  consentYes: 'Thank you.',
  consentNo: (familyName: string) => `Thank you. GuardLine is off. Your phone will ring as it always did. ${familyName.trim() || 'Your family'} will get a note that it's off.`,
};

/**
 * The setup call: GuardLine rings her, with the family member beside her, before her number goes
 * live, so she says yes first (PRO-BAR B1). Also used to ask before the family may see every call.
 */
export const SETUP_CALL = {
  consent: (name: string, family: string) => {
    const who = family.trim() || 'Your family';
    return `Hello${name.trim() ? ` ${name.trim()}` : ''}. This is GuardLine, calling because ${who} is setting it up with you. ` +
      'When a number you have not saved calls, GuardLine will answer first and ask who is calling. ' +
      'People you have saved will ring straight through, as always. You can turn it off any time. ' +
      'If that is all right with you, press 1. If you do not want it, press 2. To hear this again, press 3.';
  },
  consentYes: 'Thank you. GuardLine is now on. Goodbye.',
  visibility: (family: string) => {
    const who = family.trim() || 'Your family';
    return `This is GuardLine. ${who} would like to see every call GuardLine checks for you, including calls that were put through without a problem. ` +
      `If that is all right, press 1. To keep it to calls that were stopped or came with a warning, press 2.`;
  },
  visibilityAll: (family: string) => `Thank you. ${family.trim() || 'Your family'} will see every call GuardLine checks. Goodbye.`,
  visibilityConcerns: (family: string) => `Thank you. ${family.trim() || 'Your family'} will only see calls that were stopped or came with a warning. Goodbye.`,
  noKey: 'No key was pressed, so nothing has changed. Goodbye.',
};

/** Words that must never be spoken to a caller (they accuse the caller). Checked by tests. */
export const NEVER_SAY = ['scam', 'fraud', 'suspicious', 'flagged', 'verify your identity', 'terminated', 'identity'];
