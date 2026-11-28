import type Database from 'better-sqlite3';
import type { CallControl } from './call-control.js';
import { sweepRetention, queueRecordingDelete, pendingRecordingDeletes, clearRecordingDelete } from './db.js';

/** Delete calls past each person's retention, and their voice messages in Twilio. */
export async function runRetention(db: Database.Database, control: CallControl, now = Date.now()): Promise<{ deleted: number; recordings: number }> {
  const { deleted, recordingSids } = sweepRetention(db, now);
  for (const sid of recordingSids) queueRecordingDelete(db, sid);
  let recordings = 0;
  // Includes earlier failures (from delete-all or a past sweep): retried until Twilio confirms.
  for (const sid of pendingRecordingDeletes(db)) {
    try { await control.deleteRecording(sid); clearRecordingDelete(db, sid); recordings++; } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 404) { clearRecordingDelete(db, sid); continue; }
      console.error(`Retention: could not delete recording ${sid}, will retry:`, err instanceof Error ? err.message : err);
    }
  }
  if (deleted) console.log(`Retention: deleted ${deleted} old calls and ${recordings} voice messages`);
  return { deleted, recordings };
}
