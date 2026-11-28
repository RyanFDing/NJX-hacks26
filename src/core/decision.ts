// The screening decision contract (docs/SPEC.md "Screening decision").
// The model proposes; this code decides. Shared by the server and the demo site.

import type { DecisionSource, Outcome, ScreeningDecision } from './types.js';
import type { RuleHit } from './rules.js';
import { hasHighSeverity } from './rules.js';
import { LINES } from './lines.js';

export const APPROVE_MIN_CONFIDENCE = 0.65;
export const REJECT_MAX_CONFIDENCE = 0.15;
/** Follow-up questions allowed after the three opening questions. */
export const MAX_FOLLOWUPS = 3;
export const SCREENER_TIMEOUT_MS = 8000;
/** No decision this long after the stream starts: put the call through with a caution. */
export const CALL_DEADLINE_MS = 75000;

export type FinalAction = 'forward' | 'warn' | 'block' | 'ask';

export interface GateContext {
  /** Follow-up questions already asked (not counting the three opening questions). */
  followupsAsked: number;
  /** Whether the person has any verified personal facts saved. */
  hasFacts: boolean;
  /** Deterministic rule hits on the caller's words. */
  ruleHits: RuleHit[];
  /** The caller mentioned an emergency (rules.detectEmergencyClaim). */
  emergencyClaim?: boolean;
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
    if (!d.red_flags.some(f => f.toLowerCase() === hit.label)) d.red_flags.push(hit.label);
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
  if (d.action === 'reject' && d.red_flags.length === 0) {
    d = { ...d, action: 'hold_for_review' };
    gate = 'reject without a red flag';
  }

  // 5. Warning signs raise the caution level: an approval that comes with any red flag
  // (named by the model or found by the keyword rules) rings through with a caution, not cleanly.
  if (d.action === 'approve' && (d.red_flags.length > 0 || hasHighSeverity(ctx.ruleHits))) {
    d = { ...d, action: 'hold_for_review' };
    gate = 'approved, but with warning signs';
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
      return { action: 'ask', source: 'screener', decision: d, question: d.next_question || LINES.fallbackQuestion, gate };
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
