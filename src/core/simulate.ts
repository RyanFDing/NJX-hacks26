// Text simulation of a screened call: the same opening questions, the real decision gates
// and the real rules, with a pluggable judge (scripted model answers, offline rules, or a
// live model). Used by the demo site, the friction measurements (G7) and the red-team set.

import type { ScreeningDecision, TranscriptEntry } from './types.js';
import { scanRedFlags, detectEmergencyClaim, isVaguePurpose, type RuleHit } from './rules.js';
import { applyGates, failOpen, spokenLineFor, type GatedDecision, MAX_FOLLOWUPS } from './decision.js';
import { LINES } from './lines.js';
import { checkIfKnewName } from './names.js';

export interface JudgeInput {
  transcript: TranscriptEntry[];
  round: number;
  ruleHits: RuleHit[];
  recipientName: string;
  facts: string[];
  callerNumber: string;
}
export type Judge = (input: JudgeInput) => Promise<ScreeningDecision>;

export interface Scenario {
  id: string;
  title: string;
  kind: 'scam' | 'legit';
  /** One line shown before the run, e.g. "A caller says he is the grandson and needs bail." */
  summary: string;
  callerNumber: string;
  recipientName: string;
  facts?: string[];
  /** Caller replies in order: who they are calling for, their name, the reason, then answers to follow-ups. */
  caller: string[];
  /** Scripted model answers, one per screening round (for replays without a model). */
  model?: Omit<ScreeningDecision, 'iteration'>[];
}

export interface SimRound {
  ruleHits: RuleHit[];
  decision: ScreeningDecision;
  gated: GatedDecision;
}

export interface SimResult {
  transcript: TranscriptEntry[];
  final: GatedDecision;
  rounds: SimRound[];
  /** Receptionist questions after the disclosure (3 opening questions + follow-ups). */
  questionsAsked: number;
  followupsAsked: number;
  /** Estimated seconds from answer to the final line ending, from the timing model below. */
  estimatedSeconds: number;
  knewName: boolean;
}

// Timing model (estimate, labelled as such wherever shown). Speech rate about 150 words a
// minute; the live bridge waits 0.8 s of caller silence, 2.5 s before screening, and the
// screener call itself takes about 1.5 s.
const WORDS_PER_SECOND = 2.5;
const CALLER_SILENCE_S = 0.8;
const SCREENING_DELAY_S = 2.5;
const MODEL_LATENCY_S = 1.5;

export function speakSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return words / WORDS_PER_SECOND + 0.3;
}

export function scriptedJudge(scenario: Scenario): Judge {
  return async ({ round }) => {
    const step = scenario.model?.[round - 1];
    if (!step) throw new Error(`No scripted model answer for round ${round}`);
    return { ...step, iteration: round };
  };
}

/**
 * Offline stand-in for the model, used only in the demo when no key is given. Labelled as such.
 * Like the real product, keyword rules alone never block: the worst outcome is a caution.
 */
export const offlineJudge: Judge = async ({ ruleHits, round, transcript }) => {
  const labels = ruleHits.map(h => h.label);
  if (ruleHits.length > 0) {
    return { action: 'hold_for_review', confidence: 0.4, reasoning: `Offline keyword rules: the caller ${labels.join(', ')}. With no model to judge, GuardLine puts the call through with a caution.`, red_flags: labels, iteration: round };
  }
  const said = transcript.filter(e => e.role === 'caller').map(e => e.text).join(' ').trim();
  if (said.split(/\s+/).length < 4) {
    return { action: 'hold_for_review', confidence: 0.5, reasoning: 'Offline keyword rules: the caller said very little.', red_flags: [], iteration: round };
  }
  return { action: 'approve', confidence: 0.86, reasoning: 'Offline keyword rules: no warning signs in what the caller said.', red_flags: [], iteration: round };
};

export async function simulateCall(scenario: Scenario, judge: Judge): Promise<SimResult> {
  const transcript: TranscriptEntry[] = [];
  let clock = 0;
  const start = Date.UTC(2026, 0, 1, 12, 0, 0);
  const say = (role: 'caller' | 'receptionist', text: string) => {
    clock += speakSeconds(text);
    transcript.push({ role, text, timestamp: new Date(start + clock * 1000).toISOString() });
    if (role === 'caller') clock += CALLER_SILENCE_S;
  };
  clock += speakSeconds(LINES.disclosure);

  const callerLines = [...scenario.caller];
  const nextCaller = () => callerLines.shift() ?? '';

  say('receptionist', LINES.askWho);
  say('caller', nextCaller());
  say('receptionist', LINES.askName);
  say('caller', nextCaller());
  say('receptionist', LINES.askReason);
  say('caller', nextCaller());
  say('receptionist', LINES.waiting);

  const rounds: SimRound[] = [];
  let followups = 0;
  let final: GatedDecision | null = null;

  for (let round = 1; round <= MAX_FOLLOWUPS + 1 && !final; round++) {
    clock += SCREENING_DELAY_S + MODEL_LATENCY_S;
    const ruleHits = scanRedFlags(transcript);
    const emergencyClaim = detectEmergencyClaim(transcript);
    let decision: ScreeningDecision;
    let gated: GatedDecision;
    try {
      if (emergencyClaim) {
        // Decided at once, without waiting for the model (spec rule 2).
        clock -= MODEL_LATENCY_S;
        decision = { action: 'hold_for_review', confidence: 0.5, reasoning: 'The caller mentioned an emergency. GuardLine never stops these calls, so it was put through at once with a caution.', red_flags: ruleHits.map(h => h.label), iteration: round };
        gated = applyGates(decision, { followupsAsked: followups, hasFacts: false, ruleHits, emergencyClaim });
        rounds.push({ ruleHits, decision, gated });
        final = gated;
        break;
      }
      decision = await judge({ transcript: [...transcript], round, ruleHits, recipientName: scenario.recipientName, facts: scenario.facts ?? [], callerNumber: scenario.callerNumber });
      gated = applyGates(decision, { followupsAsked: followups, hasFacts: (scenario.facts ?? []).length > 0, ruleHits, vaguePurpose: isVaguePurpose(transcript), facts: scenario.facts ?? [], recipientName: scenario.recipientName });
    } catch (err) {
      gated = failOpen('error', `Screener unavailable (${err instanceof Error ? err.message : String(err)}). Put through with a caution.`, round);
      decision = gated.decision;
    }
    rounds.push({ ruleHits, decision, gated });

    if (gated.action === 'ask') {
      say('receptionist', gated.question!);
      followups++;
      const answer = nextCaller();
      if (!answer) {
        final = { action: 'warn', outcome: 'hung_up', source: 'caller', decision: gated.decision, gate: 'caller did not answer' };
        break;
      }
      say('caller', answer);
    } else {
      final = gated;
    }
  }
  if (!final) final = failOpen('max_rounds', 'Follow-up limit reached. Put through with a caution.');
  if (final.outcome !== 'hung_up') say('receptionist', spokenLineFor(final.action as 'forward' | 'warn' | 'block'));

  return {
    transcript,
    final,
    rounds,
    questionsAsked: 3 + followups,
    followupsAsked: followups,
    estimatedSeconds: Math.round(clock),
    knewName: checkIfKnewName(transcript, scenario.recipientName),
  };
}
