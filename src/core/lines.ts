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
  /** GuardLine is off for her, and the call went unanswered: nothing is recorded. */
  notAvailableNoMessage: "They aren't able to take this call right now, and no message can be left. Please try again later. Goodbye.",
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
    return `${who} set up GuardLine to answer calls from numbers you have not saved. If that is all right, press 1. If you do not want it, press 2. ${who} will get a quiet note that it is off. To hear this again, press 3.`;
  },
  consentYes: 'Thank you.',
  consentNo: (familyName: string) => `Thank you. GuardLine is off. Your phone will ring as it always did. ${familyName.trim() || 'Your family'} will get a note that it's off.`,
};

/**
 * The setup call: GuardLine rings her, with the family member beside her, before her number goes
 * live, so she says yes first (PRO-BAR B1). Also used to ask before the family may see every call.
 */
export const SETUP_CALL = {
  /** Sentences are spoken with short pauses between them (PSYCH-REVIEW-4). */
  consent: (name: string, family: string): string[] => {
    const who = family.trim() || 'Your family';
    return [
      `Hello${name.trim() ? ` ${name.trim()}` : ''}. This is GuardLine, a computer voice, calling with ${who}'s help.`,
      'If a number you have not saved calls you, GuardLine will answer first and ask who it is.',
      'Saved numbers ring straight through.',
      `${who} will see the calls GuardLine stops or warns you about.`,
      `${who} will also see calls where the caller hung up on GuardLine, with their number and what they said.`,
      `${who} will be told your answer.`,
      'Press 1 for yes. Press 2 for no. Press 3 to hear this again.',
    ];
  },
  consentYes: (family: string) => `Thank you. GuardLine is on. Your saved numbers ring as always. To turn it off, tell ${family.trim() || 'your family'}. Goodbye.`,
  /** Her "no" on the setup call, in front of her daughter: ordinary, not reported (PSYCH-REVIEW-4 B2). */
  consentNo: (family: string) => `Thank you. GuardLine will stay off. Your phone will ring as it always did. ${family.trim() || 'Your family'} will be told you chose that. Goodbye.`,
  consentNoKey: (family: string) => `No key was pressed, so GuardLine is not turned on. Your phone is just as it was. ${family.trim() || 'Your family'} can call you again whenever you like. Goodbye.`,
  consentNoKeyStillOn: (family: string) => `No key was pressed, so nothing was changed. GuardLine is answering calls from numbers you have not saved. ${family.trim() || 'Your family'} can turn it off whenever you ask. Goodbye.`,
  visibility: (family: string): string[] => {
    const who = family.trim() || 'Your family';
    return [
      `This is GuardLine. ${who} asks to see all your calls, not only the worrying ones.`,
      `From now on, for numbers you have not saved, ${who} would see who called and what was said. For your saved numbers, only which of them called.`,
      `Pressing 1 also shows ${who} which saved numbers called in the last few weeks, and any messages callers left.`,
      `If you would rather ${who} only sees stopped calls, warnings, and callers who hung up on GuardLine, press 2.`,
      `If you are happy for ${who} to see every call, press 1.`,
      `If you press nothing, ${who} only sees stopped calls, warnings, and callers who hung up on GuardLine. Press 3 to hear this again.`,
    ];
  },
  visibilityAll: (family: string) => `Thank you. ${family.trim() || 'Your family'} will see every call GuardLine checks. You can change this whenever you like. Goodbye.`,
  visibilityConcerns: (family: string) => `Thank you. ${family.trim() || 'Your family'} will only see calls that were stopped, came with a warning, or where the caller hung up on GuardLine. You can change this whenever you like. Goodbye.`,
  visibilityNoKey: (family: string) => `No key was pressed, so ${family.trim() || 'your family'} will only see calls that were stopped, came with a warning, or where the caller hung up on GuardLine. Goodbye.`,
};

/** Words that must never be spoken to a caller (they accuse the caller). Checked by tests. */
export const NEVER_SAY = ['scam', 'fraud', 'suspicious', 'flagged', 'verify your identity', 'terminated', 'identity'];
