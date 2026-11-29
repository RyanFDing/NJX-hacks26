import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createApp } from '../src/index.js';
import { createSimulatorRouter, simulatorSettings, SpendMeter, SIM_PERSON, SESSION_TTL_MS, type SimulatorSettings } from '../src/simulator.js';
import { LINES, WHISPER, NEVER_SAY } from '../src/core/lines.js';
import type { ScreeningDecision } from '../src/types.js';
import { makeDeps, BASE } from './helpers.js';

const on = (over: Partial<SimulatorSettings> = {}): SimulatorSettings => ({ ...simulatorSettings({ SIMULATOR_ENABLED: '1' }), ...over });
const approve: ScreeningDecision = { action: 'approve', confidence: 0.92, reasoning: 'Pharmacy calling about a ready prescription.', red_flags: [], iteration: 1 };
const reject: ScreeningDecision = { action: 'reject', confidence: 0.03, reasoning: 'Claimed to be a grandson needing bail and asked for secrecy.', red_flags: ['bail money for a relative', 'secrecy request'], iteration: 1 };

function appWith(screen: ReturnType<typeof vi.fn>, settings: SimulatorSettings = on()) {
  const deps = makeDeps();
  deps.screen.mockImplementation(screen);
  return { app: createApp({ ...deps, simulator: settings }), deps };
}

async function call(app: express.Express, lines: string[]) {
  const start = await request(app).post('/simulator/api/calls').send({});
  expect(start.status).toBe(201);
  let last: request.Response = start;
  for (const text of lines) last = await request(app).post(`/simulator/api/calls/${start.body.id}/say`).send({ text });
  return { start, last };
}

const PHARMACY = ['Margaret, please.', 'Priya from Oak Street Pharmacy.', 'Her prescription is ready to pick up.'];

describe('simulator: off by default', () => {
  it('is a 404, page and API, unless SIMULATOR_ENABLED is set', async () => {
    expect(simulatorSettings({}).enabled).toBe(false);
    const deps = makeDeps();
    const app = createApp(deps);
    expect((await request(app).get('/simulator/')).status).toBe(404);
    expect((await request(app).post('/simulator/api/calls').send({})).status).toBe(404);
    expect((await request(createApp()).get('/simulator/')).status).toBe(404);
  });

  it('serves the page when enabled', async () => {
    const { app } = appWith(vi.fn());
    const r = await request(app).get('/simulator/');
    expect(r.status).toBe(200);
    expect(r.text).toContain('Be the caller');
  });
});

describe('simulator: a call', () => {
  it('asks the three opening questions, then the real screener and gates put a real caller through', async () => {
    const screen = vi.fn(async (_input: unknown) => approve);
    const { app, deps } = appWith(screen);
    const start = await request(app).post('/simulator/api/calls').send({});
    expect(start.body.lines).toEqual([LINES.disclosure, LINES.askWho]);
    expect(start.body.judge).toBe('model');
    const id = start.body.id;
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect((await request(app).post(`/simulator/api/calls/${id}/say`).send({ text: PHARMACY[0] })).body).toEqual({ lines: [LINES.askName], done: false });
    expect((await request(app).post(`/simulator/api/calls/${id}/say`).send({ text: PHARMACY[1] })).body).toEqual({ lines: [LINES.askReason], done: false });
    const r = await request(app).post(`/simulator/api/calls/${id}/say`).send({ text: PHARMACY[2] });
    expect(r.body.done).toBe(true);
    expect(r.body.lines).toEqual([LINES.waiting, LINES.forward]);
    expect(r.body.result).toMatchObject({ action: 'forward', outcome: 'forwarded', whisper: WHISPER.forwarded, judge: 'model', questionsAsked: 3 });
    expect(screen).toHaveBeenCalledTimes(1);
    const input = screen.mock.calls[0][0] as any;
    expect(input.recipientName).toBe(SIM_PERSON.name);
    expect(input.callerNumber).toBe(SIM_PERSON.callerNumber);
    expect(input.transcript.filter((e: any) => e.role === 'caller').map((e: any) => e.text)).toEqual(PHARMACY);
    // A finished call is dropped at once.
    expect((await request(app).post(`/simulator/api/calls/${id}/say`).send({ text: 'hello?' })).status).toBe(404);
    // Nothing is written to the database.
    expect(deps.db.prepare('SELECT COUNT(*) AS n FROM calls').get()).toEqual({ n: 0 });
  });

  it('stops a clear scam: her phone does not ring and the caller is asked to leave a message', async () => {
    const { app } = appWith(vi.fn(async () => reject));
    const { last } = await call(app, ['Grandma?', "It's me, your grandson.", "I got arrested and need bail money. Please don't tell Mom."]);
    expect(last.body.lines.at(-1)).toBe(LINES.block);
    expect(last.body.result).toMatchObject({ action: 'block', outcome: 'blocked', whisper: null });
    expect(last.body.result.redFlags).toContain('secrecy request');
  });

  it('puts an emergency through at once with a caution, without asking the model', async () => {
    const screen = vi.fn(async () => reject);
    const { app } = appWith(screen);
    const { last } = await call(app, ["There's been a car accident, she's in the hospital."]);
    expect(last.body.done).toBe(true);
    expect(last.body.result).toMatchObject({ action: 'warn', source: 'emergency_claim', whisper: WHISPER.emergency(SIM_PERSON.familyName), judge: 'none', questionsAsked: 1 });
    expect(screen).not.toHaveBeenCalled();
  });

  it('fails open when the screener throws', async () => {
    const { app } = appWith(vi.fn(async () => { throw new Error('401 Incorrect API key sk-live-123'); }));
    const { last } = await call(app, PHARMACY);
    expect(last.body.lines).toEqual([LINES.waiting, LINES.unsure]);
    // No one judged it, and the provider's error text is never shown.
    expect(last.body.result).toMatchObject({ action: 'warn', outcome: 'held', source: 'error', whisper: WHISPER.held(SIM_PERSON.familyName), judge: 'none' });
    expect(JSON.stringify(last.body)).not.toContain('sk-live');
  });

  it('speaks a fixed follow-up (she has saved facts) and never the fact itself', async () => {
    const followup = (next_question: string): ScreeningDecision => ({ action: 'ask_followup', confidence: 0.5, next_question, reasoning: 'unsure', red_flags: [], iteration: 1 });
    const askedAfter = async (question: string) => {
      const screen = vi.fn().mockResolvedValueOnce(followup(question)).mockResolvedValueOnce({ ...approve, iteration: 2 });
      const { app } = appWith(screen);
      const { last, start } = await call(app, ['Margaret.', 'Sam, her grandson.', 'Just saying hi.']);
      expect(last.body.done).toBe(false);
      const r = await request(app).post(`/simulator/api/calls/${start.body.id}/say`).send({ text: 'Pepper, the beagle.' });
      expect(r.body.done).toBe(true);
      expect(screen).toHaveBeenCalledTimes(2);
      return last.body.lines.at(-1) as string;
    };
    expect(await askedAfter('What is the name of the family dog?')).toBe("One more question from the family: do you know the name of the family's dog?");
    // A question that would say the fact out loud is replaced by the neutral one.
    expect(await askedAfter('Is the dog called Pepper?')).toBe(LINES.fallbackQuestion);
  });

  it('never speaks the model reasoning or an accusing word to the caller', async () => {
    const { app } = appWith(vi.fn(async () => reject));
    const { start, last } = await call(app, ['Grandma?', "It's me.", "I need bail money, don't tell anyone."]);
    const spoken = [...start.body.lines, ...last.body.lines].join(' ').toLowerCase();
    for (const w of NEVER_SAY) expect(spoken).not.toContain(w);
    expect(spoken).not.toContain('grandson needing bail');
  });
});

describe('simulator: limits', () => {
  it('uses the offline keyword check once the daily cap is spent, and says so', async () => {
    const screen = vi.fn(async () => approve);
    const { app } = appWith(screen, on({ dailyCapUsd: 0 }));
    expect((await request(app).get('/simulator/api/status')).body.judge).toBe('offline');
    const { start, last } = await call(app, ['Margaret.', 'Kevin from tech support.', 'I need remote access to your computer.']);
    expect(start.body.judge).toBe('offline');
    expect(screen).not.toHaveBeenCalled();
    expect(last.body.result.judge).toBe('offline');
    // Keyword rules alone never stop a call.
    expect(last.body.result.action).toBe('warn');
  });

  it('spend meter: counts before sending, stops at the cap, resets each UTC day', () => {
    const m = new SpendMeter(0.001, 0.0005);
    const day1 = Date.UTC(2026, 10, 28, 23, 0);
    expect(m.tryReserve(day1)).toBe(true);
    expect(m.tryReserve(day1)).toBe(true);
    expect(m.tryReserve(day1)).toBe(false);
    expect(m.spentToday(day1)).toBeCloseTo(0.001);
    expect(m.tryReserve(day1 + 2 * 3600e3)).toBe(true);
  });

  it('limits new calls per address, with Retry-After', async () => {
    const { app } = appWith(vi.fn(), on({ perAddressCallsPerHour: 2 }));
    expect((await request(app).post('/simulator/api/calls').send({})).status).toBe(201);
    expect((await request(app).post('/simulator/api/calls').send({})).status).toBe(201);
    const r = await request(app).post('/simulator/api/calls').send({});
    expect(r.status).toBe(429);
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('limits new calls globally and the number held at once', async () => {
    const { app } = appWith(vi.fn(), on({ globalCallsPerHour: 1 }));
    expect((await request(app).post('/simulator/api/calls').send({})).status).toBe(201);
    expect((await request(app).post('/simulator/api/calls').send({})).status).toBe(429);
    const { app: app2 } = appWith(vi.fn(), on({ maxSessions: 1 }));
    expect((await request(app2).post('/simulator/api/calls').send({})).status).toBe(201);
    expect((await request(app2).post('/simulator/api/calls').send({})).status).toBe(429);
  });

  it('limits requests per address per minute', async () => {
    const { app } = appWith(vi.fn(), on({ perAddressPerMinute: 3 }));
    for (let i = 0; i < 3; i++) expect((await request(app).get('/simulator/api/status')).status).toBe(200);
    expect((await request(app).get('/simulator/api/status')).status).toBe(429);
  });

  it('refuses empty, overlong, cross-site and unknown-call requests', async () => {
    const { app } = appWith(vi.fn(async () => approve));
    const { body } = await request(app).post('/simulator/api/calls').send({});
    const say = (text: unknown) => request(app).post(`/simulator/api/calls/${body.id}/say`).send({ text });
    expect((await say('   ')).status).toBe(400);
    expect((await say(42)).status).toBe(400);
    expect((await say('x'.repeat(301))).status).toBe(400);
    expect((await request(app).post('/simulator/api/calls/deadbeef/say').send({ text: 'hi' })).status).toBe(404);
    expect((await request(app).post('/simulator/api/calls').set('Origin', 'https://evil.example').send({})).status).toBe(403);
    expect((await request(app).post('/simulator/api/calls').set('Origin', BASE).send({})).status).toBe(201);
    expect((await request(app).post('/simulator/api/calls').set('Content-Type', 'application/json').send('{bad')).status).toBe(400);
  });

  it('ends a call after the time limit', async () => {
    let t = Date.UTC(2026, 10, 28, 12);
    const app = express();
    app.use(createSimulatorRouter({ settings: on(), screen: vi.fn(async () => approve), now: () => t }));
    const { body } = await request(app).post('/simulator/api/calls').send({});
    t += SESSION_TTL_MS + 1;
    expect((await request(app).post(`/simulator/api/calls/${body.id}/say`).send({ text: 'hello' })).status).toBe(404);
  });
});

describe('simulator: review fixes (docs/reviews/SIMULATOR-REVIEW.md)', () => {
  it('M1: while off, the page is a 404 at encoded and dot-segment paths too', async () => {
    const app = createApp(makeDeps());
    for (const p of ['/%73imulator/', '/%73imulator/index.html', '/%73imulator/sim.js', '/simulator%2Fsim.js', '/SIMULATOR/sim.js', '/x/../simulator/sim.js', '/public/../simulator/index.html']) {
      expect((await request(app).get(p)).status, p).toBe(404);
    }
    expect((await request(app).get('/')).status).toBe(200);
    expect((await request(app).get('/app.js')).status).toBe(200);
  });

  it('M2: stays off with another screener model unless its cost is given', () => {
    expect(simulatorSettings({ SIMULATOR_ENABLED: '1', SCREENER_MODEL: 'gpt-4o' }).enabled).toBe(false);
    expect(simulatorSettings({ SIMULATOR_ENABLED: '1', SCREENER_MODEL: 'gpt-4o', SIMULATOR_COST_PER_SCREEN_USD: '0.02' })).toMatchObject({ enabled: true, costPerScreenUsd: 0.02 });
    expect(simulatorSettings({ SIMULATOR_ENABLED: '1', SCREENER_MODEL: 'gpt-4o-mini' }).enabled).toBe(true);
  });

  it('M2: the cap is shared by every call and can run out in the middle of one', async () => {
    const screen = vi.fn(async () => ({ action: 'ask_followup', confidence: 0.5, next_question: 'Which company?', reasoning: 'unsure', red_flags: [], iteration: 1 }) as ScreeningDecision);
    const { app } = appWith(screen, on({ dailyCapUsd: 0.003, costPerScreenUsd: 0.001 }));
    const a = await call(app, ['Margaret.', 'Lee.', 'A parcel for her.', 'Parcel Co.']);
    expect(screen).toHaveBeenCalledTimes(2);
    const b = await call(app, ['Margaret.', 'Lee.', 'A parcel for her.', 'Parcel Co.']);
    expect(screen).toHaveBeenCalledTimes(3);
    expect(a.last.body.done).toBe(false);
    expect(b.last.body.done).toBe(true);
    expect(b.last.body.result.judge).toBe('offline');
  });

  it('M3: past the cap, a call is never put straight through', async () => {
    const { app } = appWith(vi.fn(), on({ dailyCapUsd: 0 }));
    const { last } = await call(app, PHARMACY);
    expect(last.body.result).toMatchObject({ action: 'warn', judge: 'offline' });
    expect(last.body.lines.at(-1)).toBe(LINES.unsure);
  });

  it('m1: a screener that hangs is cut off and the call goes through with a caution', async () => {
    const app = express();
    app.use(createSimulatorRouter({ settings: on(), screen: () => new Promise<ScreeningDecision>(() => {}), screenTimeoutMs: 30 }));
    const { last } = await call(app, PHARMACY);
    expect(last.body.result).toMatchObject({ action: 'warn', source: 'timeout', judge: 'none' });
  });

  it('m2: a call refused by one limit uses up no other allowance', async () => {
    const { app } = appWith(vi.fn(), on({ maxSessions: 1, perAddressCallsPerHour: 2 }));
    expect((await request(app).post('/simulator/api/calls').send({})).status).toBe(201);
    for (let i = 0; i < 3; i++) expect((await request(app).post('/simulator/api/calls').send({})).status).toBe(429);
    // Still only one of this address's two calls used: finish the first call, then start one more.
    const { app: app2 } = appWith(vi.fn(async () => approve), on({ maxSessions: 1, perAddressCallsPerHour: 2 }));
    const first = await call(app2, []);
    expect((await request(app2).post('/simulator/api/calls').send({})).status).toBe(429);
    for (const text of PHARMACY) await request(app2).post(`/simulator/api/calls/${first.start.body.id}/say`).send({ text });
    expect((await request(app2).post('/simulator/api/calls').send({})).status).toBe(201);
  });

  it('m4: at most 4 model requests in one call (3 follow-ups, then a caution)', async () => {
    const screen = vi.fn(async () => ({ action: 'ask_followup', confidence: 0.5, next_question: 'Which company?', reasoning: 'unsure', red_flags: [], iteration: 1 }) as ScreeningDecision);
    const { app } = appWith(screen);
    const { last } = await call(app, ['Margaret.', 'Lee.', 'A parcel.', 'Parcel Co.', 'Parcel Co, really.', 'Still Parcel Co.']);
    expect(screen).toHaveBeenCalledTimes(4);
    expect(last.body.result).toMatchObject({ action: 'warn', source: 'max_rounds', questionsAsked: 6 });
  });

  it('two lines sent at once on one call: the second waits its turn (409)', async () => {
    let release!: () => void;
    const screen = vi.fn(() => new Promise<ScreeningDecision>(r => { release = () => r(approve); }));
    const { app } = appWith(screen);
    const { start } = await call(app, PHARMACY.slice(0, 2));
    const path = `/simulator/api/calls/${start.body.id}/say`;
    const first = request(app).post(path).send({ text: PHARMACY[2] }).then(r => r);
    await vi.waitFor(() => expect(screen).toHaveBeenCalled());
    expect((await request(app).post(path).send({ text: 'again' })).status).toBe(409);
    release();
    expect((await first).body.done).toBe(true);
  });

  it('never writes what the caller typed to the console', async () => {
    const spies = (['log', 'error', 'warn', 'info'] as const).map(k => vi.spyOn(console, k).mockImplementation(() => {}));
    try {
      const { app } = appWith(vi.fn(async () => { throw new Error('boom'); }));
      await call(app, ['Margaret.', 'Zebediah Quill.', 'Secretword123 about the parcel.']);
      for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toMatch(/Zebediah|Secretword123/);
    } finally {
      spies.forEach(s => s.mockRestore());
    }
  });
});

// The practice line must decide exactly as a live call does on the same words and the same model
// answers: run each script through CallFlow (the live path) and through SimSession, and compare.
import { CallFlow } from '../src/call-flow.js';
import { addSecurityFact, getRecipient } from '../src/db.js';
import { SimSession } from '../src/simulator.js';
import { addMargaret } from './helpers.js';
import { resetServiceHealth } from '../src/service-health.js';

type Step = ScreeningDecision | Error;
const ask = (q: string): ScreeningDecision => ({ action: 'ask_followup', confidence: 0.5, next_question: q, reasoning: 'unsure', red_flags: [], iteration: 1 });
const sequence = (steps: Step[]) => {
  let i = 0;
  return vi.fn(async () => {
    const s = steps[Math.min(i++, steps.length - 1)];
    if (s instanceof Error) throw s;
    return s;
  });
};

async function viaCallFlow(lines: string[], steps: Step[]) {
  resetServiceHealth();
  const deps = makeDeps();
  const r = addMargaret(deps.db, { name: SIM_PERSON.name });
  for (const fact of SIM_PERSON.facts) addSecurityFact(deps.db, r.id, { id: `f-${fact.length}`, fact, created_at: new Date().toISOString() });
  deps.screen.mockImplementation(sequence(steps));
  const spoken: string[] = [];
  const flow = new CallFlow({ db: deps.db, config: deps.config, recipient: getRecipient(deps.db, r.id)!, control: deps.control, screen: deps.screen, alert: deps.alert, say: t => spoken.push(t), dropStream: vi.fn() }, 'CA-parity', SIM_PERSON.callerNumber);
  flow.start();
  const queue = [...lines];
  const opening = [LINES.askWho, LINES.askName, LINES.askReason];
  for (let i = 0; i < 3 && queue.length && !flow.final; i++) {
    flow.onReceptionistTurn(opening[i]);
    flow.onCallerTurn(queue.shift()!);
  }
  if (!flow.final) flow.onReceptionistTurn(LINES.waiting);
  const questions: string[] = [];
  while (true) {
    await vi.waitFor(() => expect(flow.state === 'done' || flow.state === 'finishing' || spoken.length > questions.length).toBe(true));
    if (flow.final) break;
    const q = spoken[questions.length];
    questions.push(q);
    flow.onReceptionistTurn(q);
    flow.onCallerTurn(queue.shift() ?? '');
    if (!queue.length && flow.state === 'collecting') break;
  }
  await vi.waitFor(() => expect(flow.final).not.toBeNull());
  return { action: flow.final!.action, outcome: flow.final!.outcome, source: flow.final!.source, questions };
}

async function viaSimulator(lines: string[], steps: Step[]) {
  const s = new SimSession({ screen: sequence(steps), meter: new SpendMeter(100, 0.001), now: Date.now });
  s.start();
  const questions: string[] = [];
  let r;
  for (const line of lines) {
    r = await s.callerSays(line);
    if (!r.done && s.phase === 'waiting_answer') questions.push(r.lines.at(-1)!);
    if (r.done) break;
  }
  return { action: r!.result!.action, outcome: r!.result!.outcome, source: r!.result!.source, questions };
}

describe('simulator: same decisions as a live call (CallFlow)', () => {
  const cases: [string, string[], Step[]][] = [
    ['a clean approval', PHARMACY, [approve]],
    ['a clear scam', ['Grandma?', "It's me, your grandson.", "I need bail money, don't tell Mom."], [reject]],
    ['a low-confidence reject becomes a caution', PHARMACY, [{ ...reject, confidence: 0.4 }]],
    ['an approval with a gift-card mention gets a caution', ['Margaret.', 'Jo from the store.', 'Your gift card order is ready.'], [approve]],
    ['"it\'s personal" is not enough to ring cleanly', ['Margaret.', 'Chris.', "It's personal."], [approve]],
    ['an emergency on the first answer', ["There's been an accident, she's in the hospital."], [reject]],
    ['a screener error fails open', PHARMACY, [new Error('boom')]],
    ['a fact question, answered', ['Margaret.', 'Sam.', 'Just saying hi.', 'Pepper.'], [ask('What is the name of the family dog?'), { ...approve, verified_fact_matched: true }]],
    ['a question that would leak the fact is replaced', ['Margaret.', 'Sam.', 'Just saying hi.', 'No idea.'], [ask('Is the dog called Pepper?'), { ...reject, confidence: 0.1 }]],
    ['the follow-up cap', ['Margaret.', 'Lee.', 'A parcel.', 'Parcel Co.', 'Really.', 'Truly.'], [ask('Which company?')]],
  ];
  for (const [name, lines, steps] of cases) {
    it(name, async () => {
      const live = await viaCallFlow(lines, steps);
      const sim = await viaSimulator(lines, steps);
      expect(sim).toEqual(live);
    });
  }
});

describe('simulator: second review fixes (docs/reviews/SIMULATOR-REVIEW-2.md)', () => {
  it('N2: another model with a cost that is not a positive number stays off', () => {
    for (const v of ['0', 'abc', '$0.01', ' ', '-1']) {
      expect(simulatorSettings({ SIMULATOR_ENABLED: '1', SCREENER_MODEL: 'gpt-4o', SIMULATOR_COST_PER_SCREEN_USD: v }).enabled, v).toBe(false);
    }
  });

  it('N5: the label agrees with the meter at the last request of the day', () => {
    for (const [cap, cost] of [[1, 0.001], [0.3, 0.001], [0.7, 0.001], [0.03, 0.001]] as const) {
      const m = new SpendMeter(cap, cost);
      const t = Date.UTC(2026, 10, 28);
      let n = 0;
      while (m.canReserve(t)) {
        expect(m.tryReserve(t)).toBe(true);
        n++;
      }
      expect(m.tryReserve(t)).toBe(false);
      expect(n).toBe(Math.round(cap / cost));
    }
  });
});
