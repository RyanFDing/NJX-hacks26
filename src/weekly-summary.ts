import type Database from 'better-sqlite3';
import type { RecipientRow } from './types.js';
import { listRecipients, getSummary, updateRecipient } from './db.js';
import { buildSummary, type AlertMessage } from './alerts.js';

const WEEK_MS = 7 * 86400e3;

function isEvening(now: number, timeZone: string): boolean {
  try {
    const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(new Date(now)));
    return hour >= 17 && hour < 21;
  } catch { return true; }
}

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
    // 30 minutes of slack so sweep jitter never costs an evening (CODE-REVIEW-3 M1).
    if (!Number.isFinite(since) || now - since < WEEK_MS - 30 * 60e3) continue;
    // In the family's evening (5 to 9 PM their time), not at whatever hour it went live
    // (PSYCH-SETUP-WALK m7). After an extra day it goes anyway.
    if (r.time_zone && now - since < WEEK_MS + 86400e3 && !isEvening(now, r.time_zone)) continue;
    // Count every call since the last summary (or going live), not just the last 7 days: the
    // evening hold can make the gap longer than a week (CODE-REVIEW-3 M1).
    const { week } = getSummary(db, r.id, now, r.visibility === 'all', new Date(since).toISOString());
    // Marked sent only once ntfy took it; a failed send is tried again at the next hourly sweep.
    if (!(await send(r, buildSummary(r, week)))) continue;
    updateRecipient(db, r.id, { last_summary_at: new Date(now).toISOString() });
    sent++;
  }
  return sent;
}
