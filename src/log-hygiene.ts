// Log hygiene: server logs go to the host (fly logs, Azure Log Analytics), where more people can
// read them and they are kept longer than GuardLine's own retention. So no log line may carry a
// phone number, an email address or a long run of call text. The code already logs only call ids,
// outcomes and masked numbers; this is the backstop for text we do not control, such as an error
// message from Twilio ("The 'To' number +1555... is not valid") or a model provider.
import { format } from 'node:util';

// 7 or more digits, optionally with a leading + and the usual separators, not inside a word or id
// (Twilio SIDs are letters and hex, so their digit runs touch letters and are left alone).
// A URL-encoded plus (%2B, as in ?From=%2B1555...) counts as the plus.
// Separators: space, no-break space, ( ) . - /. An underscore does not protect a number (to_1555...).
const PHONE = /(?:(?<![\p{L}\p{N}])\+|%2[Bb]|(?<![\p{L}\p{N}]))\d(?:[ \u00A0().\/-]{0,2}\d){6,}(?![\p{L}\p{N}])/gu;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
// A date, or a date and hour ("2026-11-28 17" from "2026-11-28 17:21:40"), is not a number to hide.
const DATE = /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2})?$/;
/** Longest log line kept. A longer one is most likely a dump of call text or a request body. */
export const MAX_LOG_LINE = 600;

export function redactLogText(text: string): string {
  // Cut first, so a huge line cannot make the patterns below slow (code review G4 minor 5). Cut at
  // a space, so half an email or number is never left behind to escape the patterns.
  const originalLength = text.length;
  if (originalLength > MAX_LOG_LINE + 200) text = text.slice(0, MAX_LOG_LINE + 200).replace(/\S*$/, '');
  let out = text
    .replace(EMAIL, '[email]')
    .replace(PHONE, m => {
      if (DATE.test(m)) return m;
      const digits = m.replace(/\D/g, '');
      return `[number …${digits.slice(-2)}]`;
    });
  if (out.length > MAX_LOG_LINE || originalLength > text.length) {
    out = `${out.slice(0, MAX_LOG_LINE).replace(/\S*$/, '')} … [${Math.max(0, originalLength - MAX_LOG_LINE)} characters cut]`;
  }
  return out;
}

const METHODS = ['log', 'info', 'warn', 'error', 'debug'] as const;

/**
 * Routes every console call through redactLogText. Returns a function that puts the previous
 * console methods back (for tests). Safe to call twice: the second call is a no-op.
 */
export function installLogHygiene(target: Console = console): () => void {
  const marked = target as Console & { __guardlineHygiene?: () => void };
  if (marked.__guardlineHygiene) return marked.__guardlineHygiene;
  const originals = METHODS.map(m => target[m]);
  for (const [i, m] of METHODS.entries()) {
    const orig = originals[i];
    target[m] = (...args: unknown[]) => orig.call(target, redactLogText(format(...args)));
  }
  const restore = () => {
    for (const [i, m] of METHODS.entries()) target[m] = originals[i];
    delete marked.__guardlineHygiene;
  };
  marked.__guardlineHygiene = restore;
  return restore;
}

/**
 * Node prints an uncaught error itself, straight to stderr, past the console methods above. Route it
 * through console.error instead, then exit as Node would (code 1); the host restarts the server, and
 * a call whose media stream drops rings through to her (the <Dial> after <Connect>).
 */
export function logCrash(err: unknown, exit: (code: number) => void = (c) => process.exit(c)): void {
  try { console.error('GuardLine stopped on an unexpected error:', err); } finally { exit(1); }
}

export function installCrashLogging(): void {
  process.on('uncaughtException', (err) => logCrash(err));
}
