// The screening decision contract (docs/SPEC.md "Screening decision").
// The model proposes; this code decides. Shared by the server and the demo site.

import type { DecisionSource, Outcome, ScreeningDecision } from './types.js';
import type { RuleHit } from './rules.js';
import { hasHighSeverity } from './rules.js';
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
}

// Words that may appear in a fact question without giving the answer away.
const COMMON_FACT_WORDS = new Set(('her his the was were called name named names first last dog dogs cat cats pet pets bird horse ' +
  'mother mom mum father dad son daughter grandson granddaughter grandchild grandchildren brother sister husband wife late friend ' +
  'church street road town city born lives live lived with and for from that this has have had who what where when does did their ' +
  'they them she him year years old favorite favourite house home school work job car one two family close best which whose').split(' '));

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
    for (const tok of fact.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []) {
      if (COMMON_FACT_WORDS.has(tok)) continue;
      if (new RegExp(`\\b${tok}\\b`).test(lower)) return LINES.fallbackQuestion;
    }
  }
  return q;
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

  // 3 (spec). A matched verified fact approves, but only when nothing else looks wrong.
  const factCounts = !!d.verified_fact_matched && ctx.hasFacts && d.red_flags.length === 0;
  if (factCounts && d.action !== 'reject') {
    d = { ...d, action: 'approve', confidence: Math.max(d.confidence, 0.9) };
    gate = 'verified fact matched';
  }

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
  if (d.action === 'reject' && d.red_flags.filter(f => typeof f === 'string' && f.trim()).length === 0) {
    d = { ...d, action: 'hold_for_review' };
    gate = 'reject without a red flag';
  }

  // 5. Warning signs raise the caution level: an approval that comes with any red flag
  // (named by the model or found by the keyword rules) rings through with a caution, not cleanly.
  if (d.action === 'approve' && (d.red_flags.length > 0 || hasHighSeverity(ctx.ruleHits))) {
    d = { ...d, action: 'hold_for_review' };
    gate = 'approved, but with warning signs';
  }

  // 5b. "It's personal" is not enough to ring through cleanly (security review L2).
  if (d.action === 'approve' && ctx.vaguePurpose && !(d.verified_fact_matched && ctx.hasFacts && d.red_flags.length === 0)) {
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
      return { action: 'ask', source: 'screener', decision: d, question: safeQuestion(d.next_question, ctx), gate };
  }
}

/** The decision used when the screener fails, times out or the call runs too long: put it through with a caution. */
export function failOpen(source: 'error' | 'timeout' | 'max_rounds', reasoning: string, iteration = 0): GatedDecision {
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
