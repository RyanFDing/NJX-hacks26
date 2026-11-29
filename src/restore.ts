// Check a GuardLine backup and put it in place of the database. Lives in src/ so the built image
// has it: on a host where you cannot run scripts beside the server (Fly.io, Azure), upload the
// backup next to the database as `<DB_PATH>.restore` and restart; the server swaps it in before it
// opens the database (applyPendingRestore). The CLI is scripts/deploy-restore.ts.
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { initDb } from './db.js';

const HEADER = Buffer.from('SQLite format 3\0', 'latin1');
/** Tables every GuardLine database has (see initDb in src/db.ts). */
const REQUIRED_TABLES = ['recipients', 'calls', 'whitelist', 'security_context', 'meta'];

/** The restore failed AND the old database could not be put back in place. */
export class RestoreIncompleteError extends Error {}

export type VerifyResult =
  | { ok: true; tables: Record<string, number>; schema: string[] }
  | { ok: false; reason: string };

export function verifyBackup(file: string): VerifyResult {
  let fd: number;
  try {
    fd = fs.openSync(file, 'r');
  } catch {
    return { ok: false, reason: `The file "${file}" could not be opened.` };
  }
  try {
    const head = Buffer.alloc(16);
    const n = fs.readSync(fd, head, 0, 16, 0);
    if (n < 16 || !head.equals(HEADER)) return { ok: false, reason: 'This is not a GuardLine backup (it is not a database file).' };
  } finally {
    fs.closeSync(fd);
  }
  let db: Database.Database | undefined;
  // Check a private copy: opening a WAL-mode file, even read-only, leaves -wal and -shm files
  // beside it, and the backup itself must stay exactly as downloaded.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guardline-verify-'));
  try {
    const copy = path.join(dir, 'check.db');
    fs.copyFileSync(file, copy);
    db = new Database(copy, { readonly: true });
    const check = db.pragma('integrity_check') as { integrity_check: string }[];
    if (check.length !== 1 || check[0].integrity_check !== 'ok') {
      return { ok: false, reason: 'The backup file is damaged (the database check failed).' };
    }
    const names = (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map(r => r.name);
    const missing = REQUIRED_TABLES.filter(t => !names.includes(t));
    if (missing.length) return { ok: false, reason: `This does not look like a GuardLine backup (missing: ${missing.join(', ')}).` };
    const tables: Record<string, number> = {};
    for (const t of names) tables[t] = (db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get() as { n: number }).n;
    return { ok: true, tables, schema: names };
  } catch (err) {
    return { ok: false, reason: `The backup file could not be read: ${err instanceof Error ? err.message : String(err)}` };
  } finally {
    try { db?.close(); } catch { /* ignore */ }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

export function restoreBackup(opts: { backup: string; dbPath: string; now?: Date; assumeStopped?: boolean }): { previous: string | null } {
  const { backup, dbPath } = opts;
  if (!opts.assumeStopped) {
    throw new Error('Stop the GuardLine server before restoring, then say so (assumeStopped / --yes-server-is-stopped).');
  }
  const v = verifyBackup(backup);
  if (!v.ok) throw new Error(v.reason);

  // Copy first, so a failure here leaves the current database exactly as it was.
  const staging = `${dbPath}.restoring`;
  fs.rmSync(staging, { force: true });
  fs.copyFileSync(backup, staging);
  // Azure Files (SMB) has no chmod; the share's mount options set the mode there.
  try { fs.chmodSync(staging, 0o600); } catch { /* keep going */ }

  // Every step from here is undone if a later one fails, so a failed restore leaves the database
  // exactly as it was (code review G4 minor 1).
  const prefix = `${dbPath}.before-restore-${stamp(opts.now ?? new Date())}`;
  const moved: [from: string, to: string][] = [];
  let swapped = false;
  try {
    for (const s of ['', '-wal', '-shm']) {
      if (fs.existsSync(dbPath + s)) { fs.renameSync(dbPath + s, prefix + s); moved.push([dbPath + s, prefix + s]); }
    }
    fs.renameSync(staging, dbPath);
    swapped = true;
    // Open with the app's own setup so older backups are brought up to date.
    const db = new Database(dbPath);
    try { initDb(db); } finally { db.close(); }
  } catch (err) {
    // Undo, main file first, stopping at the first step that fails, and say exactly what is where.
    let undone = true;
    try { if (swapped) for (const s of ['', '-wal', '-shm']) fs.rmSync(dbPath + s, { force: true }); } catch { undone = false; }
    const order = [...moved].sort((a, b) => a[0].length - b[0].length); // '' before -wal and -shm
    for (const [from, to] of order) {
      if (!undone) break;
      try { fs.renameSync(to, from); } catch { undone = false; }
    }
    try { fs.rmSync(staging, { force: true }); } catch { /* harmless leftover */ }
    if (!undone) {
      throw new RestoreIncompleteError(`${err instanceof Error ? err.message : String(err)} The old data could not be put back, but it is safe: it is kept as ${path.basename(prefix)}. Do not delete it. Send this message to whoever is helping you; they can put it back. (For the helper: stop GuardLine, rename it back to ${path.basename(dbPath)} with its -wal and -shm files, and start it again.)`);
    }
    throw err;
  }
  const previous = moved.length ? prefix : null;
  return { previous };
}

/**
 * Runs at start, before the database is opened. If `<dbPath>.restore` exists, check it and swap it
 * in (the server is not running yet, so nothing can write). A bad file is renamed to
 * `.restore-rejected` and the current database is kept: a failed restore never stops GuardLine
 * from answering calls.
 */
export function applyPendingRestore(dbPath: string, now: Date = new Date()): 'none' | 'restored' | 'rejected' {
  const pending = `${dbPath}.restore`;
  if (!fs.existsSync(pending)) return 'none';
  try {
    const { previous } = restoreBackup({ backup: pending, dbPath, now, assumeStopped: true });
    // The upload is now the live database; a second copy would outlive "delete everything".
    try { fs.rmSync(pending, { force: true }); } catch { console.error(`Restored, but could not delete ${path.basename(pending)}; delete it by hand.`); }
    console.log(`Restored the database from ${path.basename(pending)}.${previous ? ` The old one was kept as ${path.basename(previous)}; delete it once the dashboard looks right.` : ''} Everyone needs to sign in again.`);
    return 'restored';
  } catch (err) {
    const rejected = `${pending}-rejected-${stamp(now)}`;
    try { fs.renameSync(pending, rejected); } catch { /* leave it */ }
    if (err instanceof RestoreIncompleteError) {
      console.error(`Did NOT restore from ${path.basename(pending)}. GuardLine may be running without her saved calls and settings. They are kept, not lost. Send this message to whoever is helping you. If setup step 4 is finished, her calls still ring through to her. ${err.message}`);
      return 'rejected';
    }
    console.error(`Did NOT restore from ${path.basename(pending)}: ${err instanceof Error ? err.message : String(err)} GuardLine is still running on the data it had before. Make a fresh backup file and try again. The rejected file was kept as ${path.basename(rejected)} and holds her call records: delete it when you no longer need it.`);
    return 'rejected';
  }
}
