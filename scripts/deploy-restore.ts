// Check a GuardLine backup file and put it back in place of the live database.
//   tsx scripts/deploy-restore.ts --verify <file>
//   tsx scripts/deploy-restore.ts <backup> --db <path> --yes-server-is-stopped
// The server must be stopped first. The old database is moved aside, never deleted.
// The logic is in src/restore.ts (so the built image can restore at start, too).
import { pathToFileURL } from 'url';
import { verifyBackup, restoreBackup, type VerifyResult } from '../src/restore.js';

export { verifyBackup, restoreBackup };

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
      'Then run this again with --yes-server-is-stopped, on the computer where the database file is.',
      'On Fly.io or Azure, do not use this: upload the backup as <DB_PATH>.restore and restart the',
      'server; it swaps the backup in before it starts (docs/OPERATIONS.md, "Restore").',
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
