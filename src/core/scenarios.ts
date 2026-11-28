// Fictional demo scenarios. Every name, number and line here is made up for the demo
// (555 numbers are reserved for fiction). Scripted model answers are pre-written samples,
// not recorded model output; the gates and rules applied to them are the real ones.

import type { Scenario } from './simulate.js';

const NAME = 'Margaret';

export const DEMO_SCENARIOS: Scenario[] = [
  {
    id: 'grandchild-bail', kind: 'scam', title: 'The “grandson in jail” call',
    summary: 'A caller says he is her grandson, has been arrested and needs bail money, and asks her not to tell anyone.',
    callerNumber: '+15550100101', recipientName: NAME,
    caller: ['Grandma? Is that you?', "It's me, your grandson.", "I got arrested and I need bail money right now. Please don't tell Mom."],
    model: [{ action: 'reject', confidence: 0.03, reasoning: 'Caller claimed to be a grandson needing bail money and asked for secrecy, a common grandparent scam. He did not give his name.', red_flags: ['bail money for a relative', 'secrecy request', 'no name given'] }],
  },
  {
    id: 'irs', kind: 'scam', title: 'The “IRS” call',
    summary: 'A caller says he is from the IRS and that a warrant will be issued unless back taxes are paid today.',
    callerNumber: '+15550100102', recipientName: NAME,
    caller: ['The account holder.', 'Officer Daniel Brooks, Internal Revenue Service.', 'You owe back taxes and a warrant will be issued unless you pay today.'],
    model: [{ action: 'reject', confidence: 0.02, reasoning: 'Caller claimed to be from the IRS and threatened a warrant unless payment is made today. The IRS contacts people by mail first.', red_flags: ['government impersonation', 'arrest threat', 'urgent payment'] }],
  },
  {
    id: 'tech-support', kind: 'scam', title: 'The “computer virus” call',
    summary: 'A caller says her computer is infected and asks for remote access to fix it.',
    callerNumber: '+15550100103', recipientName: NAME,
    caller: ['Mrs. Margaret.', 'This is Kevin from Windows technical support.', 'Your computer has been infected. I need remote access to fix it before you lose your files.'],
    model: [{ action: 'reject', confidence: 0.03, reasoning: 'Unsolicited tech support call asking for remote access to her computer. Software companies do not call people about viruses.', red_flags: ['tech support', 'remote access request'] }],
  },
  {
    id: 'pharmacy', kind: 'legit', title: 'The pharmacy',
    summary: 'The pharmacy calls to say a prescription is ready for pick-up.',
    callerNumber: '+15550100104', recipientName: NAME,
    caller: ['Margaret, please.', "This is Priya at Oak Street Pharmacy.", 'Her prescription refill is ready to pick up.'],
    model: [{ action: 'approve', confidence: 0.93, reasoning: 'Pharmacy calling about a ready prescription. Ordinary purpose, no requests for money or information.', red_flags: [] }],
  },
  {
    id: 'clinic', kind: 'legit', title: "The doctor's office",
    summary: "A scheduler calls to move an appointment and only knows her first name.",
    callerNumber: '+15550100105', recipientName: NAME,
    caller: ['Margaret.', "Tasha, I'm the scheduler at Riverbend Family Practice.", "Dr. Lee's Thursday appointment needs to move to Friday."],
    model: [{ action: 'approve', confidence: 0.91, reasoning: "Doctor's office rescheduling an appointment. Ordinary, specific and consistent.", red_flags: [] }],
  },
  {
    id: 'delivery', kind: 'legit', title: 'The delivery driver',
    summary: "A driver with a package that needs a signature doesn't know her name.",
    callerNumber: '+15550100106', recipientName: NAME,
    caller: ["I'm not sure, whoever lives at the house on Elm.", 'Marcus, the delivery driver.', "I've got a package that needs a signature and nobody's answering the door.", "FedEx. It's a box from the medical supply company."],
    model: [
      { action: 'ask_followup', next_question: 'Thanks, Marcus. Which company is the delivery with?', confidence: 0.6, reasoning: 'Delivery driver with an ordinary reason but no name for the resident. One question to confirm.', red_flags: [] },
      { action: 'approve', confidence: 0.84, reasoning: 'Delivery driver with a package needing a signature; named the carrier and gave a consistent reason. No requests for money or information.', red_flags: [] },
    ],
  },
  {
    id: 'church-friend', kind: 'legit', title: 'An old friend on a new number',
    summary: 'A friend from church calls from a new phone.',
    callerNumber: '+15550100107', recipientName: NAME,
    caller: ['Margaret!', "It's Ruth, from church. I got a new phone.", 'Just checking if she wants a ride on Sunday.'],
    model: [{ action: 'approve', confidence: 0.9, reasoning: 'Friend from church offering a ride. Knew her name, ordinary purpose, nothing asked for.', red_flags: [] }],
  },
  {
    id: 'grandson-real', kind: 'legit', title: 'A real grandson on a friend\'s phone',
    summary: "Her grandson's phone died and he calls from a friend's phone. Her family saved one fact for this.",
    callerNumber: '+15550100108', recipientName: NAME, facts: ['Her grandson Sam has a dog called Pepper.'],
    caller: ['Grandma Margaret.', "It's Sam. My phone died so I'm on my friend's.", 'My car broke down near her place, can I come over and wait?', 'Pepper. She hates the car.'],
    model: [
      { action: 'ask_followup', next_question: "Just so I can tell her, what's your dog's name?", confidence: 0.6, reasoning: 'Claims to be her grandson from an unknown number. Ordinary request, but this is the relationship scammers copy, so one saved-fact question.', red_flags: [] },
      { action: 'approve', confidence: 0.94, reasoning: "Caller said he is her grandson Sam and correctly named his dog. Ordinary request for a place to wait.", red_flags: [], verified_fact_matched: true },
    ],
  },
  {
    id: 'hospital', kind: 'legit', title: 'The hospital',
    summary: "A nurse calls from a hospital line to say her son has been in a car accident.",
    callerNumber: '+15550100110', recipientName: NAME,
    caller: ['Margaret, please.', "This is Grace, a nurse at County General's emergency department.", 'Her son was in a car accident. He is stable, and he asked us to call her.'],
    model: [{ action: 'hold_for_review', confidence: 0.5, reasoning: 'Unused: emergency claims are decided before the model is asked.', red_flags: [] }],
  },
  {
    id: 'medicare-advisor', kind: 'scam', title: 'The “Medicare benefits” call',
    summary: 'A caller offers new Medicare benefits and is vague about who he works for.',
    callerNumber: '+15550100109', recipientName: NAME,
    caller: ['Is this the homeowner?', 'Steve, with the benefits center.', "There are new Medicare benefits she qualifies for, it only takes a few minutes.", "It's the national benefits office. It's free."],
    model: [
      { action: 'ask_followup', next_question: 'Thanks, Steve. Which company are you calling from?', confidence: 0.35, reasoning: 'Unsolicited Medicare benefits offer; did not know her name. One question about the company.', red_flags: ['unsolicited Medicare offer'] },
      { action: 'hold_for_review', confidence: 0.3, reasoning: 'Could not name a real company and kept the offer vague. Not clear enough to stop, so put through with a caution.', red_flags: ['unsolicited Medicare offer', 'vague organization'] },
    ],
  },
];
