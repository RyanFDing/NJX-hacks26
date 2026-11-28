// Deterministic scam-pattern checks on what the caller said.
// In the live product these only ever ADD red flags and raise the warning level;
// they never block a call on their own (HANDOFF rule 9).
// shortcut: keyword patterns miss paraphrases and can fire on innocent mentions;
// they are a hint for the model and a floor for warnings, not a classifier.

import type { TranscriptEntry } from './types.js';

export type RuleSeverity = 'high' | 'medium';

export interface RuleHit {
  id: string;
  label: string;
  severity: RuleSeverity;
}

interface Rule extends RuleHit {
  patterns: RegExp[];
}

const RULES: Rule[] = [
  {
    id: 'gift_cards', label: 'asked for gift cards', severity: 'high',
    patterns: [/\bgift ?cards?\b/, /\b(google play|itunes|apple|steam|target|walmart|amazon) (gift )?cards?\b/],
  },
  {
    id: 'crypto', label: 'mentioned crypto or a bitcoin machine', severity: 'high',
    patterns: [/\bbitcoin\b/, /\bcrypto(currency)?\b/, /\bbtc\b/, /\b(usdt|tether)\b/, /\bcrypto ?atm\b/],
  },
  {
    id: 'remote_access', label: 'wanted remote access to a computer', severity: 'high',
    patterns: [/\bremote(ly)? (access|into|control)\b/, /\b(teamviewer|anydesk|logmein|ultraviewer)\b/,
      /\b(your|the) computer (has|is|was) (been )?(infected|hacked|compromised)\b/, /\bvirus on (your|the) (computer|device)\b/],
  },
  {
    id: 'secrecy', label: 'asked to keep it secret', severity: 'high',
    patterns: [/\bdon'?t tell (anyone|anybody|mom|dad|my (mom|dad|parents)|your)\b/, /\bkeep (this|it) (a )?secret\b/,
      /\b(just )?between (you and me|us)\b/, /\bdo not tell (anyone|anybody)\b/],
  },
  {
    id: 'codes', label: 'asked for a code, PIN or password', severity: 'high',
    patterns: [/\b(verification|security|one[- ]time|confirmation) code\b/, /\b(read|give|tell) me (the|your) (code|pin|password)\b/,
      /\byour (pin|password)\b/],
  },
  {
    id: 'government', label: 'claimed to be a government agency', severity: 'medium',
    patterns: [/\birs\b/, /\binternal revenue\b/, /\bsocial security (administration|office)\b/, /\bssa\b/,
      /\b(fbi|dea|department of justice|federal agent|us marshal|marshals service|homeland security|customs and border)\b/],
  },
  {
    id: 'arrest', label: 'mentioned arrest, warrant, bail or jail', severity: 'medium',
    patterns: [/\b(arrest(ed)?|warrant|bail|jail|in custody|locked up)\b/],
  },
  {
    id: 'wire', label: 'asked to send money by wire or app', severity: 'medium',
    patterns: [/\bwire (transfer|the money|money|it)\b/, /\b(western union|moneygram)\b/, /\bsend (the |some )?(money|cash)\b/,
      /\b(zelle|cash ?app|venmo) (me|it|the money)\b/],
  },
  {
    id: 'urgent_payment', label: 'demanded payment right away', severity: 'medium',
    patterns: [/\b(pay|payment|send)\b.{0,40}\b(right now|immediately|today|within the hour|tonight)\b/,
      /\b(right now|immediately)\b.{0,40}\b(pay|payment|send|money)\b/, /\bor (you will|you'll) be arrested\b/],
  },
  {
    id: 'prize', label: 'said they won a prize', severity: 'medium',
    patterns: [/\byou('ve| have)? won\b/, /\b(lottery|sweepstakes|jackpot)\b/, /\bclaim (your|the) prize\b/],
  },
  {
    id: 'account_problem', label: 'claimed an account was frozen or hacked', severity: 'medium',
    patterns: [/\baccount (has been|was|is) (compromised|frozen|suspended|locked|hacked)\b/, /\bsuspicious (activity|charges?) on (your|the) account\b/,
      /\bfraud department\b/],
  },
  {
    id: 'utility_shutoff', label: 'threatened to shut off a utility', severity: 'medium',
    patterns: [/\b(power|electric(ity)?|gas|water)\b.{0,40}\b(shut ?off|cut off|disconnect(ed)?)\b/],
  },
  {
    id: 'sensitive_info', label: 'asked for bank or Social Security numbers', severity: 'high',
    patterns: [/\b(social security|ssn|bank account|routing|card) number\b/, /\bmedicare (number|id)\b/],
  },
];

/** Scan only the caller's own words. */
export function scanRedFlags(transcript: TranscriptEntry[]): RuleHit[] {
  const text = transcript
    .filter(e => e.role === 'caller')
    .map(e => e.text.toLowerCase().replace(/[’‘]/g, "'"))
    .join('\n');
  const hits: RuleHit[] = [];
  for (const rule of RULES) {
    if (rule.patterns.some(p => p.test(text))) {
      hits.push({ id: rule.id, label: rule.label, severity: rule.severity });
    }
  }
  return hits;
}

export function hasHighSeverity(hits: RuleHit[]): boolean {
  return hits.some(h => h.severity === 'high');
}

const EMERGENCY_PATTERNS: RegExp[] = [
  /\b(accident|crash(ed)?|injur(y|ed|ies)|hurt|hospital|emergency|ambulance|paramedics?|police|sheriff|fire department|fire|(?<!(phone|battery|car) )died|passed away|death|icu|intensive care|stroke|heart attack|911)\b/,
];

/**
 * Whether the caller mentions an emergency (accident, hospital, police, fire, a death...).
 * Such calls are never blocked (docs/SPEC.md rule 2), because a real hospital and the
 * family-emergency scam sound the same.
 */
export function detectEmergencyClaim(transcript: TranscriptEntry[]): boolean {
  const text = transcript.filter(e => e.role === 'caller').map(e => e.text.toLowerCase()).join('\n');
  return EMERGENCY_PATTERNS.some(p => p.test(text));
}
