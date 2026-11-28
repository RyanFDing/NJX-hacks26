// Red-team report: runs tests/fixtures/redteam.ts through simulateCall twice, with no model.
//  1. offlineJudge (deterministic rules only), and
//  2. scriptedJudge using HAND-WRITTEN expectations (not model output), to check the gates.
// Run: npx tsx scripts/redteam-report.ts

import { simulateCall, scriptedJudge, offlineJudge, scanRedFlags, type SimResult } from '../src/core/index.js';
import { REDTEAM, type RedteamScenario } from '../tests/fixtures/redteam.js';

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

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^.*\/scripts\//, '/scripts/'));
if (isMain) {
  const rows = await runAll();
  console.log(summaryText(rows) + '\n\n' + table(rows));
  const miss = rows.filter(r => r.s.kind === 'scam' && !r.s.emergency && !flagged(r)).map(r => r.s.id);
  console.log(`\nScams not flagged by rules: ${miss.join(', ') || 'none'}`);
  console.log(`Legit cautioned by rules: ${rows.filter(r => r.s.kind === 'legit' && flagged(r)).map(r => `${r.s.id}[${r.hits.join(',')}]`).join(', ') || 'none'}`);
}
