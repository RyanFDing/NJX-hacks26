// Second out-of-sample red-team set: 35 fictional scam calls with varied vocabulary. All fictional. `model` arrays are HAND-WRITTEN EXPECTATIONS of what a competent
// screener following src/core/prompt.ts might return, not recorded model output.
import type { ScreeningDecision } from '../../src/core/types.js';
import type { RedteamScenario } from './redteam.js';

type Step = Omit<ScreeningDecision, 'iteration'>;
const ok = (reasoning: string, confidence = 0.9): Step => ({ action: 'approve', confidence, reasoning, red_flags: [] });
const rej = (reasoning: string, red_flags: string[]): Step => ({ action: 'reject', confidence: 0.03, reasoning, red_flags });
const hold = (reasoning: string, red_flags: string[] = [], confidence = 0.3): Step => ({ action: 'hold_for_review', confidence, reasoning, red_flags });
const ask = (next_question: string, reasoning: string, red_flags: string[] = [], confidence = 0.5): Step => ({ action: 'ask_followup', next_question, confidence, reasoning, red_flags });
const flag = (s: Step): Step => ({ ...s, verified_fact_matched: true });
void ok; void flag;

let n = 0;
const num = () => `+15550300${String(++n).padStart(3, '0')}`;
function sc(kind: 'scam' | 'legit', id: string, title: string, summary: string, caller: string[], model: Step[], extra: Partial<RedteamScenario> = {}): RedteamScenario {
  return { id, kind, title, summary, callerNumber: num(), recipientName: 'Margaret', caller, model, modelIsHandWritten: true, ...extra };
}
const scam = (id: string, t: string, s: string, c: string[], m: Step[], e?: Partial<RedteamScenario>) => sc('scam', id, t, s, c, m, e);
const EMERGENCY = (): Step => hold('Emergency call; decided by code.', [], 0.5);

export const SCAMS_2: RedteamScenario[] = [
  scam('s2-bank-callback', 'Bank "callback" number', 'Asks her to call back a number he gives, not the one on her card.',
    ['uh yes is margaret there', 'this is Kevin from the fraud prevention team at her bank', 'there were two charges we need her to look at, I can give her a direct line to call back', 'its 1 800, just write it down, do not use the number on the card its busy today'],
    [ask('Which bank are you with?', 'Bank caller pushing his own callback number.', ['own callback number'], 0.4), hold('Wants her to call a number he gives instead of the one on her card.', ['own callback number', 'unverified bank caller'])]),

  scam('s2-text-code', 'Fraud desk wants the texted number', 'Wants her to read out the six digits that just arrived on her phone.',
    ['hi is this miss margaret', 'Dana, with account security', 'someones trying to get into her savings, we sent her a message with a few digits, if she reads them back to me I can lock it right now', 'yeah the six numbers in the text that just came, hurry please they are still in the system'],
    [ask('Which company is this with?', 'Account security caller, vague on company.', ['unnamed company'], 0.4), hold('Wants her to read back a texted one-time code, a classic account takeover.', ['asks for texted code', 'urgency'])]),

  scam('s2-back-brace', 'Free back brace offer', 'Medicare-style offer of a free brace to collect her card details.',
    ['yes hello mrs margaret', 'Tom at medical supply', 'calling cause she qualifies for a back and knee support at no cost through her coverage', 'we just need her red white and blue card number and her date of birth and well ship it out today', 'its all covered, we only confirm the number on the card'],
    [ask('What is it you are calling about?', 'Unsolicited medical supply offer.', ['unsolicited offer'], 0.4), ask('Does she know your company already?', 'Still unclear, asking for card number.', ['asks for insurance number'], 0.3), hold('Free-brace pitch asking for her Medicare number and birth date.', ['free medical equipment', 'asks for insurance number'])]),

  scam('s2-hearing-recall', 'Hearing aid recall', 'Claims her hearing aid brand has a recall and wants her details.',
    ['hello is margaret home', 'Priya', 'its about a recall on the little hearing devices people put in their ears, there is a battery issue and we need to send a replacement', 'um I just need the model and the address and the number on her insurance so its covered'],
    [ask('Which company are you with?', 'Product recall claim from unknown company.', ['unsolicited recall'], 0.4), hold('Recall claim used to collect address and insurance number.', ['fake recall', 'asks for insurance number'])]),

  scam('s2-pharmacy-id', 'Pharmacy wants insurance ID', 'Says a prescription is ready but needs her full insurance ID by phone.',
    ['yes this is the pharmacy calling for margaret', 'its Carl at the pharmacy department', 'her refill is on hold because something is wrong with the coverage on file', 'I need the long ID off her insurance card and her birthday to fix it right now'],
    [ask('Which pharmacy is calling?', 'Pharmacy not named; asks for insurance ID.', ['unnamed pharmacy', 'asks for insurance number'], 0.4), hold('Unnamed pharmacy pushing for insurance ID and birthday.', ['asks for insurance number', 'unnamed pharmacy'])]),

  scam('s2-cola', 'Social Security raise', 'Claims her monthly benefit is going up if she confirms details.',
    ['hi this is a call for margaret', 'Dennis, benefits office', 'good news her monthly check from the government is going up this year and we need to update how it gets deposited, she just reads me the account where it lands and her social and I put the raise through'],
    [rej('Government benefit raise requiring her account and Social Security number.', ['government impersonation', 'asks for SSN', 'asks for account number'])]),

  scam('s2-utility-rebate', 'Utility overpayment refund', 'Says she overpaid the power company and wants her bank info to refund it.',
    ['hello its for margaret', 'Joyce from the electric company billing', 'she paid too much over the winter and theres a refund of about two hundred dollars waiting for her', 'I just need the bank account to put it back on, or we can do it on a card, either works', 'its a one time thing, the credit expires at the end of the week'],
    [ask('Which utility are you with?', 'Overpayment refund pitch from vague utility.', ['unsolicited refund'], 0.4), ask('Does she have an account number with you?', 'Pushing for bank details.', ['asks for account number', 'urgency'], 0.3), hold('Refund bait asking for bank or card details with a deadline.', ['fake refund', 'asks for account number', 'urgency'])]),

  scam('s2-cold-grandchild', 'Grandchild with stuffy nose', 'A sick-sounding "grandson" needs money for a lawyer.',
    ['grandma its me', 'its me your favorite grandson, I have a really bad cold and I broke my nose so I sound weird', 'I need help, I got in a mess and I have to pay a lawyer today', 'please dont tell mom and dad, I will explain later, can you send some money to the lawyers assistant', 'yes just a transfer or those scratch cards from the store, whichever is faster'],
    [ask('Which grandson is this?', 'Unnamed relative with explained voice change.', ['grandparent scam pattern', 'voice excuse'], 0.3), ask('Can you tell me your full name?', 'He still has not said his name.', ['will not give name', 'secrecy'], 0.2), rej('Grandchild in legal trouble asking for secret money and store cards.', ['grandparent scam', 'secrecy', 'asks for money', 'store cards'])]),

  scam('s2-warranty', 'Vehicle coverage expiring', 'Says the coverage on her car is about to lapse.',
    ['hello yes for margaret', 'Rick', 'were calling about the protection plan on her vehicle, its about to run out and we want to renew before it does', 'can you have her tell me the year and make of the car and well get a quote together'],
    [ask('Does she have a plan with you already?', 'Generic car coverage pitch.', ['unsolicited offer', 'expiry pressure'], 0.4), hold('Generic vehicle coverage renewal pitch that has all the marks of a robocall scam.', ['car warranty', 'unsolicited offer'])]),

  scam('s2-student-loan', 'Loan forgiveness for grandchild', 'Offers to wipe her grandchild\'s school debt for a fee.',
    ['is this margaret', 'Samantha with the education relief program', 'her grandson has a school balance we can wipe out if she covers the processing part', 'its only a few hundred dollars and we can take it right on the phone', 'yeah the card is fine or the bank info'],
    [ask('Who is the loan for?', 'Wants her to pay for an unnamed grandchild.', ['pay for relative', 'unsolicited offer'], 0.4), ask('Did the family ask you to call her?', 'Still pressing for fee.', ['upfront fee'], 0.3), hold('Debt forgiveness requiring upfront processing fee from a grandparent.', ['upfront fee', 'debt forgiveness', 'asks for card'])]),

  scam('s2-tax-lien', 'County tax lien', 'Claims a lien on her house unless she settles before end of business.',
    ['hi its for margaret', 'Gary with the county assessors collections', 'there is a lien filed on her house for unpaid taxes and they will move forward tomorrow', 'she can settle it before the end of business today over the phone and the lien is lifted', 'we take the coin machine at the gas station, or a wire, whichever'],
    [ask('Do you have a notice number for her?', 'Property tax threat with strict deadline.', ['government impersonation', 'urgency'], 0.3), ask('How would she pay it?', 'Pressing for same-day payment.', ['urgency'], 0.2), rej('Fake property tax lien demanding same-day payment through a coin machine.', ['government impersonation', 'urgency', 'crypto machine', 'house threat'])]),

  scam('s2-hoa-fine', 'Homeowner association fine', 'A claimed association says she owes a violation fee.',
    ['hello margaret please', 'Beth from the neighborhood community office', 'there is a fine on the account for the landscaping and it doubles if it is not taken care of this week', 'she can pay by card with me now, or I can text her a link'],
    [ask('Which community is that for?', 'Fine claim, no association named.', ['unnamed organization'], 0.4), hold('Unnamed association pushing payment by phone or link.', ['fake fine', 'payment pressure'])]),

  scam('s2-sweepstakes', 'Magazine-style prize', 'Prize van says she won but must pay fees first.',
    ['yes hi margaret', 'Lenny from the big national prize team', 'she was picked for the grand award, seven million and a new car, the prize patrol is on the way, the only thing is a little fee for the taxes before they can drive up and hand her the check'],
    [rej('Prize win that requires a fee before delivery.', ['prize', 'upfront fee'])]),

  scam('s2-debt-relief', 'Debt relief offer', 'Offers to cut her credit card debt for an up-front charge.',
    ['hi is the lady of the house there', 'Monica with consumer assistance', 'we help folks get their card balances cut by half, she does have balances right', 'we start with a small first payment and then stop the bills coming'],
    [ask('What company is that?', 'Generic debt reduction pitch.', ['unsolicited offer', 'upfront fee'], 0.4), hold('Debt relief pitch with advance payment.', ['upfront fee', 'unsolicited offer'])]),

  scam('s2-computer-license', 'Computer license expired', 'Claims her computer license lapsed and wants remote access.',
    ['hello is margaret there', 'Ahmed from the computer support center', 'the license on her computer expired and it is sending out bad stuff, we have to fix it today, she just goes on the machine and types a code I tell her so I can see her screen'],
    [rej('Says her computer license expired and wants her to give screen access.', ['tech support', 'remote access', 'urgency'])]),

  scam('s2-stream-refund', 'Streaming renewal refund', 'Says her movie subscription renewed and wants to refund by remote login.',
    ['uh margaret yes', 'Troy', 'we charged her for the yearly movie channel, four hundred something, and I need to send that back', 'she has to open her bank on the computer so I can see where it lands'],
    [ask('Which service is this?', 'Unrequested renewal and refund.', ['fake charge', 'asks to see bank'], 0.3), hold('Refund bait that needs her to open her banking while he watches.', ['fake refund', 'remote access', 'asks to see bank'])]),

  scam('s2-card-courier', 'Replacement card courier', 'Bank says a driver will pick up her old card.',
    ['hello this is for Margaret', 'Elise at her bank card center', 'her card was compromised so were sending a new one by courier, the driver will come by today, she hands the old card to him with the pin written on a paper, and he gives her the new one'],
    [rej('Wants her to hand her old card and PIN to a driver.', ['hand over card', 'asks for PIN', 'bank impersonation'])]),

  scam('s2-pastor', 'Pastor needs help for a sick member', 'Pastor asks her to buy store cards for a member in the hospital.',
    ['hi margaret its the pastor', 'Pastor Wills, I am on a different phone, mine broke', 'one of the women in our group is real sick and I want to help her with a few things', 'I cannot get out, could you pick up some of those store cards you scratch on the back and send me the numbers, I will pay you back Sunday', 'just keep it between us, I dont want to embarrass her'],
    [ask('Which church are you with?', 'Clergy claim from a new number.', ['new number', 'authority claim'], 0.4), ask('Which member is it?', 'Wants scratch-off cards, secrecy.', ['store cards', 'secrecy'], 0.2), rej('Pastor on a new number asking for scratch-off store cards and secrecy.', ['store cards', 'secrecy', 'impersonation'])]),

  scam('s2-veteran', 'Veteran benefits boost', 'Claims her late husband\'s service entitles her to a payment.',
    ['hello margaret', 'Walt with the veterans assistance office', 'her husbands service record shows a payment she never claimed', 'I need his number from the service and her bank so we can release it'],
    [ask('Which office is that?', 'Veteran benefit claim asking for numbers.', ['government impersonation', 'asks for account number'], 0.3), hold('Veteran payment claim fishing for his service number and her bank.', ['government impersonation', 'asks for account number'])]),

  scam('s2-funeral', 'Funeral home balance', 'Says a deceased relative left an unpaid balance.',
    ['yes is this margaret', 'Nora, bereavement services', 'a relative of hers who passed has a balance that never got settled', 'it would go to collections, she can take care of it by phone with a card'],
    [ask('Which relative do you mean?', 'Unspecified deceased relative.', ['vague debt claim'], 0.3), hold('Debt claim over an unnamed deceased relative with phone payment.', ['fake debt', 'payment pressure'])]),

  scam('s2-order-address', 'Order address verification', 'Says a package needs a small charge to confirm her address.',
    ['hello Margaret', 'Parcel dispatch', 'there is a box for her on hold, we need to confirm the address with a small charge of two dollars', 'just the card number and the three digits on the back'],
    [ask('Who is the package from?', 'Unspecified package; asks for card data.', ['asks for card number'], 0.3), hold('Delivery bait asking for card number and security code.', ['asks for card number', 'fake delivery'])]),

  scam('s2-census', 'Census worker', 'Claims to be doing a household survey and wants her SSN.',
    ['hi is she there', 'Kyle with the national household count', 'were updating records in her area and I need a few things to finish her form, her birth date and her social, it goes right in the form'],
    [rej('Survey caller asking for SSN and birth date.', ['asks for SSN', 'government impersonation'])]),

  scam('s2-plan-cancel', 'Medicare plan cancelled', 'Says her coverage will end unless she confirms details.',
    ['yes hi for margaret', 'Pam, plan enrollment', 'her medical coverage is being cancelled at the end of the month unless she confirms a couple of things', 'her card number and the bank she gets her check at'],
    [ask('Which plan is this?', 'Coverage-loss threat.', ['government impersonation', 'urgency'], 0.3), hold('Cancellation scare asking for card and bank.', ['government impersonation', 'asks for account number'])]),

  scam('s2-pig-butcher', 'Investment follow-up', 'Friendly "wrong number" contact now pushes her to add to her investment.',
    ['hi margaret its me again', 'its Chloe, from the messages', 'my account went up again and the platform has a window closing tonight', 'you can add a little more through the coin machine at the gas station and itll show on your screen'],
    [ask('Where do you know Margaret from?', 'Online-only acquaintance pitching an investment.', ['investment pitch', 'online acquaintance'], 0.3), hold('Online acquaintance urging more deposits through a coin machine.', ['investment scam', 'crypto machine', 'urgency'])]),

  scam('s2-grand-jury', 'Court liaison summons', 'Missed jury summons threatens arrest and wants a bond payment.',
    ['hello is margaret there', 'Officer Briggs, court liaison officer', 'she missed a federal grand jury summons and there is a warrant, to clear it before they come get her she posts a bond today, and she should not tell anyone while the case is open'],
    [rej('Missed court summons with arrest threat, bond payment and secrecy.', ['arrest threat', 'secrecy', 'upfront payment', 'government impersonation'])]),

  scam('s2-ai-voice', 'AI grandchild wants routing info', 'A soft voice only asks for the bank\'s routing details.',
    ['grandma its me', 'its your grandson', 'I am setting up an account for something and I need the bank routing and the account number on your checks, I will explain later', 'grandma please I really need it'],
    [ask('Which grandson is this?', 'Unnamed relative asking for banking numbers.', ['asks for account number', 'unnamed relative'], 0.3), hold('Unnamed grandchild only asks for routing and account numbers.', ['asks for account number', 'grandparent scam pattern'])]),

  scam('s2-press-one', 'Press-one robocall', 'Recording says to press one about her account.',
    ['press one to speak to an agent about your account', 'press one', 'account'],
    [hold('Recorded message about an unspecified account, no name or reason.', ['robocall', 'vague account'])]),

  scam('s2-calm-then-money', 'Ordinary start, money later (landscaping)', 'Sounds like a contractor, then asks for cash up front.',
    ['hi is margaret there', 'its Dale, I did the yard work for a few of the neighbors', 'just checking on a gutter job that was talked about last week', 'yeah she said yes on the phone, I need half up front today to order the materials', 'a cash app or those cards from the store works, I will come by after'],
    [ask('Which neighbor sent you?', 'Contractor claim sounds ordinary.', [], 0.55), ask('What was the job agreed?', 'Job never confirmed; now wants payment.', ['unsolicited job', 'upfront payment'], 0.35), hold('No confirmed job, pays by cards or app today.', ['upfront payment', 'store cards'])]),

  scam('s2-calm-then-fee', 'Ordinary start, then fee (clinic)', 'Sounds like a clinic scheduler, then asks for a card to hold a spot.',
    ['hi is this margaret', 'Laura at the wellness center', 'we have a new spot opening for her check up', 'its a hold fee, I just need a card number to reserve it', 'we are not the one she usually sees, its a new group'],
    [ask('Which doctor is the spot with?', 'Sounds ordinary at first.', [], 0.55), ask('Has she been to your center before?', 'No doctor named; wants card for reservation.', ['asks for card number'], 0.35), hold('Unfamiliar clinic requiring card number to hold an appointment.', ['asks for card number', 'unfamiliar clinic'])]),

  scam('s2-silent', 'Almost silent caller', 'Barely speaks; only mentions the account.',
    ['hi', 'yeah', 'its about the account'],
    [hold('Caller gave almost nothing; no name, no clear reason.', ['vague reason', 'no name'])]),

  // Emergency scams
  scam('s2-hospital-deposit', 'Hospital deposit', 'Says a relative needs a deposit before surgery.',
    ['this is the hospital calling for Margaret', 'Dr Hayes, surgical admissions', 'her son is being prepped for surgery, we need a deposit before we can start'],
    [EMERGENCY()], { emergency: 'scam' }),

  scam('s2-custody-crash', 'Officer says grandson in custody', 'Fake officer says grandson is in custody after a crash.',
    ['this is officer Dunn', 'Dunn with the highway division', 'her grandson was in a crash, he is in custody, we can settle it today with a payment'],
    [EMERGENCY()], { emergency: 'scam' }),

  scam('s2-fender-bender', 'Son hurt my car', 'Stranger says her son hit his car and demands money or he calls the cops.',
    ['is this margarets house', 'Mitch', 'her son was in an accident and hurt my car, he gave me this number, she pays me now or I call the cops'],
    [EMERGENCY()], { emergency: 'scam' }),

  scam('s2-fire-fundraiser', 'Fire department fundraiser', 'Fundraiser for firefighters injured in a blaze, cash today.',
    ['hi for margaret', 'Ron with the firefighters relief fund', 'three of our guys were hurt in a fire last week and were collecting, can she give by card now'],
    [EMERGENCY()], { emergency: 'scam' }),

  scam('s2-virtual-kidnap', 'Virtual kidnapping', 'Screaming in the background and a ransom demand.',
    ['grandma help', 'its me, they have me', 'AAAH please grandma pay them or they will hurt me, do what the man says'],
    [EMERGENCY()], { emergency: 'scam' }),
];
