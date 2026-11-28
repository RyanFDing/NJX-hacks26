import type Database from 'better-sqlite3';
import type { CallControl } from './call-control.js';
import { sweepRetention } from './db.js';

/** Delete calls past each person's retention, and their voice messages in Twilio. */
export async function runRetention(db: Database.Database, control: CallControl, now = Date.now()): Promise<{ deleted: number; recordings: number }> {
  const { deleted, recordingSids } = sweepRetention(db, now);
  let recordings = 0;
  for (const sid of recordingSids) {
    try { await control.deleteRecording(sid); recordings++; } catch (err) {
      console.error(`Retention: could not delete recording ${sid}:`, err instanceof Error ? err.message : err);
    }
  }
  if (deleted) console.log(`Retention: deleted ${deleted} old calls and ${recordings} voice messages`);
  return { deleted, recordings };
}
