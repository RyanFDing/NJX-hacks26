// The media-stream bridge: Twilio audio <-> OpenAI Realtime, with a CallFlow deciding the call.

import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage } from 'http';
import twilio from 'twilio';
import type { Server } from 'http';
import type Database from 'better-sqlite3';
import type { Config } from './config.js';
import type { CallControl } from './call-control.js';
import type { ScreenInput } from './screener.js';
import type { ScreeningDecision, RecipientRow } from './types.js';
import type { AlertKind } from './alerts.js';
import { CallFlow, markShuttingDown } from './call-flow.js';
import { takePendingStream } from './pending.js';
import { getRecipient } from './db.js';
import { addressKey } from './auth.js';
import { failOpen } from './core/decision.js';
import { normalizeEvent, realtimeHeaders, realtimeUrl, receptionistInstructions, sessionUpdate, stopAutoResponses } from './realtime.js';

export interface BridgeDeps {
  db: Database.Database;
  config: Config;
  control: CallControl;
  screen: (input: ScreenInput) => Promise<ScreeningDecision>;
  alert: (kind: AlertKind, recipient: RecipientRow) => void;
}

// Turn-taking: wait for the caller to be quiet before speaking an injected line.
const CALLER_SILENCE_MS = 800;
const BOT_GAP_MS = 1500;
const POLL_MS = 50;
const MAX_WAIT_MS = 6000;
/** The voice session must be configured this soon after the stream starts, or the call fails open. */
const SESSION_READY_MS = 5000;
/** Realtime errors that happen on a working call and change nothing for the caller. */
const HARMLESS_REALTIME_ERRORS = /response_cancel_not_active|conversation_already_has_active_response|no active response|already has an active response|cancel/i;

const active = new Set<CallFlow>();
export function activeCallCount(): number {
  return active.size;
}

/**
 * The server is shutting down (deploy or restart): put every call still being screened straight
 * through to her, from the GuardLine number, with no link back to this server (FAIL-OPEN-REVIEW M4).
 */
let closing = false;
/** Shutting down: refuse new media streams (Twilio then runs the fallback <Dial>) (CODE-REVIEW-2 M2). */
export function stopAcceptingStreams(): void {
  closing = true;
  markShuttingDown();
}

export async function failOpenAll(): Promise<void> {
  await Promise.all([...active].map(f => f.failOpenForShutdown().catch(() => undefined)));
}

export function setupWebSocketServer(server: Server, deps: BridgeDeps): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/media-stream', maxPayload: 64 * 1024 });
  // Sockets that have not yet sent a valid start: capped per address (IPv6 by /64) and closed after
  // 5 s (security review L3). There is no overall cap: one let strangers on a few addresses fill it
  // and switch screening off for everyone (security review 2 H3, relay review 1100 M3). A handshake
  // Twilio signed skips the cap.
  // shortcut: unsigned handshakes are still accepted, because no real call has yet confirmed that
  // Twilio signs the stream upgrade; once one does, refuse unsigned sockets outright.
  const perIp = new Map<string, number>();
  const MAX_UNSTARTED_PER_IP = 3;
  const wsHttpUrl = `${deps.config.publicBaseUrl}/media-stream`;
  const signedByTwilio = (req: IncomingMessage): boolean => {
    const sig = req.headers['x-twilio-signature'];
    if (typeof sig !== 'string' || !sig) return false;
    // shortcut: which URL form Twilio signs for a stream handshake is unverified here; accept either.
    const wss = wsHttpUrl.replace(/^http/, 'ws');
    try { return [wss, wsHttpUrl].some(u => twilio.validateRequest(deps.config.twilioAuthToken, sig, u, {})); } catch { return false; }
  };
  const clientIp = (req: IncomingMessage): string => {
    if (deps.config.trustProxy) {
      // Fly sets this itself; the first X-Forwarded-For entry is client-controlled, so it is not used.
      const fly = req.headers['fly-client-ip'];
      if (typeof fly === 'string' && fly) return addressKey(fly);
      // Other hosts (Azure Container Apps and most proxies) append the client to X-Forwarded-For: the
      // last entry is the one our single trusted proxy added, as Express's 'trust proxy' 1 reads it.
      // Without this every socket looks like the proxy and shares one cap (security review 2 verify, minor 3).
      const xff = req.headers['x-forwarded-for'];
      const last = (Array.isArray(xff) ? xff.join(',') : xff ?? '').split(',').map(x => x.trim()).filter(Boolean).pop();
      if (last) return addressKey(last);
    }
    return addressKey(req.socket.remoteAddress);
  };

  wss.on('connection', (twilioWs: WebSocket, req: IncomingMessage) => {
    if (closing) { twilioWs.close(); return; }
    const trusted = signedByTwilio(req);
    const ip = clientIp(req);
    if (!trusted && (perIp.get(ip) ?? 0) >= MAX_UNSTARTED_PER_IP) {
      console.warn('Media stream refused: too many unstarted connections from one address');
      twilioWs.close();
      return;
    }
    let counted = !trusted;
    if (counted) perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
    const uncount = () => {
      if (!counted) return;
      counted = false;
      const n = (perIp.get(ip) ?? 1) - 1;
      if (n > 0) perIp.set(ip, n); else perIp.delete(ip);
    };
    let flow: CallFlow | null = null;
    let openaiWs: WebSocket | null = null;
    let streamSid = '';
    let callerSpeaking = false;
    let lastCallerSpeechEnd = 0;
    let lastBotSpeechEnd = 0;
    let injectTimer: ReturnType<typeof setTimeout> | null = null;
    let sessionTimer: ReturnType<typeof setTimeout> | null = null;
    let stopSeen = false;
    // A stream that never sends a valid start within 10 s is not Twilio.
    const startTimer = setTimeout(() => { if (!flow) twilioWs.close(); }, 5_000);

    const say = (text: string) => {
      if (injectTimer) clearTimeout(injectTimer);
      const begin = Date.now();
      const attempt = () => {
        injectTimer = null;
        if (!openaiWs || openaiWs.readyState !== WebSocket.OPEN) return;
        const now = Date.now();
        const quiet = !callerSpeaking && now - lastCallerSpeechEnd >= CALLER_SILENCE_MS && now - lastBotSpeechEnd >= BOT_GAP_MS;
        if (!quiet && now - begin < MAX_WAIT_MS) {
          injectTimer = setTimeout(attempt, POLL_MS);
          return;
        }
        openaiWs.send(JSON.stringify({ type: 'response.cancel' }));
        openaiWs.send(JSON.stringify({
          type: 'conversation.item.create',
          item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `[SAY] "${text}"` }] },
        }));
        openaiWs.send(JSON.stringify({ type: 'response.create' }));
      };
      attempt();
    };

    const teardown = () => {
      clearTimeout(startTimer);
      if (injectTimer) clearTimeout(injectTimer);
      if (sessionTimer) clearTimeout(sessionTimer);
      if (flow) { flow.dispose(); active.delete(flow); }
      if (openaiWs && (openaiWs.readyState === WebSocket.OPEN || openaiWs.readyState === WebSocket.CONNECTING)) openaiWs.close();
    };

    const onTwilioMessage = (data: Buffer) => {
      let msg: any;
      try { msg = JSON.parse(data.toString()); } catch { return; }

      if (msg.event === 'start') {
        if (flow) return;
        // Shutdown began after this socket opened: refuse it now so Twilio's fallback <Dial> rings her,
        // instead of starting a check the force-kill would cut (FAIL-OPEN-REVIEW-2 m1).
        if (closing) { twilioWs.close(); return; }
        const p = takePendingStream(msg.start?.customParameters?.token, msg.start?.callSid);
        const recipient = p ? getRecipient(deps.db, p.recipientId) : null;
        if (!p || !recipient) {
          console.warn('Media stream refused: missing or wrong token');
          twilioWs.close();
          return;
        }
        clearTimeout(startTimer);
        uncount();
        streamSid = msg.start.streamSid;
        const current: CallFlow = new CallFlow({
          db: deps.db, config: deps.config, recipient, control: deps.control,
          screen: deps.screen, alert: deps.alert, say,
          dropStream: () => twilioWs.close(),
          onScreeningStarted: () => {
            if (openaiWs?.readyState === WebSocket.OPEN) openaiWs.send(JSON.stringify(stopAutoResponses(deps.config)));
          },
        }, p.callSid, p.callerNumber);
        flow = current;

        // Too many calls being screened at once (overall or for this person): ring her with the
        // caution and no voice session, logged as held with one alert (security review 2 M3).
        const forPerson = [...active].filter(f => f.recipientId === recipient.id).length;
        if (activeCallCount() >= deps.config.maxScreenings || forPerson >= deps.config.maxScreeningsPerPerson) {
          console.warn(`[${current.callSid}] too many calls being checked at once (${activeCallCount()} in all, ${forPerson} for this person); putting it through with a caution`);
          void current.finish(failOpen('busy', 'Too many calls were being checked at once, so this call was put through with a caution.'));
          return;
        }
        active.add(current);
        current.start();

        // A voice session that never gets configured (handshake hangs, session.update rejected, out of
        // credit) must not leave the caller in silence: fail open (FAIL-OPEN-REVIEW B2).
        let sessionReady = false;
        sessionTimer = setTimeout(() => { if (!sessionReady) current.onVoiceFailure('the voice session did not start'); }, SESSION_READY_MS);
        const ows = new WebSocket(realtimeUrl(deps.config), { headers: realtimeHeaders(deps.config), handshakeTimeout: SESSION_READY_MS });
        openaiWs = ows;
        ows.on('open', () => {
          ows.send(JSON.stringify(sessionUpdate(deps.config, receptionistInstructions())));
        });
        ows.on('message', (raw: Buffer) => {
          let event: any;
          try { event = JSON.parse(raw.toString()); } catch { return; }
          const e = normalizeEvent(event);
          switch (e.kind) {
            case 'session_ready':
              if (!sessionReady) {
                sessionReady = true;
                if (sessionTimer) clearTimeout(sessionTimer);
                // The disclosure was already said by Twilio; the assistant starts with the first question.
                ows.send(JSON.stringify({ type: 'response.create' }));
              }
              break;
            case 'transcription_failed':
              // GuardLine cannot hear the caller: never judge a call it could not hear (FAIL-OPEN-REVIEW M6).
              current.onVoiceFailure(`caller speech could not be transcribed (${e.message})`);
              break;
            case 'audio':
              if (twilioWs.readyState === WebSocket.OPEN) twilioWs.send(JSON.stringify({ event: 'media', streamSid, media: { payload: e.delta } }));
              break;
            case 'speech_started':
              callerSpeaking = true;
              // Barge-in: stop playing the assistant's audio when the caller talks.
              if (twilioWs.readyState === WebSocket.OPEN) twilioWs.send(JSON.stringify({ event: 'clear', streamSid }));
              break;
            case 'speech_stopped':
              callerSpeaking = false;
              lastCallerSpeechEnd = Date.now();
              break;
            case 'caller_said':
              callerSpeaking = false;
              current.onCallerTurn(e.text);
              break;
            case 'assistant_said':
              lastBotSpeechEnd = Date.now();
              current.onReceptionistTurn(e.text);
              break;
            case 'response_done':
              // A reply the voice model could not give (out of credit, server error) leaves the caller in
              // silence: fail open (FAIL-OPEN-REVIEW-2 M1).
              if (e.status === 'failed') current.onVoiceFailure(`the voice model could not answer (${e.message || 'failed'})`);
              break;
            case 'error':
              console.error(`[${current.callSid}] realtime error: ${e.message}`);
              // Before the session is set up, an error means there will be no voice: fail open. Later,
              // only the known harmless races are ignored (cancelling a reply that already ended, or
              // asking for a reply while one is running); any other error fails open (FAIL-OPEN-REVIEW-2 M1).
              if (!sessionReady) current.onVoiceFailure(`realtime error before the session started: ${e.message}`);
              else if (!HARMLESS_REALTIME_ERRORS.test(`${e.code} ${e.message}`)) current.onVoiceFailure(`realtime error: ${e.message}`);
              break;
          }
        });
        ows.on('error', (err) => current.onVoiceFailure(err.message));
        ows.on('close', () => current.onVoiceFailure('realtime socket closed'));
        return;
      }

      if (msg.event === 'media') {
        if (openaiWs?.readyState === WebSocket.OPEN && typeof msg.media?.payload === 'string') {
          openaiWs.send(JSON.stringify({ type: 'input_audio_buffer.append', audio: msg.media.payload }));
        }
        return;
      }

      if (msg.event === 'stop') {
        // Twilio stops the stream when the caller hangs up or when we redirect the call.
        stopSeen = true;
        flow?.onCallerHangup();
        teardown();
      }
    };
    // An error here (a database error on start, say) must not crash the process and drop every call:
    // this one call fails open, the others carry on (FAIL-OPEN-REVIEW-2 m2).
    twilioWs.on('message', (data: Buffer) => {
      try { onTwilioMessage(data); } catch (err) {
        console.error('Media stream error; failing this call open:', err instanceof Error ? err.message : err);
        if (flow) flow.onVoiceFailure('internal error');
        else twilioWs.close(); // Twilio then runs the fallback <Dial> to her
      }
    });

    twilioWs.on('close', () => {
      uncount();
      // Closed with no 'stop': the connection dropped, not the caller. Twilio goes on to the fallback
      // <Dial>; put the call through with the caution ourselves and record that (FAIL-OPEN-REVIEW M3).
      if (!stopSeen) flow?.onVoiceFailure('the media stream dropped');
      teardown();
    });
    twilioWs.on('error', (err) => console.error('Twilio WebSocket error:', err.message));
  });

  return wss;
}
