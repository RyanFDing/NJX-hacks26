// Check a GuardLine backup file and put it back in place of the live database.
//   tsx scripts/deploy-restore.ts --verify <file>
//   tsx scripts/deploy-restore.ts <backup> --db <path> --yes-server-is-stopped
// The server must be stopped first. The old database is moved aside, never deleted.

import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import { initDb } from '../src/db.js';

const HEADER = Buffer.from('SQLite format 3\0', 'latin1');
/** Tables every GuardLine database has (see initDb in src/db.ts). */
const REQUIRED_TABLES = ['recipients', 'calls', 'whitelist', 'security_context', 'meta'];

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
  fs.chmodSync(staging, 0o600);

  let previous: string | null = null;
  const anyOld = ['', '-wal', '-shm'].some(s => fs.existsSync(dbPath + s));
  if (anyOld) {
    previous = `${dbPath}.before-restore-${stamp(opts.now ?? new Date())}`;
    for (const s of ['', '-wal', '-shm']) {
      if (fs.existsSync(dbPath + s)) fs.renameSync(dbPath + s, previous + s);
    }
    if (!fs.existsSync(previous)) previous = null;
  }
  fs.renameSync(staging, dbPath);

  // Open with the app's own setup so older backups are brought up to date.
  const db = new Database(dbPath);
  try { initDb(db); } finally { db.close(); }
  return { previous };
}

function summary(r: Extract<VerifyResult, { ok: true }>): string {
  return Object.entries(r.tables).map(([t, n]) => `  ${t}: ${n}`).join('\n');
}

function cli(argv: string[]): number {
  const verifyIdx = argv.indexOf('--verify');
  if (verifyIdx >= 0) {
    const file = argv[verifyIdx + 1];
    if (!file) { console.error('Usage: --verify <backup file>'); return 1; }
    const r = verifyBackup(file);
    if (!r.ok) { console.error(`Backup check FAILED: ${r.reason}`); return 1; }
    console.log(`Backup check passed. Rows in this backup:\n${summary(r)}`);
    return 0;
  }
  const dbIdx = argv.indexOf('--db');
  const dbPath = dbIdx >= 0 ? argv[dbIdx + 1] : undefined;
  const backup = argv.find((a, i) => !a.startsWith('--') && i !== dbIdx + 1);
  if (!backup || !dbPath) {
    console.error('Usage: tsx scripts/deploy-restore.ts <backup> --db <path> --yes-server-is-stopped\n       tsx scripts/deploy-restore.ts --verify <backup>');
    return 1;
  }
  if (!argv.includes('--yes-server-is-stopped')) {
    console.error([
      'The GuardLine server must be stopped before restoring, or it could overwrite the restored data.',
      'On Fly.io, stop it with:',
      '  fly machine list --app <app>              # uncertain',
      '  fly machine stop <id> --app <app>         # uncertain',
      'Then run this again with --yes-server-is-stopped, from where the data volume is mounted.',
    ].join('\n'));
    return 1;
  }
  try {
    const { previous } = restoreBackup({ backup, dbPath, assumeStopped: true });
    console.log(`Restored. The database at ${dbPath} now holds the backup.`);
    if (previous) console.log(`The old database was kept as ${previous} (plus -wal/-shm files if there were any). Delete it once you are sure.`);
    console.log('Start the server again. Everyone will need to sign in again.');
    return 0;
  } catch (err) {
    console.error(`Nothing was changed. ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) process.exit(cli(process.argv.slice(2)));
