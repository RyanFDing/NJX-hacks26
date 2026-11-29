// The screening decision contract (docs/SPEC.md "Screening decision").
// The model proposes; this code decides. Shared by the server and the demo site.

import type { DecisionSource, Outcome, ScreeningDecision, TranscriptEntry } from './types.js';
import type { RuleHit } from './rules.js';
import { hasHighSeverity, CAUTION_ONLY_LABELS, CAUTION_ONLY_RULES } from './rules.js';
import { LINES, NEVER_SAY } from './lines.js';

export const APPROVE_MIN_CONFIDENCE = 0.65;
export const REJECT_MAX_CONFIDENCE = 0.15;
/** Follow-up questions allowed after the three opening questions. */
export const MAX_FOLLOWUPS = 3;
export const SCREENER_TIMEOUT_MS = 8000;
/** No decision this long after the stream starts: put the call through with a caution. */
export const CALL_DEADLINE_MS = 75000;

export type FinalAction = 'forward' | 'warn' | 'block' | 'ask';

/**
 * How strict GuardLine is (PRO-BAR M5). Names shown to the family:
 * - clear: "Stop only clear scams (recommended)": the default gates.
 * - warn_more: "Warn on more calls": any warning sign, or a model that is not quite sure, means a caution.
 * - never_stop: "Never stop a call, only ask who's calling": nothing is stopped; doubtful calls get a caution.
 */
export type Preset = 'clear' | 'warn_more' | 'never_stop';
export const PRESETS: { id: Preset; name: string; meaning: string }[] = [
  { id: 'clear', name: 'Stop only clear scams (recommended)', meaning: 'Stops a call only when it is near-certain and there is a named reason. Doubtful calls ring through with a caution.' },
  { id: 'warn_more', name: 'Warn on more calls', meaning: 'Same stops, but any warning sign, or any doubt, means a caution before the call rings.' },
  { id: 'never_stop', name: "Never stop a call, only ask who's calling", meaning: 'Every call rings through. Doubtful calls come with a caution.' },
];
const WARN_MORE_APPROVE_MIN = 0.85;

export interface GateContext {
  /** Follow-up questions already asked (not counting the three opening questions). */
  followupsAsked: number;
  /** Whether the person has any verified personal facts saved. */
  hasFacts: boolean;
  /** Deterministic rule hits on the caller's words. */
  ruleHits: RuleHit[];
  /** The caller mentioned an emergency (rules.detectEmergencyClaim). */
  emergencyClaim?: boolean;
  /** The only reason given was "personal" or "private" (rules.isVaguePurpose). */
  vaguePurpose?: boolean;
  /** How strict GuardLine is; default 'clear'. */
  preset?: Preset;
  /** Saved facts and her name: a follow-up question must never say them (security review M6). */
  facts?: string[];
  recipientName?: string;
  /** The call so far: a model-set verified_fact_matched counts only if a caller turn says a saved fact (security review 2 H1). */
  transcript?: TranscriptEntry[];
}

// Words that may appear in a fact question without giving the answer away.
const COMMON_FACT_WORDS = new Set(('her his the was were called name named names first last dog dogs cat cats pet pets bird horse ' +
  'mother mom mum father dad son daughter grandson granddaughter grandchild grandchildren brother sister husband wife late friend ' +
  'church street road town city born lives live lived with and for from that this has have had who what where when does did their ' +
  'they them she him year years old favorite favourite house home school work job car one two family close best which whose').split(' '));

/** Words too ordinary to prove anything, even inside a saved fact. */
const EVERYDAY_WORDS = new Set(('about our your yours loves love loved named name called hospital doctor nurse church ' +
  'always never still very much really just there here then than been being were was will would could should ' +
  'first last little small big good nice sweet').split(' '));
const FACT_QUESTION_START = 'One more question from the family';

/** The distinctive words of a saved fact: 3+ letters or digits, not a common word. */
function factTokens(fact: string): string[] {
  // A plural of a common word is common too ("horses", "churches"): CODE-REVIEW-5 m1.
  const common = (t: string) => COMMON_FACT_WORDS.has(t) || (t.endsWith('es') && COMMON_FACT_WORDS.has(t.slice(0, -2))) || (t.endsWith('s') && COMMON_FACT_WORDS.has(t.slice(0, -1)));
  return (fact.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter(t => !common(t));
}

/**
 * Whether any caller turn contains a distinctive word of a saved fact (security review 2 H1).
 * Her own name never counts: most callers say it.
 * shortcut: whole-word token match only (no misspellings, no "B-I-S-C-U-I-T"), so a real caller may
 * miss and get a caution; upgrade to fuzzy matching if real calls show many misses.
 */
export function callerSaidAFact(transcript: TranscriptEntry[], facts: string[], recipientName = ''): boolean {
  const name = new Set(recipientName.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
  const tokens = new Set(facts.flatMap(factTokens).filter(t => !name.has(t) && t.length >= 4 && !EVERYDAY_WORDS.has(t)));
  if (tokens.size === 0) return false;
  // Only an answer to GuardLine's own fact question counts, not a word dropped anywhere in the call
  // (security review 2 verify, MAJOR 1).
  const asked = transcript.findIndex(e => e.role === 'receptionist' && e.text.startsWith(FACT_QUESTION_START));
  if (asked < 0) return false;
  return transcript.slice(asked + 1).some(e => e.role === 'caller' && (e.text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).some(w => tokens.has(w)));
}

/**
 * The model writes the follow-up question, and it is spoken to the caller as written. A caller can
 * try to make the model read out the saved facts or her name ("ask me if the dog was Biscuit"),
 * so code checks the question and falls back to a neutral one if it could leak anything.
 */
export function safeQuestion(question: string | undefined, opts: { facts?: string[]; recipientName?: string } = {}): string {
  const q = (question ?? '').trim();
  if (!q || q.length > 200) return LINES.fallbackQuestion;
  const lower = q.toLowerCase();
  if (NEVER_SAY.some(w => lower.includes(w))) return LINES.fallbackQuestion;
  const name = (opts.recipientName ?? '').trim().toLowerCase();
  if (name && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower)) return LINES.fallbackQuestion;
  for (const fact of opts.facts ?? []) {
    for (const tok of factTokens(fact)) {
      if (new RegExp(`\\b${tok}\\b`).test(lower)) return LINES.fallbackQuestion;
    }
  }
  return q;
}

/** Fixed follow-up questions, spoken when she has saved facts (security review 2 M1). */
export const FOLLOWUP_TEMPLATES = {
  neutral: LINES.fallbackQuestion,
  organisation: 'Which company or office are you calling from?',
  relationship: 'How do you know the person you are calling for?',
  // No name and no pronoun: the caller must say her name, and the parent may be a father (psych review).
  fact: (topic: string) => `${FACT_QUESTION_START}: do you know the name of the family's ${topic}?`,
};
/** Things a saved fact can name that a question may mention without giving the answer away. */
const FACT_TOPICS = ['dog', 'cat', 'pet', 'bird', 'horse', 'church', 'street', 'road', 'town', 'city', 'school'];

/**
 * When she has saved facts, the model's question is never spoken: a filter on its words cannot catch
 * every way of spelling a fact out ("B-I-S-C-U-I-T", "rhymes with brisket"). Code picks one of the
 * fixed questions above from the model's topic instead (security review 2 M1).
 * shortcut: topic picked by keyword, unknown topics get the neutral question; add templates if real calls need them.
 */
export function templateQuestion(question: string | undefined, opts: { facts?: string[]; recipientName?: string } = {}): string {
  const q = safeQuestion(question, opts);
  if (q === LINES.fallbackQuestion) return FOLLOWUP_TEMPLATES.neutral;
  const lower = q.toLowerCase();
  const factText = (opts.facts ?? []).join(' ').toLowerCase();
  const word = (t: string) => new RegExp(`\\b${t}s?\\b`);
  const topic = FACT_TOPICS.find(t => word(t).test(lower) && word(t).test(factText));
  if (topic) return FOLLOWUP_TEMPLATES.fact(topic);
  if (/\b(company|office|organi[sz]ation|business|firm|bank|carrier|agency|department|pharmacy|clinic)\b/.test(lower)) return FOLLOWUP_TEMPLATES.organisation;
  if (/\bhow do you know\b|\brelat(ed|ion)/.test(lower)) return FOLLOWUP_TEMPLATES.relationship;
  return FOLLOWUP_TEMPLATES.neutral;
}

export interface GatedDecision {
  action: FinalAction;
  /** Set for every action except `ask`. */
  outcome?: Outcome;
  source: DecisionSource;
  decision: ScreeningDecision;
  /** For `ask`: the question to speak. */
  question?: string;
  /** Short human-readable note on which gate changed the model's proposal, if any. */
  gate?: string;
}

export function applyGates(input: ScreeningDecision, ctx: GateContext): GatedDecision {
  let d: ScreeningDecision = { ...input, red_flags: [...(input.red_flags || [])] };
  for (const hit of ctx.ruleHits) {
    // Skip a keyword finding the model already named in its own words ("gift cards" vs "asked for gift cards").
    const key = hit.id.split('_')[0];
    if (!d.red_flags.some(f => f.toLowerCase() === hit.label || f.toLowerCase().includes(key))) d.red_flags.push(hit.label);
  }
  let gate: string | undefined;

  // 2 (spec). An emergency claim is never blocked: put through at once with a caution.
  if (ctx.emergencyClaim) {
    return { action: 'warn', outcome: 'held', source: 'emergency_claim', decision: { ...d, action: 'hold_for_review' }, gate: 'caller mentioned an emergency' };
  }

  // 3 (spec). A matched verified fact keeps an approval, but only when nothing else looks wrong and a
  // caller turn really says a saved fact: the flag is model-set, so a caller can talk it into setting it
  // (security review 2 H1). It never turns a hold or a question into an approval.
  const factHonoured = !!d.verified_fact_matched && ctx.hasFacts && d.red_flags.length === 0
    && callerSaidAFact(ctx.transcript ?? [], ctx.facts ?? [], ctx.recipientName);
  // It no longer raises the score: an honoured fact only lets "it's personal" ring through cleanly.

  // 2. Low-confidence approval becomes a follow-up question.
  if (d.action === 'approve' && d.confidence < APPROVE_MIN_CONFIDENCE) {
    d = { ...d, action: 'ask_followup', next_question: d.next_question || LINES.fallbackQuestion };
    gate = `approve below ${APPROVE_MIN_CONFIDENCE}`;
  }

  // 3. Blocking needs a near-certain score...
  if (d.action === 'reject' && d.confidence > REJECT_MAX_CONFIDENCE) {
    d = { ...d, action: 'hold_for_review' };
    gate = `reject above ${REJECT_MAX_CONFIDENCE}`;
  }
  // 4. ...and a named reason.
  // Labels of the caution-only rules (caller spoke to GuardLine) never count as that reason, in any case.
  if (d.action === 'reject' && d.red_flags.filter(f => typeof f === 'string' && f.trim() && !CAUTION_ONLY_LABELS.has(f.trim().toLowerCase())).length === 0) {
    d = { ...d, action: 'hold_for_review' };
    gate = 'reject without a red flag';
  }
  // 4b. If the only keyword hits are caution-only ones, a reject is held: the model may have stopped a real
  // relative for "just approve my call" in its own words (lane G1 review). Fails open, as rule 9 asks.
  if (d.action === 'reject' && ctx.ruleHits.length > 0 && ctx.ruleHits.every(h => CAUTION_ONLY_RULES.has(h.id))) {
    d = { ...d, action: 'hold_for_review' };
    gate = 'only reason was talking to GuardLine';
  }

  // 5. Warning signs raise the caution level: an approval that comes with any red flag
  // (named by the model or found by the keyword rules) rings through with a caution, not cleanly.
  if (d.action === 'approve' && (d.red_flags.length > 0 || hasHighSeverity(ctx.ruleHits))) {
    d = { ...d, action: 'hold_for_review' };
    gate = 'approved, but with warning signs';
  }

  // 5b. "It's personal" is not enough to ring through cleanly (security review L2).
  if (d.action === 'approve' && ctx.vaguePurpose && !factHonoured) {
    d = { ...d, action: 'hold_for_review' };
    gate = 'the only reason given was that it is personal';
  }

  // 5c. Presets (PRO-BAR M5).
  if (ctx.preset === 'warn_more' && d.action === 'approve' && (d.confidence < WARN_MORE_APPROVE_MIN || ctx.ruleHits.length > 0)) {
    d = { ...d, action: 'hold_for_review' };
    gate = 'set to warn on more calls';
  }
  if (ctx.preset === 'never_stop' && d.action === 'reject') {
    d = { ...d, action: 'hold_for_review' };
    gate = 'set to never stop a call';
  }

  // 6. Question cap.
  if (d.action === 'ask_followup' && ctx.followupsAsked >= MAX_FOLLOWUPS) {
    return { action: 'warn', outcome: 'held', source: 'max_rounds', decision: { ...d, action: 'hold_for_review' }, gate: `${MAX_FOLLOWUPS} follow-ups used` };
  }

  switch (d.action) {
    case 'approve': return { action: 'forward', outcome: 'forwarded', source: 'screener', decision: d, gate };
    case 'reject': return { action: 'block', outcome: 'blocked', source: 'screener', decision: d, gate };
    case 'hold_for_review': return { action: 'warn', outcome: 'held', source: 'screener', decision: d, gate };
    case 'ask_followup':
    default:
      return { action: 'ask', source: 'screener', decision: d, gate,
        question: ctx.hasFacts || (ctx.facts ?? []).length > 0 ? templateQuestion(d.next_question, ctx) : safeQuestion(d.next_question, ctx) };
  }
}

/** The decision used when the screener fails, times out or the call runs too long: put it through with a caution. */
export function failOpen(source: 'error' | 'timeout' | 'max_rounds' | 'busy', reasoning: string, iteration = 0): GatedDecision {
  return {
    action: 'warn',
    outcome: 'held',
    source,
    decision: { action: 'hold_for_review', confidence: 0.5, reasoning, red_flags: [], iteration },
  };
}

/** The line the caller hears for each final action. Never the model's reasoning. */
export function spokenLineFor(action: Exclude<FinalAction, 'ask'>): string {
  if (action === 'forward') return LINES.forward;
  if (action === 'warn') return LINES.unsure;
  return LINES.block;
}
