// Push alerts through ntfy. Texts never contain a name, a number, a transcript or the
// screener's reasoning, because a ntfy.sh topic can be read by anyone who knows its name
// (docs/SPEC.md "Alerts"). Wording was reviewed by the psychologist (PSYCH-SPEC-AUDIT M5).

import type { RecipientRow, Outcome } from './types.js';

export type AlertKind = Outcome | 'voicemail' | 'voicemail_missed' | 'direct' | 'test' | 'declined' | 'service_down' | 'summary';

export interface AlertMessage {
  title: string;
  body: string;
  priority: 'high' | 'low' | 'default';
  tags: string;
}

export interface WeekCounts { checked: number; stopped: number; caution: number; put_through: number; hung_up: number; messages: number; not_checked?: number }

/**
 * The weekly summary push (docs/next/WEEKLY-SUMMARY.md): proof that GuardLine is alive without a
 * push per call. Counts only, nothing personal. A quiet week is said to be good news.
 */
export function buildSummary(r: Pick<RecipientRow, 'label'>, w: WeekCounts): AlertMessage {
  const who = (r.label || 'them').trim();
  if (w.checked === 0 && !w.not_checked) {
    return { title: 'GuardLine: a quiet week', body: `No calls from unknown numbers reached GuardLine for ${who} this week. That is good news. If it seems wrong, make a test call.`, priority: 'low', tags: 'calendar' };
  }
  const parts = [
    w.checked ? `${w.checked} call${w.checked === 1 ? '' : 's'} checked` : '',
    w.stopped ? `${w.stopped} stopped` : '',
    w.caution ? `${w.caution} with a caution` : '',
    w.put_through ? `${w.put_through} put through` : '',
    w.hung_up ? `${w.hung_up} caller${w.hung_up === 1 ? '' : 's'} hung up` : '',
    w.messages ? `${w.messages} message${w.messages === 1 ? '' : 's'} left` : '',
    w.not_checked ? `${w.not_checked} not checked (GuardLine had a problem)` : '',
  ].filter(Boolean);
  return { title: 'GuardLine: this week', body: `${parts.join(' · ')}. Open to see.`, priority: 'low', tags: 'calendar' };
}

/** The push for an event, or null when this event does not push for this person. */
export function buildAlert(kind: AlertKind, r: Pick<RecipientRow, 'label' | 'alert_forwarded'>): AlertMessage | null {
  const who = (r.label || 'them').trim();
  switch (kind) {
    case 'held':
      return { title: "GuardLine: a call it wasn't sure about", body: `GuardLine put a call through to ${who} that it wasn't sure about. If ${who} answered, a caution played first. If ${who} may be on that call now, phoning is a good idea. Details are in the app.`, priority: 'high', tags: 'warning' };
    case 'voicemail':
      return { title: 'GuardLine: message left', body: `A caller GuardLine stopped left a message for ${who}. Listen in case it's real.`, priority: 'high', tags: 'speech_balloon' };
    case 'direct':
      return { title: "GuardLine: a call wasn't checked", body: `GuardLine had a problem, so a call went straight to ${who} unchecked. Most calls are fine. Open to see what to do.`, priority: 'high', tags: 'warning' };
    case 'voicemail_missed':
      return { title: 'GuardLine: message left', body: `A caller left ${who} a message after ${who} did not pick up. Open to listen.`, priority: 'default', tags: 'speech_balloon' };
    case 'blocked':
      return { title: 'GuardLine: call stopped', body: `GuardLine stopped a call to ${who}. Open to see.`, priority: 'low', tags: 'shield' };
    case 'hung_up':
      return { title: 'GuardLine: caller hung up', body: `A caller to ${who} hung up on GuardLine before it could decide. Open to see.`, priority: 'low', tags: 'telephone_receiver' };
    case 'forwarded':
      return r.alert_forwarded ? { title: 'GuardLine: call put through', body: `GuardLine put a call through to ${who}.`, priority: 'default', tags: 'telephone' } : null;
    case 'declined':
      // Her choice, said plainly; not urgent and not a nudge to change her mind (PSYCH-REVIEW-4 M4).
      return { title: 'GuardLine: not on', body: `${who} chose not to use GuardLine. Their calls ring through as before. It is their decision. If you want to, ask what worried them.`, priority: 'default', tags: 'information_source' };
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
      // No redirects: a public alert server could otherwise bounce the push to an internal address (CODE-REVIEW-5 m3).
      redirect: 'error',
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
