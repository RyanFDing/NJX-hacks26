// Shared types. This folder has no Node or browser imports: it is compiled for the
// server (tsx) and for the static demo site (tsc -p tsconfig.site.json).

export type Role = 'caller' | 'receptionist';

export interface TranscriptEntry {
  role: Role;
  text: string;
  timestamp: string;
}

export type ScreenerAction = 'ask_followup' | 'approve' | 'reject' | 'hold_for_review';

export interface ScreeningDecision {
  action: ScreenerAction;
  next_question?: string;
  confidence: number;
  reasoning: string;
  red_flags: string[];
  iteration: number;
  verified_fact_matched?: boolean;
}

/** What happened to the call. `held` means "put through with a caution". */
/** `missed`: she did not answer a call GuardLine had put through; the caller was offered a voice message. */
export type Outcome = 'forwarded' | 'held' | 'blocked' | 'whitelisted' | 'hung_up' | 'missed';

export type DecisionSource =
  | 'trusted'
  | 'emergency'
  | 'emergency_claim'
  | 'screener'
  | 'rules'
  | 'timeout'
  | 'error'
  | 'max_rounds'
  | 'callback'
  | 'caller'
  | 'loop'
  /** Rang straight through with no check and no warning to her (restart, or Twilio unreachable). */
  | 'direct'
  /** Too many calls were being checked at once: put through with the caution and no check (security review 2 M3). */
  | 'busy';
