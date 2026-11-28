import { describe, it, expect } from 'vitest';
import { runLive } from '../scripts/redteam-report.js';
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
