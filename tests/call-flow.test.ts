import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CallFlow } from '../src/call-flow.js';
import { getCallById, addSecurityFact, updateRecipient, getRecipient } from '../src/db.js';
import { CALL_DEADLINE_MS, SCREENER_TIMEOUT_MS } from '../src/core/decision.js';
import { LINES, NEVER_SAY } from '../src/core/lines.js';
import { makeDeps, addMargaret } from './helpers.js';
import { resetServiceHealth, serviceStatus } from '../src/service-health.js';

beforeEach(() => resetServiceHealth());
import type { ScreeningDecision } from '../src/types.js';

const approve: ScreeningDecision = { action: 'approve', confidence: 0.93, reasoning: 'Pharmacy about a prescription.', red_flags: [], iteration: 1 };
const reject: ScreeningDecision = { action: 'reject', confidence: 0.02, reasoning: 'Asked for gift cards.', red_flags: ['gift cards'], iteration: 1 };

function setup(screen?: (i: any) => Promise<ScreeningDecision>) {
  const deps = makeDeps();
  const r = addMargaret(deps.db);
  const say = vi.fn();
  const dropStream = vi.fn();
  if (screen) deps.screen.mockImplementation(screen);
  const flow = new CallFlow({ db: deps.db, config: deps.config, recipient: getRecipient(deps.db, r.id)!, control: deps.control, screen: deps.screen, alert: deps.alert, say, dropStream }, 'CA1', '+15559990000');
  flow.start();
  return { deps, r, flow, say, dropStream };
}

/** The three opening answers, ending with the assistant's "One moment" line that starts screening. */
function opening(flow: CallFlow, reason = 'Her prescription refill is ready to pick up.') {
  flow.onReceptionistTurn(LINES.askWho);
  flow.onCallerTurn('Margaret, please.');
  flow.onReceptionistTurn(LINES.askName);
  flow.onCallerTurn('Priya at Oak Street Pharmacy.');
  flow.onReceptionistTurn(LINES.askReason);
  flow.onCallerTurn(reason);
  flow.onReceptionistTurn(LINES.waiting);
}

const lastTwiml = (deps: ReturnType<typeof makeDeps>) => deps.control.updateCall.mock.calls.at(-1)?.[1] as string;

describe('CallFlow decisions', () => {
  afterEach(() => vi.useRealTimers());

  it('approve: puts the call through from her GuardLine number with the "checked" whisper', async () => {
    const { deps, r, flow } = setup(async () => approve);
    opening(flow);
    await vi.waitFor(() => expect(deps.control.updateCall).toHaveBeenCalled());
    const twiml = lastTwiml(deps);
    expect(twiml).toContain(LINES.forward);
    expect(twiml).toContain('callerId="+15550002222"');
    expect(twiml).toContain('kind=forwarded');
    expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ outcome: 'forwarded', decision_source: 'screener' });
    expect(flow.state).toBe('done');
  });

  it('with "concerns only" visibility, a clean call keeps no transcript', async () => {
    const { deps, r, flow } = setup(async () => approve);
    opening(flow);
    await vi.waitFor(() => expect(deps.control.updateCall).toHaveBeenCalled());
    expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ transcript: null, caller_name: null, caller_number: '', risk_reasoning: null, confidence_score: null, red_flags: [] });
  });

  it('with "everything" visibility, the transcript and caller name are kept', async () => {
    const { deps, r, flow } = setup(async () => approve);
    updateRecipient(deps.db, r.id, { visibility: 'all' });
    (flow as any).deps.recipient = getRecipient(deps.db, r.id);
    opening(flow);
    await vi.waitFor(() => expect(deps.control.updateCall).toHaveBeenCalled());
    const c = getCallById(deps.db, r.id, 'CA1')!;
    expect(JSON.parse(c.transcript!)).toHaveLength(7);
    expect(c.caller_name).toBe('Priya at Oak Street Pharmacy.');
  });

  it('reject: stops the call with the voice-message line, never an accusation', async () => {
    const { deps, r, flow } = setup(async () => reject);
    opening(flow, 'You need to buy gift cards to pay a fee.');
    await vi.waitFor(() => expect(deps.control.updateCall).toHaveBeenCalled());
    const twiml = lastTwiml(deps);
    expect(twiml).toContain('<Record');
    expect(twiml).not.toContain('<Dial');
    for (const w of NEVER_SAY) expect(twiml.toLowerCase()).not.toContain(w);
    expect(twiml).not.toContain('Asked for gift cards');
    expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ outcome: 'blocked', red_flags: expect.arrayContaining(['gift cards']) });
    expect(deps.alert).toHaveBeenCalledWith('blocked', expect.anything());
  });

  it('a second stopped call from the same number the same day does not push again', async () => {
    const a = setup(async () => reject);
    opening(a.flow, 'Buy gift cards.');
    await vi.waitFor(() => expect(a.deps.control.updateCall).toHaveBeenCalled());
    const flow2 = new CallFlow({ db: a.deps.db, config: a.deps.config, recipient: getRecipient(a.deps.db, a.r.id)!, control: a.deps.control, screen: a.deps.screen, alert: a.deps.alert, say: vi.fn(), dropStream: vi.fn() }, 'CA2', '+15559990000');
    flow2.start();
    opening(flow2, 'Buy gift cards.');
    await vi.waitFor(() => expect(a.deps.control.updateCall).toHaveBeenCalledTimes(2));
    expect(a.deps.alert.mock.calls.filter(c => c[0] === 'blocked')).toHaveLength(1);
  });

  it('ask: speaks the follow-up, then screens the answer', async () => {
    const answers: ScreeningDecision[] = [{ ...approve, action: 'ask_followup', confidence: 0.5, next_question: 'Which company is the delivery with?' }, approve];
    const { deps, flow, say } = setup(async () => answers.shift()!);
    opening(flow);
    await vi.waitFor(() => expect(say).toHaveBeenCalledWith('Which company is the delivery with?'));
    expect(flow.state).toBe('waiting_answer');
    flow.onCallerTurn('FedEx.');
    await vi.waitFor(() => expect(deps.control.updateCall).toHaveBeenCalled());
    expect(flow.followups).toBe(1);
    expect(flow.final!.outcome).toBe('forwarded');
  });

  it('an emergency claim is put through at once with a caution, without asking the model', async () => {
    const { deps, r, flow } = setup(async () => reject);
    flow.onReceptionistTurn(LINES.askWho);
    flow.onCallerTurn("I'm a nurse at County General, her son was in a car accident.");
    await vi.waitFor(() => expect(deps.control.updateCall).toHaveBeenCalled());
    expect(deps.screen).not.toHaveBeenCalled();
    expect(lastTwiml(deps)).toContain('kind=emergency');
    expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ outcome: 'held', decision_source: 'emergency_claim' });
    expect(deps.alert).toHaveBeenCalledWith('held', expect.anything());
  });

  it('a verified fact does not let a money request through (M1)', async () => {
    const { deps, r, flow } = setup(async () => ({ ...approve, verified_fact_matched: true, red_flags: ['bail money'] }));
    addSecurityFact(deps.db, r.id, { id: 'f', fact: 'First dog: Biscuit', created_at: new Date().toISOString() });
    opening(flow, 'Grandma, it is me, I need bail money. The dog was Biscuit.');
    await vi.waitFor(() => expect(deps.control.updateCall).toHaveBeenCalled());
    expect(flow.final!.outcome).not.toBe('forwarded');
  });

  it('the caller hanging up before a decision is logged as hung_up with whether they spoke', () => {
    const { deps, r, flow } = setup(async () => approve);
    flow.onReceptionistTurn(LINES.askWho);
    flow.onCallerTurn('Margaret.');
    flow.onCallerHangup();
    expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ outcome: 'hung_up', caller_spoke: true, decision_source: 'caller' });
    expect(deps.control.updateCall).not.toHaveBeenCalled();
    expect(deps.alert).toHaveBeenCalledWith('hung_up', expect.anything());
  });
});

describe('CallFlow fails open (slice 4)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('forwards the call with a caution when the screener throws', async () => {
    const { deps, r, flow } = setup(async () => { throw new Error('500 from model'); });
    opening(flow);
    await vi.runAllTimersAsync();
    expect(lastTwiml(deps)).toContain('<Dial');
    expect(lastTwiml(deps)).toContain('kind=held');
    expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ outcome: 'held', decision_source: 'error' });
  });

  it('forwards the call with a caution when the screener times out', async () => {
    const { deps, r, flow, say } = setup(() => new Promise(() => {}));
    opening(flow);
    await vi.advanceTimersByTimeAsync(4100);
    expect(say).toHaveBeenCalledWith(LINES.stillChecking);
    await vi.advanceTimersByTimeAsync(SCREENER_TIMEOUT_MS + 1000);
    expect(lastTwiml(deps)).toContain('<Dial');
    expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ outcome: 'held', decision_source: 'timeout' });
  });

  it('forwards the call when nothing is decided before the deadline', async () => {
    const { deps, r, flow } = setup(async () => approve);
    flow.onReceptionistTurn(LINES.askWho);
    await vi.advanceTimersByTimeAsync(CALL_DEADLINE_MS + 10);
    expect(lastTwiml(deps)).toContain('<Dial');
    expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ outcome: 'held', decision_source: 'timeout' });
  });

  it('forwards the call when the voice assistant fails', async () => {
    const { deps, flow } = setup(async () => approve);
    flow.onVoiceFailure('socket closed');
    await vi.runAllTimersAsync();
    expect(lastTwiml(deps)).toContain('<Dial');
  });

  it('drops the stream (so Twilio runs the <Dial> after <Connect>) when Twilio cannot be told', async () => {
    const { deps, flow, dropStream } = setup(async () => approve);
    deps.control.updateCall.mockRejectedValue(new Error('Twilio 503'));
    opening(flow);
    await vi.runAllTimersAsync();
    expect(dropStream).toHaveBeenCalled();
  });

  it('even a stopped call rings through if Twilio cannot be told to stop it, and the record says so', async () => {
    const { deps, r, flow, dropStream } = setup(async () => reject);
    deps.control.updateCall.mockRejectedValue(new Error('Twilio 503'));
    opening(flow, 'Buy gift cards now.');
    await vi.runAllTimersAsync();
    expect(dropStream).toHaveBeenCalled();
    const c = getCallById(deps.db, r.id, 'CA1')!;
    expect(c).toMatchObject({ outcome: 'held', decision_source: 'direct' });
    expect(c.risk_reasoning).toMatch(/could not reach Twilio/);
    expect(deps.alert).toHaveBeenCalledWith('direct', expect.anything());
    expect(deps.alert).not.toHaveBeenCalledWith('blocked', expect.anything());
  });

  it('an unchecked call GuardLine had judged clean keeps no details under her default; a stopped one keeps them (CODE-REVIEW-4 m1)', async () => {
    const clean = setup(async () => approve);
    clean.deps.control.updateCall.mockRejectedValue(new Error('Twilio 503'));
    opening(clean.flow);
    await vi.runAllTimersAsync();
    const c = getCallById(clean.deps.db, clean.r.id, 'CA1')!;
    expect(c).toMatchObject({ outcome: 'held', decision_source: 'direct', caller_number: '', transcript: null });
    const stopped = setup(async () => reject);
    stopped.deps.control.updateCall.mockRejectedValue(new Error('Twilio 503'));
    opening(stopped.flow, 'Buy gift cards now.');
    await vi.runAllTimersAsync();
    const s2 = getCallById(stopped.deps.db, stopped.r.id, 'CA1')!;
    expect(s2.caller_number).not.toBe('');
    expect(s2.risk_reasoning).toMatch(/with no caution/);
  });

  it('after 3 screening failures in a row the family gets one "screening is not working" push', async () => {
    const runs = [];
    for (let i = 0; i < 4; i++) {
      const s = setup(async () => { throw new Error('insufficient_quota'); });
      opening(s.flow);
      await vi.runAllTimersAsync();
      runs.push(s.deps.alert.mock.calls.filter(c => c[0] === 'service_down').length);
    }
    expect(runs).toEqual([0, 0, 1, 1]);
    expect(serviceStatus().ok).toBe(false);
  });

  it('a caller who hangs up while GuardLine is putting the call through is recorded as hung up (fail-open review M1)', async () => {
    const { deps, r, flow } = setup(async () => approve);
    deps.control.updateCall.mockImplementationOnce(async () => { flow.onCallerHangup(); throw Object.assign(new Error('Call is not in-progress'), { code: 21220 }); });
    opening(flow);
    await vi.waitFor(() => expect(getCallById(deps.db, r.id, 'CA1')).toBeTruthy());
    expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ outcome: 'hung_up' });
    expect(deps.alert).not.toHaveBeenCalledWith('held', expect.anything());
  });

  it('never judges a call it could not hear: no caller words means put through with a caution (M6)', async () => {
    const { deps, r, flow } = setup(async () => reject);
    flow.onReceptionistTurn(LINES.askWho);
    flow.onReceptionistTurn(LINES.waiting);
    await vi.waitFor(() => expect(deps.control.updateCall).toHaveBeenCalled());
    expect(lastTwiml(deps)).toContain('<Dial');
    expect(deps.screen).not.toHaveBeenCalled();
    expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ outcome: 'held', decision_source: 'error' });
  });

  it('a deploy or restart puts a call being screened straight through, with no link back to this server (M4)', async () => {
    const { deps, r, flow } = setup(async () => new Promise(() => {}));
    flow.onReceptionistTurn(LINES.askWho);
    flow.onCallerTurn('Margaret, please.');
    await flow.failOpenForShutdown();
    const twiml = lastTwiml(deps);
    expect(twiml).toContain('callerId="+15550002222"');
    expect(twiml).not.toContain('/voice/');
    expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ outcome: 'held', decision_source: 'direct' });
    // Not judged yet: under her default nothing about the caller is kept (CODE-REVIEW-4 m1).
    expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ caller_number: '', transcript: null });
  });

  it('once shutdown starts, a call that finishes rings her plainly with no links back to this server (fail-open review 2 M2)', async () => {
    const { markShuttingDown } = await import('../src/call-flow.js');
    const { deps, r, flow } = setup(async () => approve);
    markShuttingDown();
    try {
      opening(flow);
      await vi.waitFor(() => expect(deps.control.updateCall).toHaveBeenCalled());
      const twiml = lastTwiml(deps);
      expect(twiml).toContain('<Dial');
      expect(twiml).not.toContain('/voice/');
      expect(getCallById(deps.db, r.id, 'CA1')).toMatchObject({ outcome: 'held', decision_source: 'direct' });
    } finally { markShuttingDown(false); }
  });

  it('a call judged a stop that finishes during shutdown rings her and keeps its reasons (fail-open review 2 follow-up)', async () => {
    const { markShuttingDown } = await import('../src/call-flow.js');
    const { deps, r, flow } = setup(async () => reject);
    markShuttingDown();
    try {
      opening(flow, 'Buy gift cards now.');
      await vi.waitFor(() => expect(deps.control.updateCall).toHaveBeenCalled());
      expect(lastTwiml(deps)).toContain('<Dial');
      const c = getCallById(deps.db, r.id, 'CA1')!;
      expect(c).toMatchObject({ outcome: 'held', decision_source: 'direct' });
      expect(c.caller_number).not.toBe('');
      expect(c.risk_reasoning).toMatch(/meant to stop this call/);
    } finally { markShuttingDown(false); }
  });

  it('a paraphrased "one moment" still starts the check (fail-open review 2 m5)', async () => {
    for (const line of ['Just a moment, please.', 'Thanks, hold on.', 'One second.']) {
      const { deps, flow } = setup(async () => approve);
      flow.onReceptionistTurn(LINES.askWho); flow.onCallerTurn('Margaret, please.');
      flow.onReceptionistTurn(LINES.askName); flow.onCallerTurn('Pat, from the clinic.');
      flow.onReceptionistTurn(LINES.askReason); flow.onCallerTurn('Her appointment on Tuesday.');
      flow.onReceptionistTurn(line);
      await vi.waitFor(() => expect(deps.screen).toHaveBeenCalled());
    }
  });

  it('decides only once', async () => {
    const { deps, flow } = setup(async () => approve);
    opening(flow);
    flow.onVoiceFailure('late');
    await vi.runAllTimersAsync();
    flow.onCallerHangup();
    expect(deps.control.updateCall).toHaveBeenCalledTimes(1);
  });
});
