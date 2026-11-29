import type { DecisionSource, Outcome } from './core/types.js';
export type { TranscriptEntry, ScreeningDecision, Outcome, DecisionSource } from './core/types.js';

export interface CallRecord {
  id: string;
  recipient_id?: string | null;
  caller_number: string;
  caller_name: string | null;
  stated_relationship: string | null;
  stated_purpose: string | null;
  knew_recipient_name: boolean | null;
  confidence_score: number | null;
  risk_reasoning: string | null;
  red_flags?: string[] | null;
  outcome: Outcome;
  decision_source?: DecisionSource | null;
  questions_asked?: number | null;
  screening_ms?: number | null;
  /** Whether the caller said anything (used by the callback rule). */
  caller_spoke?: boolean | null;
  transcript: string | null;
  voicemail_sid?: string | null;
  voicemail_seconds?: number | null;
  /** Written transcript of the voice message, for family members who cannot listen. */
  voicemail_text?: string | null;
  /** The family's own setup test call: kept out of the caution banner and the week's counts. */
  is_test?: number | boolean;
  created_at: string;
}

export interface Contact {
  id: string;
  phone_number: string;
  name: string;
  relationship: string | null;
  kind: 'trusted' | 'emergency';
}

/** Kept for the old name used in tests and scripts. */
export type WhitelistEntry = Contact;

export interface SecurityFact {
  id: string;
  fact: string;
  created_at: string;
}

/** A row of the recipients table, secrets included. Never send this to a browser. */
export interface RecipientRow {
  id: string;
  name: string;
  label: string;
  family_name: string;
  real_number: string;
  guardline_number: string;
  route: 'A' | 'B';
  carrier: string | null;
  visibility: 'concerns' | 'all';
  alert_forwarded: number;
  retention_days: number;
  ntfy_server: string;
  ntfy_topic: string;
  ntfy_token: string | null;
  consent_at: string | null;
  declined_at: string | null;
  /** When screening started. Null until she said yes on the setup call (or the admin chose the first-call fallback). */
  live_at: string | null;
  weekly_summary: number;
  last_summary_at: string | null;
  preset: 'clear' | 'warn_more' | 'never_stop';
  /** She kept the default when asked to share every call (no repeat asks for 30 days). */
  visibility_declined_at: string | null;
  /** When the first call reached GuardLine for her (kept when history is deleted). */
  reached_at: string | null;
  /** The family's time zone (from their browser), for the evening weekly summary. */
  time_zone: string | null;
  fallback_set: number;
  fallback_flow_sid: string | null;
  family_code_hash: string | null;
  /** The family that owns this person; null for the install's own people (managed by the admin). */
  family_id?: string | null;
  created_at: string;
}

/** What the API returns for a protected person. */
export interface Recipient {
  id: string;
  name: string;
  label: string;
  family_name: string;
  real_number: string;
  guardline_number: string;
  route: 'A' | 'B';
  carrier: string | null;
  visibility: 'concerns' | 'all';
  alert_forwarded: boolean;
  retention_days: number;
  ntfy_server: string;
  ntfy_topic: string;
  has_ntfy_token: boolean;
  consent_at: string | null;
  declined_at: string | null;
  live_at: string | null;
  weekly_summary: boolean;
  preset: 'clear' | 'warn_more' | 'never_stop';
  /** She kept the default when asked to share every call (no repeat asks for 30 days). */
  visibility_declined_at: string | null;
  /** When the first call reached GuardLine for her (kept when history is deleted). */
  reached_at: string | null;
  /** The family's time zone (from their browser), for the evening weekly summary. */
  time_zone: string | null;
  fallback_set: boolean;
  has_family_code: boolean;
  created_at: string;
}
