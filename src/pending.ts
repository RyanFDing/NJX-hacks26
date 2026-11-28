// One-time tokens linking an incoming-call webhook to the media stream that follows it.
// The token travels in the TwiML <Parameter>, so a stranger cannot open a stream (AUDIT S3)
// and the stream cannot claim a different caller or person.
// shortcut: in memory, so a restart between the webhook and the stream (about one second)
// drops that call to the fail-open <Dial>; fine on one machine.

import crypto from 'crypto';

export interface PendingStream {
  callSid: string;
  recipientId: string;
  callerNumber: string;
  expires: number;
}

const pending = new Map<string, PendingStream>();
const TTL_MS = 2 * 60_000;

export function registerPendingStream(p: Omit<PendingStream, 'expires'>, now = Date.now()): string {
  for (const [k, v] of pending) if (v.expires < now) pending.delete(k);
  const token = crypto.randomBytes(24).toString('base64url');
  pending.set(token, { ...p, expires: now + TTL_MS });
  return token;
}

/** Returns and forgets the stream for this token, if it exists, is fresh and matches the call. */
export function takePendingStream(token: unknown, callSid: unknown, now = Date.now()): PendingStream | null {
  if (typeof token !== 'string') return null;
  const p = pending.get(token);
  if (!p) return null;
  pending.delete(token);
  if (p.expires < now || p.callSid !== callSid) return null;
  return p;
}
