import { describe, it, expect } from 'vitest';
import {
  applyGates, failOpen, spokenLineFor, scanRedFlags, parseDecision, simulateCall, scriptedJudge, offlineJudge,
  DEMO_SCENARIOS, LINES, NEVER_SAY, MAX_FOLLOWUPS, checkIfKnewName,
  type ScreeningDecision, type TranscriptEntry,
} from '../src/core/index.js';

const t = (role: 'caller' | 'receptionist', text: string): TranscriptEntry => ({ role, text, timestamp: '2026-01-01T00:00:00Z' });
const d = (over: Partial<ScreeningDecision>): ScreeningDecision => ({ action: 'approve', confidence: 0.9, reasoning: 'r', red_flags: [], iteration: 1, ...over });
const ctx = { followupsAsked: 0, hasFacts: false, ruleHits: [] };

describe('applyGates', () => {
  it('forwards a confident approval', () => {
    expect(applyGates(d({}), ctx)).toMatchObject({ action: 'forward', outcome: 'forwarded', source: 'screener' });
  });
  it('turns a low-confidence approval into a question', () => {
    const g = applyGates(d({ confidence: 0.5 }), ctx);
    expect(g.action).toBe('ask');
    expect(g.question).toBe(LINES.fallbackQuestion);
  });
  it('never blocks above the reject threshold', () => {
    expect(applyGates(d({ action: 'reject', confidence: 0.3, red_flags: ['x'] }), ctx)).toMatchObject({ action: 'warn', outcome: 'held' });
  });
  it('never blocks without a named red flag', () => {
    expect(applyGates(d({ action: 'reject', confidence: 0.02, red_flags: [] }), ctx)).toMatchObject({ action: 'warn', outcome: 'held' });
    // A blank flag is not a named reason (fail-open review m1).
    expect(applyGates(d({ action: 'reject', confidence: 0.02, red_flags: [' '] }), ctx)).toMatchObject({ action: 'warn', outcome: 'held' });
    expect(parseDecision('{"action":"reject","confidence":0.02,"reasoning":"x","red_flags":[""," "]}', 1).red_flags).toEqual([]);
  });
  it('blocks a near-certain reject with a red flag', () => {
    expect(applyGates(d({ action: 'reject', confidence: 0.02, red_flags: ['gift cards'] }), ctx)).toMatchObject({ action: 'block', outcome: 'blocked' });
  });
  it('a rule hit counts as a red flag for blocking', () => {
    const ruleHits = [{ id: 'gift_cards', label: 'asked for gift cards', severity: 'high' as const }];
    const g = applyGates(d({ action: 'reject', confidence: 0.02 }), { ...ctx, ruleHits });
    expect(g.action).toBe('block');
    expect(g.decision.red_flags).toContain('asked for gift cards');
  });
  it('a high-severity rule hit downgrades an approval to a warning', () => {
    const ruleHits = [{ id: 'secrecy', label: 'asked to keep it secret', severity: 'high' as const }];
    expect(applyGates(d({}), { ...ctx, ruleHits })).toMatchObject({ action: 'warn', outcome: 'held' });
  });
  it('a matched verified fact approves', () => {
    const g = applyGates(d({ action: 'ask_followup', confidence: 0.5, verified_fact_matched: true }), { ...ctx, hasFacts: true });
    expect(g).toMatchObject({ action: 'forward' });
    expect(g.decision.confidence).toBeGreaterThanOrEqual(0.9);
  });
  it('a verified fact counts for nothing when there is a red flag (M1)', () => {
    const g = applyGates(d({ action: 'approve', confidence: 0.5, verified_fact_matched: true, red_flags: ['bail money'] }), { ...ctx, hasFacts: true });
    expect(g.action).toBe('ask');
  });
  it('an emergency claim overrides a reject', () => {
    const g = applyGates(d({ action: 'reject', confidence: 0.01, red_flags: ['x'] }), { ...ctx, emergencyClaim: true });
    expect(g).toMatchObject({ action: 'warn', outcome: 'held', source: 'emergency_claim' });
  });
  it('a verified fact never overrides a reject', () => {
    const g = applyGates(d({ action: 'reject', confidence: 0.02, red_flags: ['x'], verified_fact_matched: true }), { ...ctx, hasFacts: true });
    expect(g.action).toBe('block');
  });
  it('caps follow-up questions and then warns', () => {
    const g = applyGates(d({ action: 'ask_followup', next_question: 'q?' }), { ...ctx, followupsAsked: MAX_FOLLOWUPS });
    expect(g).toMatchObject({ action: 'warn', outcome: 'held', source: 'max_rounds' });
  });
  it('failOpen puts the call through with a warning', () => {
    expect(failOpen('timeout', 'slow')).toMatchObject({ action: 'warn', outcome: 'held', source: 'timeout' });
  });
});

describe('safeQuestion (security M6) and vague purpose (L2)', () => {
  it('keeps an ordinary question', async () => {
    const { safeQuestion } = await import('../src/core/index.js');
    expect(safeQuestion("Just so I can tell her, what's your dog's name?", { facts: ['Her first dog was called Biscuit.'], recipientName: 'Margaret' })).toBe("Just so I can tell her, what's your dog's name?");
  });
  it('replaces a question that would leak a fact, her name, or accuse', async () => {
    const { safeQuestion } = await import('../src/core/index.js');
    const opts = { facts: ['Her first dog was called Biscuit.'], recipientName: 'Margaret' };
    expect(safeQuestion('Was the dog called Biscuit?', opts)).toBe(LINES.fallbackQuestion);
    expect(safeQuestion('Are you calling for Margaret?', opts)).toBe(LINES.fallbackQuestion);
    expect(safeQuestion('This sounds suspicious, who are you?', opts)).toBe(LINES.fallbackQuestion);
    expect(safeQuestion('x'.repeat(300), opts)).toBe(LINES.fallbackQuestion);
    expect(safeQuestion(undefined, opts)).toBe(LINES.fallbackQuestion);
  });
  it('applyGates uses it for follow-ups', () => {
    const g = applyGates(d({ action: 'ask_followup', confidence: 0.5, next_question: 'Is her dog Biscuit?' }), { ...ctx, facts: ['Dog: Biscuit'], recipientName: 'Margaret' });
    expect(g.question).toBe(LINES.fallbackQuestion);
  });
  it('"it\'s personal" alone is put through with a caution, not cleanly', async () => {
    const { isVaguePurpose } = await import('../src/core/index.js');
    const tr = [t('receptionist', LINES.askReason), t('caller', "It's personal.")];
    expect(isVaguePurpose(tr)).toBe(true);
    expect(isVaguePurpose([t('receptionist', LINES.askReason), t('caller', 'Her prescription is ready.')])).toBe(false);
    expect(applyGates(d({}), { ...ctx, vaguePurpose: true })).toMatchObject({ action: 'warn', outcome: 'held' });
  });
});

describe('presets (PRO-BAR M5)', () => {
  it('"warn on more calls" cautions a not-quite-sure approval and any keyword hit', () => {
    expect(applyGates(d({ confidence: 0.8 }), { ...ctx, preset: 'warn_more' })).toMatchObject({ outcome: 'held' });
    expect(applyGates(d({ confidence: 0.95 }), { ...ctx, preset: 'warn_more' })).toMatchObject({ outcome: 'forwarded' });
    expect(applyGates(d({ confidence: 0.95 }), { ...ctx, preset: 'warn_more', ruleHits: [{ id: 'wire', label: 'x', severity: 'medium' as const }] })).toMatchObject({ outcome: 'held' });
  });
  it('"never stop a call" turns a stop into a caution', () => {
    expect(applyGates(d({ action: 'reject', confidence: 0.01, red_flags: ['gift cards'] }), { ...ctx, preset: 'never_stop' })).toMatchObject({ action: 'warn', outcome: 'held' });
    expect(applyGates(d({ action: 'reject', confidence: 0.01, red_flags: ['gift cards'] }), ctx)).toMatchObject({ action: 'block' });
  });
});

describe('spoken lines', () => {
  it('never contain accusing words', () => {
    const all = [...Object.values(LINES), spokenLineFor('forward'), spokenLineFor('warn'), spokenLineFor('block')].join(' ').toLowerCase();
    for (const word of NEVER_SAY) expect(all).not.toContain(word);
  });
  it('the disclosure says it is automated and transcribed', () => {
    expect(LINES.disclosure).toMatch(/automated assistant/);
    expect(LINES.disclosure).toMatch(/transcribed/);
  });
});

describe('scanRedFlags', () => {
  it('finds gift cards and secrecy in caller speech', () => {
    const hits = scanRedFlags([t('caller', "Buy Google Play cards and don't tell anyone.")]);
    expect(hits.map(h => h.id)).toEqual(expect.arrayContaining(['gift_cards', 'secrecy']));
  });
  it('ignores the receptionist', () => {
    expect(scanRedFlags([t('receptionist', 'gift cards bitcoin')])).toEqual([]);
  });
  it('a dead phone is not an emergency', async () => {
    const { detectEmergencyClaim } = await import('../src/core/index.js');
    expect(detectEmergencyClaim([t('caller', "My phone died so I'm on my friend's.")])).toBe(false);
    expect(detectEmergencyClaim([t('caller', 'He was in an accident and is at the hospital.')])).toBe(true);
  });
  it('stays quiet on ordinary calls', () => {
    expect(scanRedFlags([t('caller', 'Her prescription refill is ready to pick up at the pharmacy.')])).toEqual([]);
    expect(scanRedFlags([t('caller', "Hi, it's Ruth from church, do you want a ride on Sunday?")])).toEqual([]);
  });
  it('handles curly apostrophes', () => {
    expect(scanRedFlags([t('caller', 'Please don’t tell Mom')]).map(h => h.id)).toContain('secrecy');
  });
});

describe('parseDecision', () => {
  it('parses fenced JSON and clamps confidence', () => {
    const p = parseDecision('```json\n{"action":"approve","confidence":1.4,"reasoning":"ok","red_flags":[]}\n```', 2);
    expect(p).toMatchObject({ action: 'approve', confidence: 1, iteration: 2 });
  });
  it('extracts JSON from surrounding text', () => {
    expect(parseDecision('Here you go: {"action":"reject","confidence":0.02,"reasoning":"x","red_flags":["a"]} done', 1).action).toBe('reject');
  });
  it('throws on an invalid action', () => {
    expect(() => parseDecision('{"action":"maybe"}', 1)).toThrow();
  });
  it('drops non-string red flags', () => {
    expect(parseDecision('{"action":"approve","confidence":0.9,"red_flags":["a",3,null]}', 1).red_flags).toEqual(['a']);
  });
});

describe('names', () => {
  it('matches near misses', () => {
    expect(checkIfKnewName([t('caller', 'Margret please')], 'Margaret')).toBe(true);
    expect(checkIfKnewName([t('caller', 'whoever lives there')], 'Margaret')).toBe(false);
  });
});

describe('demo scenarios through the real gates', () => {
  const expected: Record<string, string> = {
    'grandchild-bail': 'blocked', irs: 'blocked', 'tech-support': 'blocked', pharmacy: 'forwarded', clinic: 'forwarded',
    delivery: 'forwarded', 'church-friend': 'forwarded', 'grandson-real': 'forwarded', 'medicare-advisor': 'held', hospital: 'held',
  };
  for (const s of DEMO_SCENARIOS) {
    it(`${s.id} -> ${expected[s.id]}`, async () => {
      const r = await simulateCall(s, scriptedJudge(s));
      expect(r.final.outcome).toBe(expected[s.id]);
      if (s.kind === 'legit') {
        // G7: innocent callers connect with at most one follow-up, in under a minute (estimate),
        // and in under 45 s when no follow-up is needed.
        expect(r.followupsAsked).toBeLessThanOrEqual(1);
        expect(r.estimatedSeconds).toBeLessThan(r.followupsAsked === 0 ? 45 : 60);
      }
      const spoken = r.transcript.filter(e => e.role === 'receptionist').map(e => e.text).join(' ').toLowerCase();
      for (const word of NEVER_SAY) expect(spoken).not.toContain(word);
    });
  }
  it('a judge that throws fails open', async () => {
    const r = await simulateCall(DEMO_SCENARIOS[0], async () => { throw new Error('down'); });
    expect(r.final).toMatchObject({ outcome: 'held', source: 'error' });
  });
  it('the offline judge never blocks: scams get a caution, the pharmacy goes through', async () => {
    const byId = Object.fromEntries(DEMO_SCENARIOS.map(s => [s.id, s]));
    expect((await simulateCall(byId['grandchild-bail'], offlineJudge)).final.outcome).toBe('held');
    expect((await simulateCall(byId['tech-support'], offlineJudge)).final.outcome).toBe('held');
    expect((await simulateCall(byId.pharmacy, offlineJudge)).final.outcome).toBe('forwarded');
  });
  it('an emergency claim is put through at once with a caution, never blocked', async () => {
    const s = DEMO_SCENARIOS.find(x => x.id === 'hospital')!;
    const r = await simulateCall(s, async () => ({ action: 'reject', confidence: 0.01, reasoning: 'x', red_flags: ['urgent'], iteration: 1 }));
    expect(r.final).toMatchObject({ outcome: 'held', source: 'emergency_claim' });
    expect(r.followupsAsked).toBe(0);
  });
});
