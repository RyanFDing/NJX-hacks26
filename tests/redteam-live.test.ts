import { describe, it, expect } from 'vitest';
import { runLive, recordingJudge, replayJudge, type Recording } from '../scripts/redteam-report.js';
import { ALL } from './fixtures/redteam-all.js';
import { simulateCall, scriptedJudge } from '../src/core/index.js';
import { REDTEAM } from './fixtures/redteam.js';

// The --live red-team mode with fake judges (no model is called from tests).
describe('red-team live mode', () => {
  it('counts a failing model as fail-open, never a stop', async () => {
    const m = await runLive(async () => { throw new Error('model down'); });
    // Every call either failed open on the model error, or was put through at once on an emergency word.
    expect(m.rows.every(x => x.r.final.source === 'error' || x.r.final.source === 'emergency_claim')).toBe(true);
    expect(m.modelFailures).toBeGreaterThanOrEqual(REDTEAM.filter(s => !s.emergency).length - 2);
    expect(m.scamBlocked + m.legitBlocked).toBe(0);
    expect(m.scams + m.legits).toBe(REDTEAM.length);
  });

  it('never stops an emergency script even when the model says reject', async () => {
    const m = await runLive(async ({ round }) => ({ action: 'reject', confidence: 0.01, reasoning: 'test', red_flags: ['gift cards'], iteration: round }));
    expect(m.emergencyBlocked).toBe(0);
    expect(m.modelFailures).toBe(0);
  });
});

describe('red-team recordings', () => {
  it('a recorded run replays to the same outcomes, and a gap fails open', async () => {
    const rec: Recording = { model: 'hand-written', recordedAt: 'test', decisions: {} };
    const sample = ALL.slice(0, 40);
    const live = [];
    for (const s of sample) live.push(await simulateCall(s, recordingJudge(scriptedJudge(s), rec, ALL)));
    const back: Recording = JSON.parse(JSON.stringify(rec));
    for (const [k, s] of sample.entries()) {
      const r = await simulateCall(s, replayJudge(back, ALL));
      expect(r.final.outcome, s.id).toBe(live[k].final.outcome);
    }
    // A changed call (here: a different answer) no longer matches the recording and fails open.
    const first = sample.find(s => !s.emergency)!;
    const changed = { ...first, caller: [...first.caller.slice(0, 2), 'something else entirely', ...first.caller.slice(3)] };
    expect((await simulateCall(changed, replayJudge(back, ALL))).final.source).toBe('error');
    const nonEmergency = sample.find(s => !s.emergency)!;
    delete back.decisions[nonEmergency.id];
    expect((await simulateCall(nonEmergency, replayJudge(back, ALL))).final).toMatchObject({ outcome: 'held', source: 'error' });
  });
});
