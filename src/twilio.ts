// Twilio voice webhooks. Every route here sits behind the signature check in index.ts.

import { Router, type Request, type Response } from 'express';
import type Database from 'better-sqlite3';
import type { Config } from './config.js';
import type { RecipientRow } from './types.js';
import type { AlertKind } from './alerts.js';
import type { CallControl } from './call-control.js';
import { appendCallNote, markAnswered, recentUnansweredSaved, queueRecordingDelete, setVoicemailText, findContact, getCallBySid, getRecipient, getRecipientByGuardlineNumber, lastCallFrom, countCallsFrom, logCall, setVoicemail, updateRecipient } from './db.js';
import { blockWithVoicemail, consentAnswer, fallbackTwiml, setupCall, empty, forwardCall, hangup, sayAndHangup, startScreening, whisper } from './twiml.js';
import { registerPendingStream } from './pending.js';
import { normalizeNumber, maskNumber } from './phone.js';
import { LINES, SETUP_CALL } from './core/lines.js';
import { clearSetupCall, isRecentSetupCall } from './setup-calls.js';
import { detailsKept } from './api.js';

export interface VoiceDeps {
  db: Database.Database;
  config: Config;
  alert: (kind: AlertKind, recipient: RecipientRow) => void;
  control: CallControl;
  /** Speech to text for voice messages; optional, failures are ignored. */
  transcribe?: (mp3: ArrayBuffer) => Promise<string>;
}

const DAY = 86400e3;

function xml(res: Response, body: string): void {
  res.type('text/xml').send(body);
}

export function wsUrl(config: Config): string {
  return `${config.publicBaseUrl.replace(/^http/, 'ws')}/media-stream`;
}

// Last known numbers per GuardLine number, so a database error can still ring her (security review 2 L7).
// shortcut: in memory, lost on restart (then Twilio's own fallback rings her via the 503); upgrade if restarts during DB trouble matter.
const lastKnown = new Map<string, { real: string; guardline: string }>();

// shortcut: in memory, one process; replays after a restart or on a second instance are not caught.
const answered = new Set<string>();
/** True the first time a CallSid gives this kind of answer; false on a replay (security review 2 L2). */
function firstAnswer(kind: 'consent' | 'visibility', rid: string, callSid: string): boolean {
  if (!callSid) return true;
  const key = `${kind}:${rid}:${callSid}`;
  if (answered.has(key)) return false;
  if (answered.size >= 5000) answered.clear();
  answered.add(key);
  return true;
}

/** Never a 500: if anything throws before an answer is sent, ring her (fail open). */
export function handleIncomingCall(req: Request, res: Response, deps: VoiceDeps): void {
  try {
    handleIncoming(req, res, deps);
  } catch (err) {
    console.error('Incoming call failed; ringing her directly:', err instanceof Error ? err.message : err);
    if (res.headersSent) return;
    let known: { real: string; guardline: string } | undefined;
    try { known = lastKnown.get(normalizeNumber(String(req.body?.To || '')) ?? ''); } catch { /* none */ }
    if (known) { xml(res, fallbackTwiml(known.real, known.guardline)); return; }
    // Nothing remembered: answer with an error so Twilio runs the number's own fallback, which rings her.
    res.status(503).type('text/plain').send('Temporarily unavailable');
  }
}

function handleIncoming(req: Request, res: Response, deps: VoiceDeps): void {
  const { db, config } = deps;
  const base = config.publicBaseUrl;
  const callSid = String(req.body.CallSid || '');
  const rawFrom = String(req.body.From || '');
  let from = normalizeNumber(rawFrom) ?? (rawFrom || 'unknown');
  const r = getRecipientByGuardlineNumber(db, String(req.body.To || ''));

  if (!r) {
    // No person for this number: perhaps the database was lost. Answer with an error so Twilio
    // runs the number's fallback, which rings her directly (fail open), instead of hanging up.
    console.warn(`Incoming call to a number with no protected person (${maskNumber(String(req.body.To || ''))}); returning 503 so Twilio's fallback rings through`);
    res.status(503).type('text/plain').send('No protected person for this number');
    return;
  }
  lastKnown.set(r.guardline_number, { real: r.real_number, guardline: r.guardline_number });
  const rid = encodeURIComponent(r.id);
  // Carrier STIR/SHAKEN result: only an explicit failure is distrusted (security review L1, L8).
  // shortcut: many landlines carry no attestation at all, so a missing result is trusted.
  const stir = String(req.body.StirVerstat || '');
  const stirFailed = /fail/i.test(stir);

  // She said no, or has not said yes yet (the number is not live): GuardLine steps aside.
  // Ring her directly and keep no record (PRO-BAR B1: she says yes first).
  // Ring from the GuardLine number: on route A her phone silences numbers she has not saved,
  // and the GuardLine number is saved (QA-PASS-3 #1). A call she did not answer comes back here
  // from her own carrier; dialling her again would loop, so say she is unavailable and end it.
  // A setup call she rejected or let ring out, sent back by her carrier: end it, keep nothing.
  if (from === r.guardline_number && isRecentSetupCall(r.guardline_number)) { xml(res, hangup()); return; }
  if (r.declined_at || !r.live_at) {
    if (from === r.guardline_number) { xml(res, sayAndHangup(LINES.notAvailableNoMessage)); return; }
    xml(res, forwardCall({ to: r.real_number, callerId: r.guardline_number, timeoutSeconds: 25 }));
    return;
  }

  // A failed write must never stop the call being answered (FAIL-OPEN-REVIEW m5).
  const log = (outcome: 'whitelisted' | 'held' | 'forwarded' | 'missed', source: 'trusted' | 'emergency' | 'callback' | 'loop', reasoning: string) => {
    try { logCall(db, {
      id: callSid, recipient_id: r.id, caller_number: from, caller_name: null, stated_relationship: null, stated_purpose: null,
      knew_recipient_name: null, confidence_score: null, risk_reasoning: reasoning, red_flags: [], outcome, decision_source: source,
      questions_asked: 0, screening_ms: 0, caller_spoke: null, transcript: null, created_at: new Date().toISOString(),
    }); } catch (err) { console.error('Could not log the call:', err instanceof Error ? err.message : err); }
  };

  // Loop guard: a call she did not answer, forwarded back by her carrier. Take a message instead.
  // A caller ID claiming to be her own GuardLine number that failed verification is screened (L8).
  if (from === r.guardline_number && !stirFailed) {
    // The carrier shows GuardLine's own number here; the real caller is the one GuardLine just
    // put through. Use that number if it is clear, otherwise record the caller as unknown.
    // Only when exactly one call was put through in the last 3 minutes is it clearly that caller
    // (QA-PASS-3 #8); otherwise the message is from an unknown number.
    const recent = db.prepare("SELECT caller_number FROM calls WHERE recipient_id = ? AND outcome IN ('forwarded', 'held', 'whitelisted') AND created_at >= ? ORDER BY created_at DESC LIMIT 2")
      .all(r.id, new Date(Date.now() - 3 * 60_000).toISOString()) as { caller_number: string }[];
    from = (recent.length === 1 && recent[0].caller_number) || 'unknown';
    log('missed', 'loop', 'She did not answer a call GuardLine put through; the caller was offered a voice message.');
    xml(res, blockWithVoicemail({
      line: LINES.notAvailable,
      actionUrl: `${base}/voice/voicemail?rid=${rid}`,
      recordingCallbackUrl: `${base}/voice/recording?rid=${rid}`,
    }));
    return;
  }

  // Saved and emergency numbers ring straight through, with their own caller ID, never transcribed.
  // A caller ID can be faked. When the carrier says it failed verification (STIR/SHAKEN), a saved
  // number is screened like any other (security review L1).
  let saved: ReturnType<typeof findContact> = null;
  try { saved = findContact(db, r.id, from); } catch (err) { console.error('Contact lookup failed:', err instanceof Error ? err.message : err); }
  // An emergency number whose caller ID failed verification is still never screened: it rings
  // through with a caution instead (FAIL-OPEN-REVIEW m2, rule 9).
  if (saved && stirFailed && saved.kind === 'emergency') {
    log('held', 'emergency', 'This is a saved hospital or emergency number. The phone network could not confirm the number was real, so GuardLine put it through with a warning to her.');
    deps.alert('held', r);
    xml(res, forwardCall({
      to: r.real_number, callerId: r.guardline_number, timeoutSeconds: 18,
      whisperUrl: `${base}/voice/whisper?rid=${rid}&kind=held`, actionUrl: `${base}/voice/after-dial?rid=${rid}`,
    }, LINES.unsure));
    return;
  }
  const contact = stirFailed ? null : saved;
  if (contact) {
    // Rung through for this number in the last 90 seconds: her carrier is handing it back because
    // she is busy or did not answer. Take a message instead of ringing her again (FAIL-OPEN-REVIEW M5).
    let again = false;
    // Only on route A: there her carrier hands back a call she is not answering. On route B nothing does.
    if (r.route === 'A') { try { again = recentUnansweredSaved(db, r.id, from, 90_000); } catch { /* ring her */ } }
    if (again) {
      log('missed', contact.kind === 'emergency' ? 'emergency' : 'trusted', 'A saved number called again just after a ring to her phone, so the caller was offered a voice message instead of ringing her again.');
      xml(res, blockWithVoicemail({ line: LINES.notAvailable, actionUrl: `${base}/voice/voicemail?rid=${rid}`, recordingCallbackUrl: `${base}/voice/recording?rid=${rid}` }));
      return;
    }
    log('whitelisted', contact.kind === 'emergency' ? 'emergency' : 'trusted', contact.kind === 'emergency' ? 'Hospital and emergency number' : 'Saved number');
    // 18 seconds, like every other ring, so GuardLine offers the message before her carrier's
    // no-answer timer hands the call back.
    xml(res, forwardCall({ to: r.real_number, timeoutSeconds: 18, actionUrl: `${base}/voice/after-dial?rid=${rid}` }));
    return;
  }

  // Callback rule (spec rule 11): someone who spoke, then hung up, gets through with a caution once a week.
  const last = lastCallFrom(db, r.id, from, DAY);
  if (last?.outcome === 'hung_up' && last.caller_spoke && countCallsFrom(db, r.id, from, { source: 'callback' }, 7 * DAY) === 0) {
    log('held', 'callback', 'This caller hung up on GuardLine earlier today after speaking, so this call was put through with a caution.');
    deps.alert('held', r);
    xml(res, forwardCall({
      to: r.real_number, callerId: r.guardline_number, timeoutSeconds: 18,
      whisperUrl: `${base}/voice/whisper?rid=${rid}&kind=held`, actionUrl: `${base}/voice/after-dial?rid=${rid}`,
    }, LINES.unsure));
    return;
  }

  // Everyone else: disclosure, then the assistant. If the stream drops, Twilio dials her (fail open).
  const token = registerPendingStream({ callSid, recipientId: r.id, callerNumber: from });
  xml(res, startScreening({
    wsUrl: wsUrl(config),
    token,
    fallbackDial: { to: r.real_number, callerId: r.guardline_number, timeoutSeconds: 18, actionUrl: `${base}/voice/after-dial?rid=${rid}` },
  }));
}

export function createVoiceRouter(deps: VoiceDeps): Router {
  const { db, config } = deps;
  const router = Router();
  const recipientFrom = (req: Request) => getRecipient(db, String(req.query.rid || ''));

  router.post('/incoming', (req, res) => handleIncomingCall(req, res, deps));

  // Played only to her before the call joins.
  router.post('/whisper', (req, res) => {
    const r = recipientFrom(req);
    if (!r) return xml(res, empty());
    const kind = req.query.kind === 'held' ? 'held' : req.query.kind === 'emergency' ? 'emergency' : 'forwarded';
    // Ask for her consent only on a call put through cleanly, never after a caution (psych M2).
    // Normally she said yes on the setup call; this live prompt is only the fallback for a number
    // the family put live without that call (PRO-BAR B1).
    const ask = kind === 'forwarded' && !!r.live_at && !r.consent_at && !r.declined_at;
    const consentUrl = ask ? `${config.publicBaseUrl}/voice/consent?rid=${encodeURIComponent(r.id)}` : undefined;
    xml(res, whisper({ kind, familyName: r.family_name, consentUrl }));
  });

  router.post('/consent', (req, res) => {
    const r = recipientFrom(req);
    if (!r) return xml(res, empty());
    const digit = String(req.body.Digits || '');
    const viaSetup = req.query.via === 'setup';
    const callSid = String(req.body.CallSid || '');
    const consentUrl = `${config.publicBaseUrl}/voice/consent?rid=${encodeURIComponent(r.id)}${viaSetup ? '&via=setup' : ''}`;
    const now = new Date().toISOString();
    // One answer per call: a replayed signed webhook must not apply twice (security review 2 L2).
    if ((digit === '1' || digit === '2') && !firstAnswer('consent', r.id, callSid)) return xml(res, empty());
    if (digit === '1') {
      // Her yes turns screening on (if it was not already on through the fallback).
      updateRecipient(db, r.id, { consent_at: now, declined_at: null, live_at: r.live_at ?? now });
      if (viaSetup) return xml(res, sayAndHangup(SETUP_CALL.consentYes(r.family_name)));
      return xml(res, consentAnswer({ answer: 'yes', familyName: r.family_name, consentUrl }));
    }
    if (digit === '2') {
      // She said no: GuardLine stops answering her calls until the family talks with her and resumes it.
      updateRecipient(db, r.id, { declined_at: now, consent_at: null, live_at: null });
      deps.alert('declined', r);
      if (viaSetup) return xml(res, sayAndHangup(SETUP_CALL.consentNo(r.family_name)));
      return xml(res, consentAnswer({ answer: 'no', familyName: r.family_name, consentUrl }));
    }
    if (digit === '3') {
      if (viaSetup) return xml(res, setupCall({ sentences: SETUP_CALL.consent(r.name, r.family_name), actionUrl: consentUrl, noKey: SETUP_CALL.consentNoKey(r.family_name) }));
      return xml(res, consentAnswer({ answer: 'repeat', familyName: r.family_name, consentUrl }));
    }
    // No key: nothing changes. If the family already turned it on (the fallback), say so truthfully.
    xml(res, viaSetup ? sayAndHangup(r.live_at ? SETUP_CALL.consentNoKeyStillOn(r.family_name) : SETUP_CALL.consentNoKey(r.family_name)) : empty());
  });

  // The setup call GuardLine places to her phone (from the dashboard), before her number goes live.
  router.post('/setup-call', (req, res) => {
    const r = recipientFrom(req);
    if (!r) return xml(res, hangup());
    // She picked up, so her carrier will not hand this call back (CODE-REVIEW-2 M1).
    clearSetupCall(r.guardline_number);
    const rid = encodeURIComponent(r.id);
    if (req.query.purpose === 'visibility') {
      return xml(res, setupCall({ sentences: SETUP_CALL.visibility(r.family_name), actionUrl: `${config.publicBaseUrl}/voice/visibility?rid=${rid}`, noKey: SETUP_CALL.visibilityNoKey(r.family_name) }));
    }
    xml(res, setupCall({ sentences: SETUP_CALL.consent(r.name, r.family_name), actionUrl: `${config.publicBaseUrl}/voice/consent?rid=${rid}&via=setup`, noKey: SETUP_CALL.consentNoKey(r.family_name) }));
  });

  // Her answer to "may the family see every call?": only she can widen it (PRO-BAR M3).
  router.post('/visibility', (req, res) => {
    const r = recipientFrom(req);
    if (!r) return xml(res, hangup());
    const digit = String(req.body.Digits || '');
    if ((digit === '1' || digit === '2') && !firstAnswer('visibility', r.id, String(req.body.CallSid || ''))) return xml(res, hangup());
    if (digit === '1') {
      updateRecipient(db, r.id, { visibility: 'all', visibility_declined_at: null });
      return xml(res, sayAndHangup(SETUP_CALL.visibilityAll(r.family_name)));
    }
    if (digit === '2') {
      updateRecipient(db, r.id, { visibility: 'concerns', visibility_declined_at: new Date().toISOString() });
      return xml(res, sayAndHangup(SETUP_CALL.visibilityConcerns(r.family_name)));
    }
    if (digit === '3') {
      return xml(res, setupCall({ sentences: SETUP_CALL.visibility(r.family_name), actionUrl: `${config.publicBaseUrl}/voice/visibility?rid=${encodeURIComponent(r.id)}`, noKey: SETUP_CALL.visibilityNoKey(r.family_name) }));
    }
    updateRecipient(db, r.id, { visibility_declined_at: new Date().toISOString() });
    xml(res, sayAndHangup(SETUP_CALL.visibilityNoKey(r.family_name)));
  });

  // After ringing her: if she did not answer, take a message for the family.
  router.post('/after-dial', (req, res) => {
    const r = recipientFrom(req);
    const status = String(req.body.DialCallStatus || '');
    if (!r) return xml(res, sayAndHangup(LINES.notAvailableNoMessage));
    // The ring is over, whatever its result: a saved number calling again later is rung through
    // again. Only a call handed back while this ring is still going is caught (CODE-REVIEW-2 B1).
    try { markAnswered(db, String(req.body.CallSid || ''), r.id); } catch { /* the call matters more */ }
    if (status === 'completed' || status === 'answered') return xml(res, hangup());
    // The record should not say more than happened: note that the ring did not reach her
    // (FAIL-OPEN-REVIEW m4).
    const note = status === 'failed' ? 'The call did not connect to her phone.' : status === 'canceled' ? 'The caller hung up before her phone was answered.' : status === 'busy' ? 'Her phone was busy.' : status === 'no-answer' ? 'Her phone rang and was not picked up.' : '';
    if (note) { try { appendCallNote(db, String(req.body.CallSid || ''), r.id, note); } catch { /* the call matters more */ } }
    if (status === 'canceled') return xml(res, hangup());
    const rid = encodeURIComponent(r.id);
    xml(res, blockWithVoicemail({
      line: LINES.notAvailable,
      actionUrl: `${config.publicBaseUrl}/voice/voicemail?rid=${rid}`,
      recordingCallbackUrl: `${config.publicBaseUrl}/voice/recording?rid=${rid}`,
    }));
  });

  // <Record> finished (or the caller hung up during it).
  router.post('/voicemail', (_req, res) => {
    xml(res, sayAndHangup(LINES.voicemailThanks));
  });

  // Twilio says a recording is ready: attach it to the call and send the loud push.
  router.post('/recording', (req, res) => {
    const r = recipientFrom(req);
    const callSid = String(req.body.CallSid || '');
    const recSid = String(req.body.RecordingSid || '');
    const seconds = parseInt(String(req.body.RecordingDuration || ''), 10);
    if (r && callSid && /^RE[0-9a-f]{32}$/i.test(recSid) && String(req.body.RecordingStatus || 'completed') === 'completed') {
      const call = getCallBySid(db, callSid);
      if (call && call.recipient_id === r.id && Number.isFinite(seconds) && seconds >= 1) {
        setVoicemail(db, callSid, recSid, seconds);
        // A message on a call she did not pick up is hers: no push to the family unless she chose
        // to let them see every call (PSYCH-REVIEW-6 M4).
        // Same rule as the dashboard: push only when the family may hear the message, and say
        // "stopped" only for a call that was stopped (CODE-REVIEW-PROBAR #1).
        if (detailsKept(r, call)) deps.alert(call.outcome === 'blocked' ? 'voicemail' : 'voicemail_missed', r);
        if (deps.transcribe) {
          const t = deps.transcribe;
          // Give Twilio a moment to finish the file, then transcribe it for the dashboard.
          void (async () => {
            try {
              const res = await deps.control.fetchRecordingMp3(recSid);
              if (!res.ok) return;
              const text = (await t(await res.arrayBuffer())).trim();
              if (text) setVoicemailText(db, callSid, text);
            } catch (err) {
              console.error('Voice message transcription failed:', err instanceof Error ? err.message : err);
            }
          })();
        }
      } else {
        // Empty, or for a call we no longer have: do not leave it in Twilio (security review L6).
        deps.control.deleteRecording(recSid).catch(() => queueRecordingDelete(db, recSid));
      }
    } else if (/^RE[0-9a-f]{32}$/i.test(recSid)) {
      deps.control.deleteRecording(recSid).catch(() => queueRecordingDelete(db, recSid));
    }
    res.status(204).end();
  });

  router.post('/status', (_req, res) => {
    res.status(204).end();
  });

  return router;
}
