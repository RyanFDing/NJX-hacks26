import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { initDb, logCall, deleteRecipientData, purgeDeleted } from '../src/db.js';
import { addMargaret } from './helpers.js';

// Relay review 1100 M1: "deleted" must be true in the database file and in backups made afterwards.
describe('deleting her history', () => {
  it('leaves no copy of a deleted transcript in the file or a later backup', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-del-'));
    const file = path.join(dir, 'x.db');
    const db = new Database(file);
    initDb(db);
    const r = addMargaret(db);
    const marker = 'MARKER-TRANSCRIPT-7f3a';
    for (let i = 0; i < 50; i++) {
      logCall(db, { id: `CA${i}`, recipient_id: r.id, caller_number: '+15559990000', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: 0.1, risk_reasoning: 'x', outcome: 'blocked', transcript: JSON.stringify([{ role: 'caller', text: `${marker} ${i}`, timestamp: new Date().toISOString() }]), created_at: new Date().toISOString() });
    }
    deleteRecipientData(db, r.id);
    purgeDeleted(db);
    const backup = path.join(dir, 'backup.db');
    await db.backup(backup);
    db.close();
    for (const f of [file, backup]) {
      expect(fs.readFileSync(f).includes(Buffer.from(marker))).toBe(false);
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
