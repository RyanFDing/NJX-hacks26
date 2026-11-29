// One screened call, from the stream starting to the decision. Transport-free: the WebSocket
// bridge (ws-handler.ts) feeds it turns, and it calls back to speak, to log, to alert and to
// tell Twilio what to do. Every failure path ends in the call ringing through (HANDOFF rule 9).

import type Database from 'better-sqlite3';
import type { Config } from './config.js';
import type { CallRecord, RecipientRow, ScreeningDecision, TranscriptEntry } from './types.js';
import type { CallControl } from './call-control.js';
import type { ScreenInput } from './screener.js';
import type { AlertKind } from './alerts.js';
import { applyGates, failOpen, CALL_DEADLINE_MS, SCREENER_TIMEOUT_MS, type GatedDecision } from './core/decision.js';
import { scanRedFlags, detectEmergencyClaim, isVaguePurpose } from './core/rules.js';
import { checkIfKnewName } from './core/names.js';
import { LINES } from './core/lines.js';
import { getSecurityContext, logCall, countCallsFrom } from './db.js';
import { blockWithVoicemail, forwardCall } from './twiml.js';
import { maskNumber } from './phone.js';
import { noteServiceFailure, noteServiceSuccess } from './service-health.js';

export interface FlowDeps {
  db: Database.Database;
  config: Config;
  recipient: RecipientRow;
  control: CallControl;
  screen: (input: ScreenInput) => Promise<ScreeningDecision>;
  alert: (kind: AlertKind, recipient: RecipientRow) => void;
  /** Speak a fixed line to the caller through the voice assistant. */
  say: (text: string) => void;
  /** Drop the media stream so Twilio runs the fail-open <Dial> after <Connect>. */
  dropStream: () => void;
  /** Called once when screening starts: the assistant should stop replying on its own. */
  onScreeningStarted?: () => void;
  now?: () => number;
}

type State = 'collecting' | 'screening' | 'waiting_answer' | 'finishing' | 'done';

/**
 * Set once the server starts shutting down. From then on any call that finishes rings her with a plain
 * dial and no links back to this server, because its whisper and after-dial addresses are going away
 * (FAIL-OPEN-REVIEW-2 M2). `false` resets it (tests).
 */
let shuttingDown = false;
export function markShuttingDown(on = true): void { shuttingDown = on; }

const STILL_CHECKING_MS = 4000;
/** After this many caller turns without the "one moment" line, screen anyway. */
const MAX_OPENING_TURNS = 4;
const DEDUPE_LOW_ALERT_MS = 86400e3;

export class CallFlow {
  /** Set when a call judged a concern rings through unchecked at shutdown: keep its details as she was told. */
  private keepConcernDetails = false;
  readonly transcript: TranscriptEntry[] = [];
  state: State = 'collecting';
  followups = 0;
  round = 0;
  final: GatedDecision | null = null;
  private readonly startedAt: number;
  private deadline: ReturnType<typeof setTimeout> | null = null;
  private stillChecking: ReturnType<typeof setTimeout> | null = null;
  private readonly now: () => number;
  /** Twilio said the stream stopped (the caller hung up, or our redirect took effect). */
  private streamEnded = false;

  constructor(private readonly deps: FlowDeps, readonly callSid: string, readonly callerNumber: string) {
    this.now = deps.now ?? Date.now;
    this.startedAt = this.now();
  }

  start(): void {
    this.deadline = setTimeout(() => {
      if (this.state === 'done' || this.state === 'finishing') return;
      void this.finish(failOpen('timeout', `No decision within ${CALL_DEADLINE_MS / 1000} seconds, so the call was put through with a caution.`, this.round));
    }, CALL_DEADLINE_MS);
  }

  get recipientId(): string {
    return this.deps.recipient.id;
  }

  private get finished(): boolean {
    return this.state === 'finishing' || this.state === 'done';
  }

  onReceptionistTurn(text: string): void {
    const t = text.trim();
    if (!t) return;
    this.transcript.push({ role: 'receptionist', text: t, timestamp: new Date(this.now()).toISOString() });
    // The voice model may paraphrase "One moment, please"; any of these starts the check, or a caller who
    // waits quietly would hear silence until the deadline (FAIL-OPEN-REVIEW-2 m5).
    // Only once the opening questions are answered, so "take a moment" said earlier cannot start it too soon.
    const answered = this.transcript.filter(e => e.role === 'caller').length >= 3;
    if (this.state === 'collecting' && (/one moment/i.test(t) || (answered && /\b(moment|hold on|one second|just a second|bear with me)\b/i.test(t)))) void this.runRound();
  }

  onCallerTurn(text: string): void {
    const t = text.trim();
    if (!t || this.finished) return;
    this.transcript.push({ role: 'caller', text: t, timestamp: new Date(this.now()).toISOString() });

    if (detectEmergencyClaim(this.transcript)) {
      const ruleHits = scanRedFlags(this.transcript);
      const decision: ScreeningDecision = {
        action: 'hold_for_review', confidence: 0.5,
        reasoning: 'The caller mentioned an emergency. GuardLine never stops these calls, so it was put through at once with a caution.',
        red_flags: ruleHits.map(h => h.label), iteration: this.round,
      };
      void this.finish(applyGates(decision, { followupsAsked: this.followups, hasFacts: false, ruleHits, emergencyClaim: true }));
      return;
    }
    const callerTurns = this.transcript.filter(e => e.role === 'caller').length;
    if (this.state === 'waiting_answer' || (this.state === 'collecting' && callerTurns >= MAX_OPENING_TURNS)) {
      void this.runRound();
    }
  }

  async runRound(): Promise<void> {
    if (this.finished || this.state === 'screening') return;
    this.state = 'screening';
    this.round++;
    const round = this.round;
    if (round === 1) this.deps.onScreeningStarted?.();
    this.clearStillChecking();
    this.stillChecking = setTimeout(() => {
      if (this.state === 'screening' && this.round === round) this.deps.say(LINES.stillChecking);
    }, STILL_CHECKING_MS);

    const r = this.deps.recipient;
    let gated: GatedDecision;
    try {
      // Never judge a call GuardLine could not hear: no caller words means put it through
      // (FAIL-OPEN-REVIEW M6).
      if (!this.transcript.some(e => e.role === 'caller' && /\w/.test(e.text))) {
        throw new Error('no caller words were heard');
      }
      const facts = getSecurityContext(this.deps.db, r.id).map(f => f.fact);
      const ruleHits = scanRedFlags(this.transcript);
      const decision = await withTimeout(
        this.deps.screen({ transcript: [...this.transcript], callerNumber: this.callerNumber, recipientName: r.name, iteration: round, facts, ruleHits }),
        SCREENER_TIMEOUT_MS + 500,
      );
      gated = applyGates(decision, { followupsAsked: this.followups, hasFacts: facts.length > 0, ruleHits, vaguePurpose: isVaguePurpose(this.transcript), facts, recipientName: r.name, preset: r.preset ?? 'clear', transcript: this.transcript });
      noteServiceSuccess();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const unheard = /no caller words/.test(msg);
      if (!unheard && noteServiceFailure(r.id)) this.deps.alert('service_down', r);
      const timedOut = /time/i.test(msg) || err instanceof TimeoutError;
      console.error(`[${this.callSid}] screener failed (${msg}); failing open`);
      gated = failOpen(timedOut ? 'timeout' : 'error', unheard
        ? 'GuardLine could not hear the caller, so the call was put through with a caution.'
        : 'The screening model did not answer in time, so the call was put through with a caution.', round);
    }
    this.clearStillChecking();
    if (this.finished) return;

    if (gated.action === 'ask') {
      this.followups++;
      this.state = 'waiting_answer';
      this.deps.say(gated.question!);
      return;
    }
    await this.finish(gated);
  }

  /** The caller hung up (or the stream stopped) before a decision. */
  onCallerHangup(): void {
    this.streamEnded = true;
    if (this.finished) return;
    this.state = 'done';
    this.clearTimers();
    this.saveHungUp('The caller hung up before GuardLine could decide.');
  }

  private saveHungUp(reasoning: string): void {
    const spoke = this.transcript.some(e => e.role === 'caller' && /\w/.test(e.text));
    const record = this.record({ action: 'warn', outcome: 'hung_up', source: 'caller', decision: { action: 'hold_for_review', confidence: 0.5, reasoning, red_flags: scanRedFlags(this.transcript).map(h => h.label), iteration: this.round } }, spoke);
    let alerted = false;
    try { alerted = this.recentLowAlert('hung_up'); } catch { /* the push is the safer mistake */ }
    if (!alerted) this.deps.alert('hung_up', this.deps.recipient);
    this.save(record);
  }

  /**
   * The server is going away (deploy, restart): ring her now from the GuardLine number, with no
   * whisper or callbacks to this server (FAIL-OPEN-REVIEW M4).
   */
  async failOpenForShutdown(): Promise<void> {
    if (this.finished) return;
    await this.finish({ ...failOpen('error', 'GuardLine was restarting, so this call was put through to her without a check.', this.round), source: 'direct' }, { bare: true });
  }

  /** The voice assistant failed. Put the call through with a caution. */
  onVoiceFailure(reason: string): void {
    if (this.finished) return;
    console.error(`[${this.callSid}] voice assistant failed (${reason}); failing open`);
    if (noteServiceFailure(this.deps.recipient.id)) this.deps.alert('service_down', this.deps.recipient);
    void this.finish(failOpen('error', 'The voice assistant stopped working, so the call was put through with a caution.', this.round));
  }

  async finish(gated: GatedDecision, opts: { bare?: boolean } = {}): Promise<void> {
    if (this.finished) return;
    if (shuttingDown && !opts.bare) {
      // Its decision cannot be carried out (no whisper, no message): ring her plainly and record that.
      // A call already judged a concern keeps its reasons, as on the Twilio-failure path (FAIL-OPEN-REVIEW-2 follow-up).
      const concern = gated.outcome === 'blocked' || gated.outcome === 'held';
      const base = failOpen('error', 'GuardLine was restarting, so this call was put through to her without a check.', this.round);
      if (concern) {
        this.keepConcernDetails = true;
        const meant = gated.outcome === 'blocked' ? 'meant to stop this call' : 'meant to put this call through with a caution';
        return this.finish({ ...base, source: 'direct', decision: { ...gated.decision, reasoning: `GuardLine ${meant}, but it was restarting, so the call rang her directly with no caution. ${gated.decision.reasoning}`.trim() } }, { bare: true });
      }
      return this.finish({ ...base, source: 'direct' }, { bare: true });
    }
    this.state = 'finishing';
    this.final = gated;
    this.clearTimers();
    const r = this.deps.recipient;
    const record = this.record(gated, true);
    const outcome = gated.outcome!;
    let alreadyAlerted = false;
    try { alreadyAlerted = outcome === 'blocked' && this.recentLowAlert('blocked'); } catch { /* push anyway */ }

    const base = this.deps.config.publicBaseUrl;
    const twiml = opts.bare
      ? forwardCall({ to: r.real_number, callerId: r.guardline_number, timeoutSeconds: 18 }, LINES.unsure)
      : outcome === 'blocked'
      ? blockWithVoicemail({
          actionUrl: `${base}/voice/voicemail?rid=${encodeURIComponent(r.id)}`,
          recordingCallbackUrl: `${base}/voice/recording?rid=${encodeURIComponent(r.id)}`,
        })
      : forwardCall({
          to: r.real_number,
          callerId: r.guardline_number,
          whisperUrl: `${base}/voice/whisper?rid=${encodeURIComponent(r.id)}&kind=${outcome === 'forwarded' ? 'forwarded' : gated.source === 'emergency_claim' ? 'emergency' : 'held'}`,
          actionUrl: `${base}/voice/after-dial?rid=${encodeURIComponent(r.id)}`,
          timeoutSeconds: 18,
        }, outcome === 'forwarded' ? LINES.forward : LINES.unsure);
    try {
      await this.deps.control.updateCall(this.callSid, twiml);
      console.log(`[${this.callSid}] ${outcome} (${gated.source}) for caller ${maskNumber(this.callerNumber)}`);
      this.save(record);
      if (!alreadyAlerted) this.deps.alert(gated.source === 'direct' ? 'direct' : outcome, r);
    } catch (err) {
      console.error(`[${this.callSid}] could not update the call (${err instanceof Error ? err.message : err}); dropping the stream so Twilio dials her`);
      // Twilio refuses to redirect a call that has ended (21220): the caller hung up while GuardLine
      // was putting it through. Say that, not that it rang her (FAIL-OPEN-REVIEW M1).
      if (this.streamEnded || (err as { code?: number })?.code === 21220) {
        this.deps.dropStream();
        this.saveHungUp('The caller hung up while the call was being put through.');
        this.state = 'done';
        return;
      }
      // Even a stopped call rings through if we cannot control it: fail open. Record and alert
      // what really happened: it rang her directly, with no caution (QA pass 2, issue 1).
      this.deps.dropStream();
      const planned = { forwarded: 'put through', held: 'put through with a caution', blocked: 'stopped' }[outcome as 'forwarded' | 'held' | 'blocked'] ?? outcome;
      // Saved as held so the family sees it was not checked. Its details are kept only when GuardLine
      // had judged it a concern; one it judged clean keeps nothing under her default, as she was told
      // (CODE-REVIEW-2 m2, CODE-REVIEW-4 m1).
      const kept = this.record({ ...gated, outcome: 'held', source: outcome === 'forwarded' ? 'direct' : gated.source }, true);
      this.save({
        ...kept,
        outcome: 'held',
        decision_source: 'direct',
        risk_reasoning: `GuardLine meant to ${planned === 'stopped' ? 'stop' : 'put through'} this call${planned === 'put through with a caution' ? ' with a caution' : ''} but could not reach Twilio, so it rang her directly${planned === 'put through' ? '' : ', with no caution'}. ${kept.caller_number === '' ? '' : record.risk_reasoning ?? ''}`.trim(),
      });
      this.deps.alert('direct', r);
    }
    this.state = 'done';
  }

  private save(record: CallRecord): void {
    try {
      logCall(this.deps.db, record);
    } catch (err) {
      console.error(`[${this.callSid}] could not log call:`, err);
    }
  }

  private record(gated: GatedDecision, callerSpoke: boolean): CallRecord {
    const r = this.deps.recipient;
    const outcome = gated.outcome!;
    // Visibility: with "concerns only", calls put through cleanly keep no transcript or details, and
    // so do calls that rang through before GuardLine judged them (source 'direct').
    const minimal = r.visibility === 'concerns' && (outcome === 'forwarded' || (gated.source === 'direct' && !this.keepConcernDetails));
    return {
      id: this.callSid,
      recipient_id: r.id,
      // "No details kept (her choice)" is literal: not even the number (DOCS-WALKTHROUGH #2).
      caller_number: minimal ? '' : this.callerNumber,
      caller_name: minimal ? null : answerAfter(this.transcript, [/your name/i, /who am i speaking/i, /who('| i)s calling/i]),
      stated_relationship: null,
      stated_purpose: minimal ? null : answerAfter(this.transcript, [/what is it about/i, /what's (this|it) about/i, /reason for/i, /calling about/i]),
      knew_recipient_name: minimal ? null : checkIfKnewName(this.transcript, r.name),
      confidence_score: minimal ? null : gated.decision.confidence,
      risk_reasoning: minimal ? null : gated.decision.reasoning,
      red_flags: minimal ? [] : gated.decision.red_flags,
      outcome,
      decision_source: gated.source,
      questions_asked: this.transcript.filter(e => e.role === 'receptionist' && /\?\s*$/.test(e.text)).length,
      screening_ms: this.now() - this.startedAt,
      caller_spoke: callerSpoke && this.transcript.some(e => e.role === 'caller'),
      transcript: minimal ? null : JSON.stringify(this.transcript),
      created_at: new Date(this.startedAt).toISOString(),
    };
  }

  /** Low-priority pushes go out at most once per caller number per day (M5). */
  private recentLowAlert(outcome: 'blocked' | 'hung_up'): boolean {
    return countCallsFrom(this.deps.db, this.deps.recipient.id, this.callerNumber, { outcome }, DEDUPE_LOW_ALERT_MS, this.now()) > 0;
  }

  private clearStillChecking(): void {
    if (this.stillChecking) clearTimeout(this.stillChecking);
    this.stillChecking = null;
  }

  private clearTimers(): void {
    this.clearStillChecking();
    if (this.deadline) clearTimeout(this.deadline);
    this.deadline = null;
  }

  dispose(): void {
    this.clearTimers();
  }
}

class TimeoutError extends Error {}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new TimeoutError(`timed out after ${ms} ms`)), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

/** The caller's reply to the first receptionist line matching one of the patterns. */
export function answerAfter(transcript: TranscriptEntry[], patterns: RegExp[]): string | null {
  for (let i = 0; i < transcript.length - 1; i++) {
    const e = transcript[i];
    if (e.role !== 'receptionist' || !patterns.some(p => p.test(e.text))) continue;
    for (let j = i + 1; j < transcript.length; j++) {
      if (transcript[j].role === 'caller') return transcript[j].text;
      if (transcript[j].role === 'receptionist') break;
    }
  }
  return null;
}
