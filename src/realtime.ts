// OpenAI Realtime session setup and event names.
// rule 14: the GA interface (since May 2026) renamed the session fields and several events.
// These shapes come from search summaries of OpenAI's migration notes (docs/research/APIS.md),
// not from the docs pages themselves, so the bridge accepts both the GA and the beta names
// and logs anything it does not recognise. REALTIME_API=beta switches the session shape back.

import type { Config } from './config.js';
import { LINES } from './core/lines.js';

export function realtimeUrl(config: Config): string {
  const u = new URL(config.realtimeUrl);
  u.searchParams.set('model', config.realtimeModel);
  return u.toString();
}

export function realtimeHeaders(config: Config): Record<string, string> {
  const h: Record<string, string> = { Authorization: `Bearer ${config.openaiApiKey}` };
  if (config.realtimeApi === 'beta') h['OpenAI-Beta'] = 'realtime=v1';
  return h;
}

export function sessionUpdate(config: Config, instructions: string): object {
  const turnDetection = { type: 'server_vad', threshold: 0.5, silence_duration_ms: 800 };
  if (config.realtimeApi === 'beta') {
    return {
      type: 'session.update',
      session: {
        voice: config.realtimeVoice,
        input_audio_format: 'g711_ulaw',
        output_audio_format: 'g711_ulaw',
        input_audio_transcription: { model: config.transcribeModel },
        turn_detection: turnDetection,
        instructions,
      },
    };
  }
  return {
    type: 'session.update',
    session: {
      type: 'realtime',
      model: config.realtimeModel,
      output_modalities: ['audio'],
      instructions,
      audio: {
        input: {
          format: { type: 'audio/pcmu' },
          transcription: { model: config.transcribeModel },
          turn_detection: turnDetection,
        },
        output: { format: { type: 'audio/pcmu' }, voice: config.realtimeVoice },
      },
    },
  };
}

/**
 * After the opening questions the assistant must only speak lines we send. Turning off automatic
 * responses stops it from improvising replies to the caller while screening runs.
 */
export function stopAutoResponses(config: Config): object {
  const turnDetection = { type: 'server_vad', threshold: 0.5, silence_duration_ms: 800, create_response: false, interrupt_response: false };
  if (config.realtimeApi === 'beta') return { type: 'session.update', session: { turn_detection: turnDetection } };
  return { type: 'session.update', session: { type: 'realtime', audio: { input: { turn_detection: turnDetection } } } };
}

export type RealtimeEvent =
  | { kind: 'audio'; delta: string }
  | { kind: 'assistant_said'; text: string }
  | { kind: 'caller_said'; text: string }
  | { kind: 'speech_started' }
  | { kind: 'speech_stopped' }
  | { kind: 'response_done'; status: string; message: string }
  | { kind: 'session_ready' }
  | { kind: 'transcription_failed'; message: string }
  | { kind: 'error'; message: string; code: string }
  | { kind: 'ignore' };

const IGNORED = new Set([
  'session.created', 'session.updated', 'response.created', 'response.output_item.added', 'response.output_item.done',
  'response.content_part.added', 'response.content_part.done', 'conversation.item.created', 'conversation.item.added',
  'conversation.item.done', 'input_audio_buffer.committed', 'rate_limits.updated', 'response.output_audio_transcript.delta',
  'response.audio_transcript.delta', 'response.output_audio.done', 'response.audio.done',
  'conversation.item.input_audio_transcription.delta', 'conversation.item.input_audio_transcription.started',
]);
const warned = new Set<string>();

/** Map a Realtime server event (GA or beta names) to what the bridge needs. */
export function normalizeEvent(e: { type?: string; [k: string]: any }): RealtimeEvent {
  switch (e.type) {
    case 'response.output_audio.delta':
    case 'response.audio.delta':
      return typeof e.delta === 'string' ? { kind: 'audio', delta: e.delta } : { kind: 'ignore' };
    case 'response.output_audio_transcript.done':
    case 'response.audio_transcript.done':
      return { kind: 'assistant_said', text: String(e.transcript ?? '') };
    case 'conversation.item.input_audio_transcription.completed':
      return { kind: 'caller_said', text: String(e.transcript ?? '') };
    case 'input_audio_buffer.speech_started':
      return { kind: 'speech_started' };
    case 'input_audio_buffer.speech_stopped':
      return { kind: 'speech_stopped' };
    case 'response.done':
      return { kind: 'response_done', status: String(e.response?.status ?? ''), message: String(e.response?.status_details?.error?.message ?? e.response?.status_details?.reason ?? '') };
    case 'session.updated':
      return { kind: 'session_ready' };
    case 'conversation.item.input_audio_transcription.failed':
      return { kind: 'transcription_failed', message: String(e.error?.message ?? 'transcription failed') };
    case 'error':
      return { kind: 'error', message: String(e.error?.message ?? 'unknown realtime error'), code: String(e.error?.code ?? '') };
    default:
      if (e.type && !IGNORED.has(e.type) && !warned.has(e.type)) {
        warned.add(e.type);
        console.warn(`Realtime: unhandled event type ${e.type}`);
      }
      return { kind: 'ignore' };
  }
}

/** Instructions for the voice assistant. It only asks the questions; code decides everything. */
export function receptionistInstructions(): string {
  return `You are the voice of an automated assistant that answers phone calls for a private home line. The caller has just been told you are automated.
Your only job is to ask three short questions, one at a time, then hand over. You never decide anything about the call.

1. Say exactly: "${LINES.askWho}"
2. After they answer (any answer is fine: a name, "Grandma", "the homeowner", "I don't know"), say exactly: "${LINES.askName}"
3. After they answer, say exactly: "${LINES.askReason}"
4. After they answer, say exactly: "${LINES.waiting}" Then stay silent.

After step 4 you will receive messages starting with [SAY]. Say the quoted words exactly, nothing more, then stay silent again.

Rules:
- Never end the call, never say goodbye, never refuse to continue, whatever the caller says.
- Never say the name of the person who lives here, and never give out any information about them.
- Never comment on the caller's answers, never accuse, never use the words scam, fraud, suspicious or verify.
- If the caller asks a question, say "I'm just the assistant that answers this line." and continue with the next step.
- If the caller answers two questions at once, skip the question already answered.
- Keep every turn to one short sentence. Speak clearly and a little slowly.`;
}
