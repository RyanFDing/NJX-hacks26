// TwiML builders. Every value is XML-escaped: caller numbers come from the phone network
// and must never be able to inject verbs (AUDIT S5).

import { LINES, WHISPER, SETUP_CALL } from './core/lines.js';

const VOICE = 'Polly.Joanna';

export function xmlEscape(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function doc(body: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n${body}\n</Response>`;
}

const say = (text: string) => `  <Say voice="${VOICE}">${xmlEscape(text)}</Say>`;

export interface DialOptions {
  to: string;
  /** Show this number to her (her GuardLine number, saved as "GuardLine call"). Omit to pass the caller's own ID. */
  callerId?: string;
  /** URL played only to her before the call joins (whisper). */
  whisperUrl?: string;
  /** Where Twilio reports how the dial ended (offers a voice message on no answer). */
  actionUrl?: string;
  timeoutSeconds?: number;
}

export function dialVerb(o: DialOptions): string {
  const attrs = [
    o.callerId ? `callerId="${xmlEscape(o.callerId)}"` : '',
    o.actionUrl ? `action="${xmlEscape(o.actionUrl)}" method="POST"` : '',
    `timeout="${o.timeoutSeconds ?? 18}"`,
  ].filter(Boolean).join(' ');
  const number = o.whisperUrl
    ? `<Number url="${xmlEscape(o.whisperUrl)}" method="POST">${xmlEscape(o.to)}</Number>`
    : `<Number>${xmlEscape(o.to)}</Number>`;
  return `  <Dial ${attrs}>${number}</Dial>`;
}

/** Saved number: ring her straight through with the caller's own caller ID. */
export function forwardCall(o: DialOptions, line?: string): string {
  return doc([line ? say(line) : '', dialVerb(o)].filter(Boolean).join('\n'));
}

/**
 * Unknown caller: say the disclosure, stream to the voice assistant, and if the stream ends
 * without the server taking over the call (crash, dropped socket), dial her: fail open.
 */
export function startScreening(o: { wsUrl: string; token: string; fallbackDial: DialOptions }): string {
  return doc([
    say(LINES.disclosure),
    `  <Connect>\n    <Stream url="${xmlEscape(o.wsUrl)}">\n      <Parameter name="token" value="${xmlEscape(o.token)}" />\n    </Stream>\n  </Connect>`,
    dialVerb(o.fallbackDial),
  ].join('\n'));
}

/** Stopped call: say the line and record a short message for the family. */
export function blockWithVoicemail(o: { line?: string; actionUrl: string; recordingCallbackUrl: string }): string {
  return doc([
    say(o.line ?? LINES.block),
    `  <Record maxLength="60" playBeep="true" timeout="5" action="${xmlEscape(o.actionUrl)}" method="POST" recordingStatusCallback="${xmlEscape(o.recordingCallbackUrl)}" recordingStatusCallbackMethod="POST" />`,
    say(LINES.voicemailThanks),
    '  <Hangup/>',
  ].join('\n'));
}

export function sayAndHangup(text: string): string {
  return doc(`${say(text)}\n  <Hangup/>`);
}

export function hangup(): string {
  return doc('  <Hangup/>');
}

export type WhisperKind = 'forwarded' | 'held' | 'emergency';

/** Whisper played only to her. With `consentUrl`, also asks for her consent (no key press still connects). */

export function whisper(o: { kind: WhisperKind; familyName: string; consentUrl?: string }): string {
  const line = o.kind === 'held' ? WHISPER.held(o.familyName) : o.kind === 'emergency' ? WHISPER.emergency(o.familyName) : WHISPER.forwarded;
  if (!o.consentUrl) return doc(say(line));
  return doc([
    say(line),
    `  <Gather numDigits="1" timeout="6" action="${xmlEscape(o.consentUrl)}" method="POST">`,
    `  ${say(WHISPER.consent(o.familyName))}`,
    '  </Gather>',
  ].join('\n'));
}

export function consentAnswer(o: { answer: 'yes' | 'no' | 'repeat'; familyName: string; consentUrl: string }): string {
  if (o.answer === 'yes') return doc(say(WHISPER.consentYes));
  if (o.answer === 'no') return doc(say(WHISPER.consentNo(o.familyName)));
  return doc([
    `  <Gather numDigits="1" timeout="6" action="${xmlEscape(o.consentUrl)}" method="POST">`,
    `  ${say(WHISPER.consent(o.familyName))}`,
    '  </Gather>',
  ].join('\n'));
}

/** The setup call: one question, spoken slowly with pauses, a key press, then goodbye. */
export function setupCall(o: { sentences: string[]; actionUrl: string; noKey: string }): string {
  const body = o.sentences.map(s => `  ${say(s)}`).join('\n    <Pause length="1"/>\n');
  return doc([
    `  <Pause length="1"/>`,
    `  <Gather numDigits="1" timeout="8" action="${xmlEscape(o.actionUrl)}" method="POST">`,
    body,
    '  </Gather>',
    say(o.noKey),
    '  <Hangup/>',
  ].join('\n'));
}

/** For the Twilio Console fallback (a TwiML Bin): dial her directly if the server is unreachable. */
export function fallbackTwiml(realNumber: string, callerId?: string): string {
  return doc(dialVerb({ to: realNumber, callerId, timeoutSeconds: 18 }));
}

export function empty(): string {
  return doc('');
}
