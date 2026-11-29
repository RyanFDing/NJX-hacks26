// "Be the caller" text simulator (lane G3). A visitor types what a caller would say; the server
// answers with the receptionist's fixed lines and runs the real screening: the keyword rules, the
// emergency check, the real screener model (deps.screen) and the real decision gates.
//
// Off unless SIMULATOR_ENABLED=1. No telephony, no database: the person being protected is the
// fictional "Margaret" below, nothing is logged or stored, and a call lives in memory until it ends,
// at most SESSION_TTL_MS. Strict per-address and global limits, and a daily spend cap on model requests;
// past the cap, rounds are judged by the offline keyword check and labelled as such.

import express, { type Request, type Response, type NextFunction, type Router } from 'express';
import { randomBytes } from 'crypto';
import { posix } from 'path';
import type { ScreeningDecision, TranscriptEntry } from './types.js';
import type { ScreenInput } from './screener.js';
import { addressKey } from './auth.js';
import { applyGates, failOpen, spokenLineFor, SCREENER_TIMEOUT_MS, type GatedDecision } from './core/decision.js';
import { scanRedFlags, detectEmergencyClaim, isVaguePurpose, type RuleHit } from './core/rules.js';
import { offlineJudge } from './core/simulate.js';
import { LINES, WHISPER } from './core/lines.js';

// ── Settings ─────────────────────────────────────────────────────────────────

export interface SimulatorSettings {
  enabled: boolean;
  /** Requests a minute from one address (all simulator API routes). */
  perAddressPerMinute: number;
  /** New calls an hour from one address. */
  perAddressCallsPerHour: number;
  /** New calls an hour from everyone together. */
  globalCallsPerHour: number;
  /** Most simulated calls held in memory at once. */
  maxSessions: number;
  /** Daily cap on estimated screener spend, in US dollars (UTC day). */
  dailyCapUsd: number;
  /** Estimated cost of one screener request; see docs/COSTS.md "One screened call". */
  costPerScreenUsd: number;
}

export function simulatorSettings(env: NodeJS.ProcessEnv = process.env): SimulatorSettings {
  const out: SimulatorSettings = {
    enabled: env.SIMULATOR_ENABLED === '1' || env.SIMULATOR_ENABLED === 'true',
    perAddressPerMinute: positive(env.SIMULATOR_PER_ADDRESS_PER_MINUTE, 20),
    perAddressCallsPerHour: positive(env.SIMULATOR_CALLS_PER_ADDRESS_PER_HOUR, 10),
    globalCallsPerHour: positive(env.SIMULATOR_CALLS_PER_HOUR, 200),
    maxSessions: positive(env.SIMULATOR_MAX_SESSIONS, 300),
    dailyCapUsd: nonNegative(env.SIMULATOR_DAILY_CAP_USD, 1),
    costPerScreenUsd: positive(env.SIMULATOR_COST_PER_SCREEN_USD, DEFAULT_COST_PER_SCREEN_USD),
  };
  // The default estimate is only for the default model: with another SCREENER_MODEL the cap would be
  // wrong by up to 20x, so the simulator stays off until a cost is given (SIMULATOR-REVIEW M2).
  if (out.enabled && (env.SCREENER_MODEL || DEFAULT_MODEL) !== DEFAULT_MODEL && !(Number(env.SIMULATOR_COST_PER_SCREEN_USD) > 0)) {
    console.warn(`Simulator left off: SCREENER_MODEL is ${env.SCREENER_MODEL}, so set SIMULATOR_COST_PER_SCREEN_USD to its worst-case cost per request.`);
    out.enabled = false;
  }
  return out;
}

const DEFAULT_MODEL = 'gpt-4o-mini';
/**
 * Worst case for one screener request on gpt-4o-mini at the prices in docs/COSTS.md ($0.15 / $0.60
 * per 1M tokens): about 2,500 input tokens (prompt plus 8 caller lines of 300 characters) and the
 * full 600 completion tokens (src/screener.ts) = $0.00074. Rounded up so the cap errs on spending less.
 */
export const DEFAULT_COST_PER_SCREEN_USD = 0.001;

function positive(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return v && Number.isFinite(n) && n > 0 ? n : fallback;
}
function nonNegative(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return v !== undefined && v.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : fallback;
}

// ── The fictional person ─────────────────────────────────────────────────────

/** Fictional, as in src/core/scenarios.ts. 555 numbers are reserved for fiction. */
export const SIM_PERSON = {
  name: 'Margaret',
  familyName: 'Dana',
  facts: ['Her grandson Sam has a dog called Pepper.'],
  callerNumber: '+15550100199',
} as const;

export const MAX_CALLER_CHARS = 300;
export const SESSION_TTL_MS = 15 * 60_000;
/** Caller turns allowed in one call: 3 opening answers, 3 follow-ups, and slack for a 4th opening turn. */
// Safety net only: the follow-up cap in applyGates ends a call by the 6th caller turn.
const MAX_CALLER_TURNS = 8;

// ── Limits ───────────────────────────────────────────────────────────────────
// shortcut: in memory, per process, like auth.rateLimit; a restart resets the counters and the day's
// spend. Fine on the single machine GuardLine runs on; persist the spend if it ever restarts often.

class Window {
  private hits = new Map<string, { count: number; reset: number }>();
  constructor(private readonly windowMs: number, private readonly max: number) {}
  /** Seconds to wait if one more hit would be over the limit, else 0. Counts nothing. */
  check(key: string, now: number): number {
    const c = this.hits.get(key);
    if (!c || c.reset <= now || c.count < this.max) return 0;
    return Math.max(1, Math.ceil((c.reset - now) / 1000));
  }
  /** Counts one hit; returns seconds to wait if over the limit, else 0. */
  hit(key: string, now: number): number {
    let c = this.hits.get(key);
    if (!c || c.reset <= now) {
      if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (v.reset <= now) this.hits.delete(k);
      if (this.hits.size > 10_000) this.hits.delete(this.hits.keys().next().value!);
      c = { count: 0, reset: now + this.windowMs };
      this.hits.set(key, c);
    }
    c.count++;
    return c.count > this.max ? Math.max(1, Math.ceil((c.reset - now) / 1000)) : 0;
  }
}

/** Estimated screener spend for the current UTC day. A request is counted before it is sent. */
export class SpendMeter {
  private day = '';
  private spent = 0;
  constructor(private readonly capUsd: number, private readonly costPerScreenUsd: number) {}
  private roll(now: number) {
    const d = new Date(now).toISOString().slice(0, 10);
    if (d !== this.day) {
      this.day = d;
      this.spent = 0;
    }
  }
  /** Whether one more request fits under the cap (the same test tryReserve uses; review 2 N5). */
  canReserve(now: number): boolean {
    this.roll(now);
    return this.spent + this.costPerScreenUsd <= this.capUsd + 1e-12;
  }
  tryReserve(now: number): boolean {
    if (!this.canReserve(now)) return false;
    this.spent += this.costPerScreenUsd;
    return true;
  }
  remaining(now: number): number {
    this.roll(now);
    return Math.max(0, this.capUsd - this.spent);
  }
  spentToday(now: number): number {
    this.roll(now);
    return this.spent;
  }
}

// ── One simulated call ───────────────────────────────────────────────────────

export type JudgeUsed = 'model' | 'offline' | 'none';

export interface SimOutcome {
  /** forward: her phone rings. warn: it rings with a caution. block: it does not ring; the caller may leave a message. */
  action: 'forward' | 'warn' | 'block';
  outcome: string;
  source: string;
  /** What she hears when she picks up (none when her phone does not ring). */
  whisper: string | null;
  /** What the family would see on the dashboard. */
  reasoning: string;
  redFlags: string[];
  gate: string | null;
  /** Who judged the last round: the real screener model, the offline keyword check, or no one (emergency, no words). */
  judge: JudgeUsed;
  questionsAsked: number;
}

export interface TurnResult {
  /** Receptionist lines to show, in order. */
  lines: string[];
  done: boolean;
  result?: SimOutcome;
}

type Phase = 'opening' | 'waiting_answer' | 'done';
const OPENING = [LINES.askWho, LINES.askName, LINES.askReason];

export interface SessionDeps {
  screen: (input: ScreenInput) => Promise<ScreeningDecision>;
  meter: SpendMeter;
  now: () => number;
  /** Hard limit on one screener request, as CallFlow (SCREENER_TIMEOUT_MS + 500). */
  screenTimeoutMs?: number;
}

class SimTimeout extends Error {}
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new SimTimeout(`timed out after ${ms} ms`)), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

/**
 * Mirrors CallFlow (src/call-flow.ts) for text: the same opening questions, emergency check on
 * every caller turn, the same gate context as the live call, and fail open on any screener error.
 * Not mirrored: the 75 s call deadline and the "still checking" line, which only make sense on a phone.
 */
export class SimSession {
  readonly transcript: TranscriptEntry[] = [];
  phase: Phase = 'opening';
  busy = false;
  callerTurns = 0;
  followups = 0;
  round = 0;
  lastJudge: JudgeUsed = 'none';
  result: SimOutcome | null = null;
  readonly createdAt: number;

  constructor(private readonly deps: SessionDeps) {
    this.createdAt = deps.now();
  }

  /** The lines the caller hears when the call is answered. */
  start(): string[] {
    this.push('receptionist', OPENING[0]);
    return [LINES.disclosure, OPENING[0]];
  }

  private push(role: 'caller' | 'receptionist', text: string) {
    this.transcript.push({ role, text, timestamp: new Date(this.deps.now()).toISOString() });
  }

  async callerSays(text: string): Promise<TurnResult> {
    if (this.phase === 'done') return { lines: [], done: true, result: this.result! };
    this.push('caller', text);
    this.callerTurns++;

    if (detectEmergencyClaim(this.transcript)) {
      const ruleHits = scanRedFlags(this.transcript);
      const decision: ScreeningDecision = {
        action: 'hold_for_review', confidence: 0.5,
        reasoning: 'The caller mentioned an emergency. GuardLine never stops these calls, so it was put through at once with a caution.',
        red_flags: ruleHits.map(h => h.label), iteration: this.round,
      };
      this.lastJudge = 'none';
      return this.finish(applyGates(decision, { followupsAsked: this.followups, hasFacts: false, ruleHits, emergencyClaim: true }));
    }

    if (this.phase === 'opening') {
      const asked = this.transcript.filter(e => e.role === 'receptionist').length;
      if (asked < OPENING.length) {
        this.push('receptionist', OPENING[asked]);
        return { lines: [OPENING[asked]], done: false };
      }
      this.push('receptionist', LINES.waiting);
      return this.runRound([LINES.waiting]);
    }
    if (this.callerTurns > MAX_CALLER_TURNS) {
      return this.finish(failOpen('max_rounds', 'Follow-up limit reached. Put through with a caution.', this.round));
    }
    return this.runRound([]);
  }

  private async runRound(prefix: string[]): Promise<TurnResult> {
    this.round++;
    const round = this.round;
    const facts = [...SIM_PERSON.facts];
    const ruleHits: RuleHit[] = scanRedFlags(this.transcript);
    let gated: GatedDecision;
    if (!this.transcript.some(e => e.role === 'caller' && /\w/.test(e.text))) {
      this.lastJudge = 'none';
      gated = failOpen('error', 'The caller said nothing GuardLine could judge, so the call was put through with a caution.', round);
    } else {
      try {
        const input = { transcript: [...this.transcript], callerNumber: SIM_PERSON.callerNumber, recipientName: SIM_PERSON.name, iteration: round, facts, ruleHits };
        let decision: ScreeningDecision;
        if (this.deps.meter.tryReserve(this.deps.now())) {
          this.lastJudge = 'model';
          decision = await withTimeout(this.deps.screen(input), this.deps.screenTimeoutMs ?? SCREENER_TIMEOUT_MS + 500);
        } else {
          this.lastJudge = 'offline';
          decision = await offlineJudge({ ...input, round });
          // A live call never rings straight through without the model's decision (it fails open
          // with a caution), so neither does the practice line (SIMULATOR-REVIEW M3).
          if (decision.action === 'approve') {
            decision = { ...decision, action: 'hold_for_review', reasoning: `${decision.reasoning} The AI was not available, so GuardLine adds a caution instead of putting the call straight through.` };
          }
        }
        gated = applyGates(decision, {
          followupsAsked: this.followups, hasFacts: facts.length > 0, ruleHits,
          vaguePurpose: isVaguePurpose(this.transcript), facts, recipientName: SIM_PERSON.name, transcript: this.transcript,
        });
      } catch (err) {
        // The provider's error text is never shown (PSYCH-REVIEW-SIMULATOR M2), and no one judged the call (M1).
        this.lastJudge = 'none';
        gated = failOpen(err instanceof SimTimeout ? 'timeout' : 'error', 'GuardLine could not reach its checker, so the call was put through with a caution.', round);
      }
    }
    if (gated.action === 'ask') {
      this.followups++;
      this.phase = 'waiting_answer';
      this.push('receptionist', gated.question!);
      return { lines: [...prefix, gated.question!], done: false };
    }
    const r = this.finish(gated);
    return { ...r, lines: [...prefix, ...r.lines] };
  }

  private finish(g: GatedDecision): TurnResult {
    const action = g.action === 'ask' ? 'warn' : g.action;
    const line = spokenLineFor(action);
    this.push('receptionist', line);
    this.phase = 'done';
    const whisper = action === 'block' ? null
      : action === 'forward' ? WHISPER.forwarded
      : g.source === 'emergency_claim' ? WHISPER.emergency(SIM_PERSON.familyName)
      : WHISPER.held(SIM_PERSON.familyName);
    this.result = {
      action,
      outcome: g.outcome ?? 'held',
      source: g.source,
      whisper,
      reasoning: g.decision.reasoning,
      redFlags: g.decision.red_flags,
      gate: g.gate ?? null,
      judge: this.lastJudge,
      questionsAsked: this.transcript.filter(e => e.role === 'receptionist' && (OPENING as readonly string[]).includes(e.text)).length + this.followups,
    };
    return { lines: [line], done: true, result: this.result };
  }
}

// ── HTTP ─────────────────────────────────────────────────────────────────────

export interface SimulatorRouterOptions {
  settings: SimulatorSettings;
  screen: (input: ScreenInput) => Promise<ScreeningDecision>;
  /** Our public origin (PUBLIC_BASE_URL): POSTs from any other site are refused, so no page can spend the cap. */
  allowedOrigin?: string;
  now?: () => number;
  screenTimeoutMs?: number;
}

/**
 * Mounted at the site root, before the static files. Disabled: every path under /simulator is a plain
 * 404 (the page in public/simulator/ too). Enabled: POST /simulator/api/calls starts a call, POST /simulator/api/calls/:id/say sends one
 * caller line, GET /simulator/api/status tells the page whether the model or the offline check judges.
 */
export function createSimulatorRouter(opts: SimulatorRouterOptions): Router {
  const router = express.Router();
  const s = opts.settings;
  if (!s.enabled) {
    // Mounted at the root, before the static files: express.static decodes and normalises the path
    // ("/%73imulator/", "/x/../simulator/"), so the check must too (SIMULATOR-REVIEW M1).
    router.use((req, res, next) => {
      if (!isSimulatorPath(req.path)) return next();
      res.status(404).type('text').send('Not found');
    });
    return router;
  }
  const now = opts.now ?? Date.now;
  const meter = new SpendMeter(s.dailyCapUsd, s.costPerScreenUsd);
  const sessions = new Map<string, SimSession>();
  const perAddress = new Window(60_000, s.perAddressPerMinute);
  const perAddressCalls = new Window(3_600_000, s.perAddressCallsPerHour);
  const globalCalls = new Window(3_600_000, s.globalCallsPerHour);

  const sweep = () => {
    const t = now();
    for (const [id, sess] of sessions) if (t - sess.createdAt > SESSION_TTL_MS) sessions.delete(id);
  };
  // Also on a timer, so a closed tab's words do not outlive the 15 minutes the page promises (review 2 N6).
  setInterval(sweep, 60_000).unref();
  const limited = (res: Response, wait: number, error: string) => {
    res.setHeader('Retry-After', String(wait));
    res.status(429).json({ error });
  };

  const api = express.Router();
  api.use(express.json({ limit: '4kb' }));
  api.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    sweep();
    if (req.method === 'POST' && opts.allowedOrigin && req.headers.origin && req.headers.origin !== new URL(opts.allowedOrigin).origin) {
      res.status(403).json({ error: 'This page could not send your message. Please open the practice line from GuardLine\'s own page and try again.' });
      return;
    }
    const wait = perAddress.hit(addressKey(req.ip || req.socket.remoteAddress), now());
    if (wait) return limited(res, wait, 'That was a lot of messages quickly. Please wait a minute and try again.');
    next();
  });

  api.get('/status', (_req, res) => {
    res.json({ judge: meter.canReserve(now()) ? 'model' : 'offline', person: SIM_PERSON.name });
  });

  api.post('/calls', (req, res) => {
    const t = now();
    const addr = addressKey(req.ip || req.socket.remoteAddress);
    // Check every limit before counting any, so a refused call uses up no allowance (SIMULATOR-REVIEW m2).
    const mine = perAddressCalls.check(addr, t);
    if (mine) return limited(res, mine, 'That is the limit for practice calls from this connection for now. Please try again later.');
    const all = globalCalls.check('all', t);
    if (all) return limited(res, all, 'The practice line is busy. Please try again later.');
    if (sessions.size >= s.maxSessions) return limited(res, 60, 'The practice line is busy. Please try again in a minute.');
    perAddressCalls.hit(addr, t);
    globalCalls.hit('all', t);
    const id = randomBytes(16).toString('hex');
    const sess = new SimSession({ screen: opts.screen, meter, now, screenTimeoutMs: opts.screenTimeoutMs });
    sessions.set(id, sess);
    res.status(201).json({ id, lines: sess.start(), person: SIM_PERSON.name, judge: meter.canReserve(t) ? 'model' : 'offline' });
  });

  api.post('/calls/:id/say', async (req, res) => {
    const sess = sessions.get(String(req.params.id));
    if (!sess || now() - sess.createdAt > SESSION_TTL_MS) {
      res.status(404).json({ error: 'This practice call has ended (calls last 15 minutes). Start a new one.' });
      return;
    }
    const text = typeof req.body?.text === 'string' ? req.body.text.replace(/\s+/g, ' ').trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Type what the caller says.' });
      return;
    }
    if (text.length > MAX_CALLER_CHARS) {
      res.status(400).json({ error: `That is too long. Please keep it to ${MAX_CALLER_CHARS} characters or fewer.` });
      return;
    }
    if (sess.busy) {
      res.status(409).json({ error: 'One moment, the last line is still being checked.' });
      return;
    }
    sess.busy = true;
    try {
      const out = await sess.callerSays(text);
      // A finished call is dropped at once: nothing the caller typed is kept after it ends.
      if (out.done) sessions.delete(String(req.params.id));
      res.json(out);
    } finally {
      sess.busy = false;
    }
  });

  api.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const type = (err as { type?: string }).type;
    if (type === 'entity.parse.failed') return void res.status(400).json({ error: 'That message could not be read. Please try again.' });
    if (type === 'entity.too.large') return void res.status(413).json({ error: `That is too long. Please keep it to ${MAX_CALLER_CHARS} characters or fewer.` });
    // Never log the caller's words.
    console.error('Simulator error:', err instanceof Error ? err.name : 'unknown');
    res.status(500).json({ error: 'Something went wrong. Please start a new practice call.' });
  });

  router.use('/simulator/api', api);
  return router;
}

/** Whether a request path, once decoded and normalised as express.static would, is under /simulator. */
export function isSimulatorPath(raw: string): boolean {
  let p = raw;
  try { p = decodeURIComponent(raw); } catch { /* express.static would 400 it */ }
  return /^\/simulator(\/|$)/i.test(posix.normalize(p.replace(/\\/g, '/')));
}
