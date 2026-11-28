// The media-stream bridge: Twilio audio <-> OpenAI Realtime, with a CallFlow deciding the call.

import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import type Database from 'better-sqlite3';
import type { Config } from './config.js';
import type { CallControl } from './call-control.js';
import type { ScreenInput } from './screener.js';
import type { ScreeningDecision, RecipientRow } from './types.js';
import type { AlertKind } from './alerts.js';
import { CallFlow } from './call-flow.js';
import { takePendingStream } from './pending.js';
import { getRecipient } from './db.js';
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

const active = new Set<CallFlow>();
export function activeCallCount(): number {
  return active.size;
}

export function setupWebSocketServer(server: Server, deps: BridgeDeps): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/media-stream', maxPayload: 64 * 1024 });
  // Sockets that have not yet sent a valid start: capped, and closed after 5 s (security review L3).
  let unstarted = 0;
  const MAX_UNSTARTED = 20;

  wss.on('connection', (twilioWs: WebSocket) => {
    if (unstarted >= MAX_UNSTARTED) {
      twilioWs.close();
      return;
    }
    unstarted++;
    let counted = true;
    const uncount = () => { if (counted) { counted = false; unstarted--; } };
    let flow: CallFlow | null = null;
    let openaiWs: WebSocket | null = null;
    let streamSid = '';
    let callerSpeaking = false;
    let lastCallerSpeechEnd = 0;
    let lastBotSpeechEnd = 0;
    let injectTimer: ReturnType<typeof setTimeout> | null = null;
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
      if (flow) { flow.dispose(); active.delete(flow); }
      if (openaiWs && (openaiWs.readyState === WebSocket.OPEN || openaiWs.readyState === WebSocket.CONNECTING)) openaiWs.close();
    };

    twilioWs.on('message', (data: Buffer) => {
      let msg: any;
      try { msg = JSON.parse(data.toString()); } catch { return; }

      if (msg.event === 'start') {
        if (flow) return;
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
        active.add(current);
        current.start();

        const ows = new WebSocket(realtimeUrl(deps.config), { headers: realtimeHeaders(deps.config) });
        openaiWs = ows;
        ows.on('open', () => {
          ows.send(JSON.stringify(sessionUpdate(deps.config, receptionistInstructions())));
          // The disclosure was already said by Twilio; the assistant starts with the first question.
          ows.send(JSON.stringify({ type: 'response.create' }));
        });
        ows.on('message', (raw: Buffer) => {
          let event: any;
          try { event = JSON.parse(raw.toString()); } catch { return; }
          const e = normalizeEvent(event);
          switch (e.kind) {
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
            case 'error':
              console.error(`[${current.callSid}] realtime error: ${e.message}`);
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
        flow?.onCallerHangup();
        teardown();
      }
    });

    twilioWs.on('close', () => {
      uncount();
      flow?.onCallerHangup();
      teardown();
    });
    twilioWs.on('error', (err) => console.error('Twilio WebSocket error:', err.message));
  });

  return wss;
}
