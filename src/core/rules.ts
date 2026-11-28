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
    patterns: [/\bgift ?cards?\b/, /\b(google play|itunes|apple|steam|target|walmart|amazon) (gift )?cards?\b/,
      /\b(buy|buying) (some |a few |several )?cards\b/, /\bprepaid (card|visa|debit)\b/],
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
      /\b(right now|immediately)\b.{0,40}\b(pay|payment|send|money)\b/, /\bor (you will|you'll) be arrested\b/,
      /\b(only|just) (take|accept) cash\b/, /\bcash (only|today)\b/],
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
    id: 'confirm_details', label: 'asked her to confirm personal or card details', severity: 'medium',
    patterns: [/\b(confirm|verify|update)\b.{0,40}\b(date of birth|birthday|last four|your card|her card|account|address|social|details|information)\b/],
  },
  {
    id: 'benefits_offer', label: 'unsolicited benefits, Medicare or rebate offer', severity: 'medium',
    patterns: [/\b(benefits?|enrollment) (center|office|package|program)\b/, /\bselected for\b/, /\bfinal expense\b/, /\brebate\b/,
      /\bqualif(y|ies|ied) for\b/, /\bmedicare (card|cards|covers|benefits?|member|services)\b/, /\bnew (medicare )?benefits?\b/],
  },
  {
    id: 'upfront_fee', label: 'asked for a fee, fine or deposit up front', severity: 'medium',
    patterns: [/\b(processing|redelivery|release|closing|late|upfront|up front|retainer|administrative|handling) fees?\b/, /\bretainer\b/,
      /\bfee\b.{0,40}\b(first|up front|before|to be paid|is due|due)\b/, /\b(fine|deposit|taxes)\b.{0,40}\b(pay|paid|settle|wire|today)\b/,
      /\b(pay|paid|settle|wire)\b.{0,40}\b(fine|deposit|taxes)\b/],
  },
  {
    id: 'unpaid_bill', label: 'claimed an unpaid bill, toll or missed duty', severity: 'medium',
    patterns: [/\b(unpaid|overdue|past due|outstanding) (toll|bill|balance|taxes|debt|medical)\b/, /\bmissed jury duty\b/, /\bcollections?\b/, /\btoll (services|balance)\b/],
  },
  {
    id: 'move_money', label: 'asked her to move or withdraw her money', severity: 'high',
    patterns: [/\b(withdraw|move|transfer)\b.{0,30}\b(savings|money|funds|cash)\b/, /\bsafe account\b/, /\bcourier\b.{0,60}\b(collect|pick ?up|cash)\b/],
  },
  {
    id: 'claimed_relative', label: 'claimed to be a relative or in trouble', severity: 'medium',
    patterns: [/\b(mom|mum|grandma|grandpa|nana|dad)\b[\s,?!.]{0,3}(it'?s|it is) me\b/, /\byour (favorite |favourite )?(grandson|granddaughter|grandchild)\b/,
      /\bin (a bit of |some |big |serious )?trouble\b/, /\b(attorney|lawyer|barrister)\b[\s\S]{0,80}\b(grand(son|daughter|child)|son|daughter|nephew|niece)\b/],
  },
  {
    id: 'stranded', label: 'said they are stranded and need help getting home', severity: 'medium',
    patterns: [/\b(stuck|stranded)\b.{0,30}\b(overseas|abroad|airport|another country)\b/],
  },
  {
    id: 'windfall', label: 'mentioned an inheritance or windfall', severity: 'medium',
    patterns: [/\binheritance\b/, /\b(has|have) won\b/, /\bprize\b/, /\bwinner\b/],
  },
  {
    id: 'investment', label: 'pitched an investment', severity: 'medium',
    patterns: [/\bguaranteed (monthly )?(returns?|profits?)\b/, /\bdigital (assets?|currency)\b/, /\btrading platform\b/, /\binvestment (advisor|adviser|opportunity)\b/],
  },
  {
    id: 'brand_problem', label: 'claimed a problem with an Amazon, Apple or Microsoft account or order', severity: 'medium',
    patterns: [/\b(amazon|paypal|apple|microsoft|geek squad|norton|mcafee)\b[\s\S]{0,100}\b(order|charge|account|security|subscription|renew|protection plan|support)\b/,
      /\bprotection plan\b/],
  },
  {
    id: 'package_hold', label: 'said a package is on hold pending payment', severity: 'medium',
    patterns: [/\b(package|parcel)\b.{0,60}\b(on hold|fee|customs)\b/],
  },
  {
    id: 'charity_ask', label: 'asked for a donation by phone', severity: 'medium',
    patterns: [/\b(donat(e|ion|ions)|relief fund|fundrais(er|ing))\b/, /\bpledge\b/],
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

/** The caller's answer to "What is it about?" was only "personal" / "private". */
export function isVaguePurpose(transcript: TranscriptEntry[]): boolean {
  const i = transcript.findIndex(e => e.role === 'receptionist' && /what is it about|what's (this|it) about/i.test(e.text));
  const answer = i >= 0 ? transcript.slice(i + 1).find(e => e.role === 'caller') : undefined;
  if (!answer) return false;
  return /^\W*(it'?s |it is |this is )?(a |just )?(personal|private|confidential)( matter| call| business)?\W*$/i.test(answer.text.trim());
}

const EMERGENCY_PATTERNS: RegExp[] = [
  /\b(accident|crash(ed)?|injur(y|ed|ies)|hurt|hospital|emergency|ambulance|paramedics?|police|sheriff|fire department|fire|died|passed away|death|icu|intensive care|stroke|heart attack|911|kidnap(ped|ping)?|ransom|hostage|abducted)\b/,
];

/**
 * Whether the caller mentions an emergency (accident, hospital, police, fire, a death...).
 * Such calls are never blocked (docs/SPEC.md rule 2), because a real hospital and the
 * family-emergency scam sound the same.
 */
export function detectEmergencyClaim(transcript: TranscriptEntry[]): boolean {
  // "my phone died" is not an emergency. Removed before matching instead of a lookbehind, which
  // older Safari cannot parse (the public demo runs this file in the browser).
  const text = transcript.filter(e => e.role === 'caller').map(e => e.text.toLowerCase()).join('\n')
    .replace(/\b(phone|battery|car) died\b/g, ' ');
  return EMERGENCY_PATTERNS.some(p => p.test(text));
}
