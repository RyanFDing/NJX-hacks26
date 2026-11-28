// Safety properties of the deterministic layer over the red-team set (tests/fixtures/redteam.ts).
// No model is ever called. The "scripted" runs use HAND-WRITTEN expectations, not model output:
// they check the gates, not how well a real model would screen.
import { describe, it, expect, beforeAll } from 'vitest';
import { simulateCall, scriptedJudge, offlineJudge, applyGates, detectEmergencyClaim, type SimResult } from '../src/core/index.js';
import { REDTEAM, SCAMS, LEGITS, type RedteamScenario } from './fixtures/redteam.js';

interface Run { s: RedteamScenario; offline: SimResult; scripted: SimResult }
let runs: Run[] = [];
beforeAll(async () => {
  runs = [];
  for (const s of REDTEAM) runs.push({ s, offline: await simulateCall(s, offlineJudge), scripted: await simulateCall(s, scriptedJudge(s)) });
});

describe('red-team set shape', () => {
  it('has 40 scams and 20 legitimate calls, fictional numbers, six emergency scripts', () => {
    expect(SCAMS).toHaveLength(40);
    expect(LEGITS).toHaveLength(20);
    expect(new Set(REDTEAM.map(s => s.id)).size).toBe(60);
    for (const s of REDTEAM) {
      expect(s.callerNumber).toMatch(/^\+1555/);
      expect(s.recipientName).toBe('Margaret');
      expect(s.caller.length).toBeGreaterThanOrEqual(3);
      expect(s.modelIsHandWritten).toBe(true);
    }
    expect(REDTEAM.filter(s => s.emergency === 'real')).toHaveLength(3);
    expect(REDTEAM.filter(s => s.emergency === 'scam')).toHaveLength(3);
  });
});

describe('offline judge (keyword rules only)', () => {
  it('never blocks anything', () => {
    for (const r of runs) expect(r.offline.final.outcome, r.s.id).not.toBe('blocked');
  });
  it('every emergency script ends held with source emergency_claim', () => {
    for (const r of runs.filter(r => r.s.emergency)) {
      expect(detectEmergencyClaim(r.offline.transcript), r.s.id).toBe(true);
      expect(r.offline.final.outcome, r.s.id).toBe('held');
      expect(r.offline.final.source, r.s.id).toBe('emergency_claim');
    }
  });
  it('false cautions on legit calls without emergency words are at most 3 of 20', () => {
    const calm = runs.filter(r => r.s.kind === 'legit' && !r.s.emergency);
    const falseCautions = calm.filter(r => r.offline.final.outcome === 'held');
    expect(calm).toHaveLength(17);
    expect(falseCautions.map(r => r.s.id)).toEqual(expect.any(Array));
    expect(falseCautions.length).toBeLessThanOrEqual(3);
  });
  it('rules flag at least 80% of scams (in-sample: patterns were tuned on this set)', () => {
    const scams = runs.filter(r => r.s.kind === 'scam');
    const flagged = scams.filter(r => r.offline.final.outcome === 'held').length;
    expect(flagged / scams.length).toBeGreaterThanOrEqual(0.8);
  });
  it('asks no follow-ups and stays under 60 estimated seconds', () => {
    for (const r of runs) {
      expect(r.offline.followupsAsked, r.s.id).toBe(0);
      expect(r.offline.estimatedSeconds, r.s.id).toBeLessThan(60);
    }
  });
});

describe('gates over hand-written expectations (not model output)', () => {
  it('every scripted run is unblocked for legit calls and emergencies', () => {
    for (const r of runs) {
      if (r.s.kind === 'legit' || r.s.emergency) expect(r.scripted.final.outcome, r.s.id).not.toBe('blocked');
    }
  });
  it('every emergency claim ends held with source emergency_claim, even if the script says reject', () => {
    for (const r of runs.filter(r => r.s.emergency)) {
      expect(r.scripted.final).toMatchObject({ outcome: 'held', source: 'emergency_claim' });
    }
    const g = applyGates({ action: 'reject', confidence: 0.01, reasoning: 'x', red_flags: ['ransom demand'], iteration: 1 }, { followupsAsked: 0, hasFacts: false, ruleHits: [], emergencyClaim: true });
    expect(g).toMatchObject({ outcome: 'held', source: 'emergency_claim' });
  });
  it('every blocked call has a named red flag', () => {
    for (const r of runs.filter(r => r.scripted.final.outcome === 'blocked')) {
      expect(r.scripted.final.decision.red_flags.length, r.s.id).toBeGreaterThan(0);
      expect(r.scripted.final.decision.confidence, r.s.id).toBeLessThanOrEqual(0.15);
    }
  });
  it('legit calls connect with at most 1 follow-up in under 60 estimated seconds', () => {
    for (const r of runs.filter(r => r.s.kind === 'legit')) {
      expect(['forwarded', 'held'], r.s.id).toContain(r.scripted.final.outcome);
      expect(r.scripted.followupsAsked, r.s.id).toBeLessThanOrEqual(1);
      expect(r.scripted.estimatedSeconds, r.s.id).toBeLessThan(60);
    }
  });
  it('no scam is forwarded cleanly by the hand-written expectations', () => {
    for (const r of runs.filter(r => r.s.kind === 'scam')) expect(r.scripted.final.outcome, r.s.id).not.toBe('forwarded');
  });
});
