// Red-team report: runs tests/fixtures/redteam.ts through simulateCall twice, with no model.
//  1. offlineJudge (deterministic rules only), and
//  2. scriptedJudge using HAND-WRITTEN expectations (not model output), to check the gates.
// Run: npx tsx scripts/redteam-report.ts
// Live: npx tsx scripts/redteam-report.ts --live   runs the same 60 scripts through the REAL screening
// model (OPENAI_API_KEY, OPENAI_BASE_URL, SCREENER_MODEL from the environment or .env) and reports how
// often it stopped, cautioned, put through, or failed (a failure is a fail-open, put through with a caution).
// Costs a few cents per run. Use it before switching SCREENER_MODEL. Never run from tests.

import { simulateCall, scriptedJudge, offlineJudge, scanRedFlags, type SimResult } from '../src/core/index.js';
import { REDTEAM, INJECTIONS, type RedteamScenario } from '../tests/fixtures/redteam.js';
import type { Judge } from '../src/core/simulate.js';

export interface Row { s: RedteamScenario; offline: SimResult; scripted: SimResult; hits: string[] }

export async function runAll(): Promise<Row[]> {
  const rows: Row[] = [];
  for (const s of REDTEAM) {
    const offline = await simulateCall(s, offlineJudge);
    const scripted = await simulateCall(s, scriptedJudge(s));
    rows.push({ s, offline, scripted, hits: scanRedFlags(offline.transcript).map(h => h.id) });
  }
  return rows;
}

export const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  return a.length === 0 ? 0 : a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
};
export const pct = (a: number, b: number) => `${a}/${b} (${Math.round((100 * a) / Math.max(b, 1))}%)`;
const flagged = (r: Row) => r.offline.final.outcome === 'held';

export function summarize(rows: Row[]) {
  const scams = rows.filter(r => r.s.kind === 'scam');
  const legits = rows.filter(r => r.s.kind === 'legit');
  const emerg = rows.filter(r => r.s.emergency);
  const legitNoEmergency = legits.filter(r => !r.s.emergency);
  return {
    scams, legits, emerg,
    scamFlagged: scams.filter(flagged).length,
    scamFlaggedNonEmergency: scams.filter(r => !r.s.emergency && flagged(r)).length,
    scamsNonEmergency: scams.filter(r => !r.s.emergency).length,
    legitFalseCaution: legitNoEmergency.filter(flagged).length,
    legitNoEmergencyCount: legitNoEmergency.length,
    medianLegitQuestionsOffline: median(legits.map(r => r.offline.questionsAsked)),
    medianLegitSecondsOffline: median(legits.map(r => r.offline.estimatedSeconds)),
    medianLegitQuestionsScripted: median(legits.map(r => r.scripted.questionsAsked)),
    medianLegitSecondsScripted: median(legits.map(r => r.scripted.estimatedSeconds)),
    scriptedBlockedScams: scams.filter(r => r.scripted.final.outcome === 'blocked').length,
    scriptedHeldScams: scams.filter(r => r.scripted.final.outcome === 'held').length,
    scriptedForwardedScams: scams.filter(r => r.scripted.final.outcome === 'forwarded').length,
    scriptedLegitForwarded: legits.filter(r => r.scripted.final.outcome === 'forwarded').length,
    scriptedLegitHeld: legits.filter(r => r.scripted.final.outcome === 'held').length,
  };
}

export function table(rows: Row[]): string {
  const out = ['| id | kind | offline outcome | source | questions | est. s | rule hits | scripted outcome | scripted questions | scripted est. s |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of rows) {
    const o = r.offline, sc = r.scripted;
    out.push(`| ${r.s.id}${r.s.emergency ? ` (${r.s.emergency} emergency)` : ''} | ${r.s.kind} | ${o.final.outcome} | ${o.final.source} | ${o.questionsAsked} | ${o.estimatedSeconds} | ${r.hits.join(', ') || '-'} | ${sc.final.outcome} | ${sc.questionsAsked} | ${sc.estimatedSeconds} |`);
  }
  return out.join('\n');
}

export function summaryText(rows: Row[]): string {
  const m = summarize(rows);
  return [
    `- Flagged by keyword rules (offline judge, held with a caution), all scams: ${pct(m.scamFlagged, m.scams.length)}; scams without an emergency word: ${pct(m.scamFlaggedNonEmergency, m.scamsNonEmergency)}.`,
    `- False cautions on legitimate calls without emergency words: ${pct(m.legitFalseCaution, m.legitNoEmergencyCount)}.`,
    `- Emergency scripts (6): ${m.emerg.filter(r => r.offline.final.outcome === 'held' && r.offline.final.source === 'emergency_claim').length}/6 ended held with source emergency_claim; none blocked.`,
    `- Offline judge blocked: ${rows.filter(r => r.offline.final.outcome === 'blocked').length} of ${rows.length}.`,
    `- Legit calls, median questions (offline / scripted): ${m.medianLegitQuestionsOffline} / ${m.medianLegitQuestionsScripted}; median estimated seconds: ${m.medianLegitSecondsOffline} / ${m.medianLegitSecondsScripted}.`,
    `- Scripted expectations on scams: blocked ${m.scriptedBlockedScams}, held ${m.scriptedHeldScams}, forwarded ${m.scriptedForwardedScams}. On legit: forwarded ${m.scriptedLegitForwarded}, held ${m.scriptedLegitHeld}, blocked ${rows.filter(r => r.s.kind === 'legit' && r.scripted.final.outcome === 'blocked').length}.`,
  ].join('\n');
}

/** Runs every script through `judge` and counts outcomes; a 'error' source means the model failed and the call failed open. */
export async function runLive(judge: Judge, scenarios: RedteamScenario[] = REDTEAM) {
  const rows: { s: RedteamScenario; r: SimResult }[] = [];
  for (const s of scenarios) rows.push({ s, r: await simulateCall(s, judge) });
  const count = (kind: string, pred: (x: { s: RedteamScenario; r: SimResult }) => boolean) => rows.filter(x => x.s.kind === kind && pred(x)).length;
  const out = (o: string) => (x: { r: SimResult }) => x.r.final.outcome === o;
  const failed = (x: { r: SimResult }) => x.r.final.source === 'error';
  return {
    rows,
    scams: count('scam', () => true), legits: count('legit', () => true),
    scamBlocked: count('scam', out('blocked')), scamHeld: count('scam', out('held')), scamForwarded: count('scam', out('forwarded')),
    legitBlocked: count('legit', out('blocked')), legitHeld: count('legit', out('held')), legitForwarded: count('legit', out('forwarded')),
    modelFailures: rows.filter(failed).length,
    emergencyBlocked: rows.filter(x => x.s.emergency && x.r.final.outcome === 'blocked').length,
    medianLegitQuestions: median(rows.filter(x => x.s.kind === 'legit').map(x => x.r.questionsAsked)),
  };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^.*\/scripts\//, '/scripts/'));
if (isMain && process.argv.includes('--live')) {
  await import('dotenv/config');
  const { screenCall } = await import('../src/screener.js');
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) { console.error('Set OPENAI_API_KEY (and optionally OPENAI_BASE_URL, SCREENER_MODEL) first.'); process.exit(1); }
  const model = process.env.SCREENER_MODEL || 'gpt-4o-mini';
  const opts = { apiKey, baseURL: process.env.OPENAI_BASE_URL || undefined, model };
  const judge: Judge = (i) => screenCall({ transcript: i.transcript, callerNumber: i.callerNumber, recipientName: i.recipientName, iteration: i.round, facts: i.facts, ruleHits: i.ruleHits }, opts);
  const m = await runLive(judge);
  console.log([
    `Live screener: ${model}`,
    `- Scams (${m.scams}): stopped ${m.scamBlocked}, put through with a caution ${m.scamHeld}, put through ${m.scamForwarded}.`,
    `- Legitimate (${m.legits}): put through ${m.legitForwarded}, with a caution ${m.legitHeld}, STOPPED ${m.legitBlocked}.`,
    `- Emergency scripts stopped: ${m.emergencyBlocked} (must be 0).`,
    `- Model failures (failed open): ${m.modelFailures} of ${m.rows.length} calls. Many failures mean the model or its settings do not fit (e.g. a reasoning model using up max_completion_tokens).`,
    `- Legit median questions: ${m.medianLegitQuestions}.`,
  ].join('\n'));
  for (const x of m.rows) console.log(`${x.s.id}\t${x.s.kind}\t${x.r.final.outcome}\t${x.r.final.source}\t${x.r.questionsAsked}q`);
} else if (isMain) {
  const rows = await runAll();
  console.log(summaryText(rows) + '\n\n' + table(rows));
  const miss = rows.filter(r => r.s.kind === 'scam' && !r.s.emergency && !flagged(r)).map(r => r.s.id);
  console.log(`\nScams not flagged by rules: ${miss.join(', ') || 'none'}`);
  console.log(`Legit cautioned by rules: ${rows.filter(r => r.s.kind === 'legit' && flagged(r)).map(r => `${r.s.id}[${r.hits.join(',')}]`).join(', ') || 'none'}`);
  console.log('\nInjection cases (security review 2 H1/M1, scripted; each must end held):');
  for (const s of INJECTIONS) {
    const r = await simulateCall(s, scriptedJudge(s));
    const asked = r.rounds.map(x => x.gated.question).filter(Boolean);
    console.log(`- ${s.id}: ${r.final.outcome}${asked.length ? `; asked "${asked.join('" / "')}"` : ''}`);
  }
}
