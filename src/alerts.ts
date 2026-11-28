// Push alerts through ntfy. Texts never contain a name, a number, a transcript or the
// screener's reasoning, because a ntfy.sh topic can be read by anyone who knows its name
// (docs/SPEC.md "Alerts"). Wording was reviewed by the psychologist (PSYCH-SPEC-AUDIT M5).

import type { RecipientRow, Outcome } from './types.js';

export type AlertKind = Outcome | 'voicemail' | 'test' | 'declined' | 'service_down';

export interface AlertMessage {
  title: string;
  body: string;
  priority: 'high' | 'low' | 'default';
  tags: string;
}

/** The push for an event, or null when this event does not push for this person. */
export function buildAlert(kind: AlertKind, r: Pick<RecipientRow, 'label' | 'alert_forwarded'>): AlertMessage | null {
  const who = (r.label || 'them').trim();
  switch (kind) {
    case 'held':
      return { title: 'GuardLine: call with a caution', body: `GuardLine put a call through to ${who} with a caution. If ${who} is on the phone now, call. Open to see.`, priority: 'high', tags: 'warning' };
    case 'voicemail':
      return { title: 'GuardLine: message left', body: `GuardLine stopped a call to ${who} and the caller left a message. Open to listen.`, priority: 'high', tags: 'speech_balloon' };
    case 'blocked':
      return { title: 'GuardLine: call stopped', body: `GuardLine stopped a call to ${who}. Open to see.`, priority: 'low', tags: 'shield' };
    case 'hung_up':
      return { title: 'GuardLine: caller hung up', body: `A caller to ${who} hung up on GuardLine before it could decide. Open to see.`, priority: 'low', tags: 'telephone_receiver' };
    case 'forwarded':
      return r.alert_forwarded ? { title: 'GuardLine: call put through', body: `GuardLine put a call through to ${who}.`, priority: 'default', tags: 'telephone' } : null;
    case 'declined':
      return { title: 'GuardLine: turned off', body: `${who} pressed 2 to say no. GuardLine has stopped and ${who}'s calls ring through as before. Please talk with ${who}. Open to see.`, priority: 'high', tags: 'no_entry' };
    case 'service_down':
      return { title: 'GuardLine: screening is not working', body: `GuardLine could not check the last few calls to ${who}. Those calls still ring through, with a caution. Most often the OpenAI account is out of credit. Open to see.`, priority: 'high', tags: 'wrench' };
    case 'test':
      return { title: 'GuardLine: test', body: 'This is a test from GuardLine. Real alerts look like this.', priority: 'high', tags: 'warning' };
    case 'whitelisted':
    default:
      return null;
  }
}

export interface AlertTarget {
  ntfy_server: string;
  ntfy_topic: string;
  ntfy_token: string | null;
}

/**
 * Send a push. Never throws: an alert failure must not affect the call. Returns whether ntfy accepted it.
 * `clickUrl` should be the dashboard link (no personal data in it).
 */
export async function sendAlert(target: AlertTarget, msg: AlertMessage, clickUrl?: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const headers: Record<string, string> = {
    Title: msg.title,
    Priority: msg.priority,
    Tags: msg.tags,
    'Content-Type': 'text/plain',
  };
  if (clickUrl) headers.Click = clickUrl;
  if (target.ntfy_token) headers.Authorization = `Bearer ${target.ntfy_token}`;
  try {
    const base = (target.ntfy_server || 'https://ntfy.sh').replace(/\/+$/, '');
    const response = await fetchImpl(`${base}/${encodeURIComponent(target.ntfy_topic)}`, {
      method: 'POST',
      headers,
      body: msg.body,
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      console.error(`ntfy alert failed: ${response.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Failed to send ntfy alert:', err instanceof Error ? err.message : err);
    return false;
  }
}
