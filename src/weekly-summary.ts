import type Database from 'better-sqlite3';
import type { RecipientRow } from './types.js';
import { listRecipients, getSummary, updateRecipient } from './db.js';
import { buildSummary, type AlertMessage } from './alerts.js';

const WEEK_MS = 7 * 86400e3;

/**
 * Called from the hourly sweep: sends each live person's family one summary push a week,
 * counted from when the person went live. Returns how many were sent.
 */
export async function sendWeeklySummaries(
  db: Database.Database,
  send: (r: RecipientRow, msg: AlertMessage) => Promise<boolean>,
  now = Date.now(),
): Promise<number> {
  let sent = 0;
  for (const r of listRecipients(db)) {
    if (!r.weekly_summary || !r.live_at || r.declined_at) continue;
    // Count from going live again after a pause, so a week GuardLine was off is never called quiet.
    const since = Math.max(Date.parse(r.last_summary_at ?? r.live_at), Date.parse(r.live_at));
    if (!Number.isFinite(since) || now - since < WEEK_MS) continue;
    const { week } = getSummary(db, r.id, now, r.visibility === 'all');
    // Marked sent only once ntfy took it; a failed send is tried again at the next hourly sweep.
    if (!(await send(r, buildSummary(r, week)))) continue;
    updateRecipient(db, r.id, { last_summary_at: new Date(now).toISOString() });
    sent++;
  }
  return sent;
}
