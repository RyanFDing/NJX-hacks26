import OpenAI from 'openai';
import type { TranscriptEntry, ScreeningDecision } from './types.js';
import { buildScreeningPrompt, formatTranscript, parseDecision } from './core/prompt.js';
import { SCREENER_TIMEOUT_MS } from './core/decision.js';
import type { RuleHit } from './core/rules.js';

export { buildScreeningPrompt } from './core/prompt.js';

export interface ScreenInput {
  transcript: TranscriptEntry[];
  callerNumber: string;
  recipientName: string;
  iteration: number;
  facts: string[];
  ruleHits: RuleHit[];
}

export interface ScreenerOptions {
  apiKey: string;
  baseURL?: string;
  model?: string;
  timeoutMs?: number;
}

const clients = new Map<string, OpenAI>();
function client(o: ScreenerOptions): OpenAI {
  const k = `${o.baseURL}|${o.apiKey}`;
  let c = clients.get(k);
  if (!c) {
    c = new OpenAI({ apiKey: o.apiKey, baseURL: o.baseURL, maxRetries: 0 });
    clients.set(k, c);
  }
  return c;
}

/** Transcribe a voice message (MP3) so family members who cannot listen can read it. */
export async function transcribeAudio(mp3: ArrayBuffer, o: ScreenerOptions & { model: string }): Promise<string> {
  const file = new File([mp3], 'message.mp3', { type: 'audio/mpeg' });
  const r = await client(o).audio.transcriptions.create({ file, model: o.model }, { timeout: 30_000 });
  return typeof r === 'string' ? r : (r as { text?: string }).text ?? '';
}

/**
 * Ask the screening model for a decision. Throws on any failure (network, timeout, unusable
 * answer) so the caller can fail open; it never invents a decision.
 */
export async function screenCall(input: ScreenInput, o: ScreenerOptions): Promise<ScreeningDecision> {
  const model = o.model || 'gpt-4o-mini';
  const response = await client(o).chat.completions.create(
    {
      model,
      max_completion_tokens: 600,
      messages: [
        { role: 'system', content: buildScreeningPrompt(input.recipientName, input.facts) },
        { role: 'user', content: formatTranscript(input.transcript, input.callerNumber, input.iteration, input.ruleHits) },
      ],
      // shortcut: newer reasoning models reject a non-default temperature, so it is only set for
      // the gpt-4 family; make it an env setting if another provider needs it.
      ...(model.startsWith('gpt-4') ? { temperature: 0.2 } : {}),
    },
    { timeout: o.timeoutMs ?? SCREENER_TIMEOUT_MS },
  );
  const text = response.choices[0]?.message?.content;
  if (!text) throw new Error('empty screener answer');
  return parseDecision(text, input.iteration);
}
