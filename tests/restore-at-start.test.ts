// Restore on a host where only the server runs (Fly.io, Azure): an uploaded <DB_PATH>.restore is
// swapped in at start; a bad one is set aside and the current data is kept. Lane G4.
import { describe, it, expect, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { initDb, listRecipients } from '../src/db.js';
import { applyPendingRestore, restoreBackup, RestoreIncompleteError } from '../src/restore.js';
import { addMargaret } from './helpers.js';

const dirs: string[] = [];
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true }); });
function tmp() { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-restore-start-')); dirs.push(d); return d; }

function makeDbFile(file: string, name: string) {
  const db = new Database(file);
  initDb(db);
  addMargaret(db, { name });
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.close();
}
const names = (file: string) => { const db = new Database(file); try { return listRecipients(db).map(r => r.name); } finally { db.close(); } };

describe('restore at start', () => {
  it('does nothing when no .restore file is there', () => {
    const d = tmp();
    const live = path.join(d, 'guardline.db');
    makeDbFile(live, 'Current');
    expect(applyPendingRestore(live)).toBe('none');
    expect(names(live)).toEqual(['Current']);
  });

  it('swaps in an uploaded backup, keeps the old database, and removes the upload', () => {
    const d = tmp();
    const live = path.join(d, 'guardline.db');
    makeDbFile(live, 'Current');
    makeDbFile(path.join(d, 'backup.db'), 'FromBackup');
    fs.renameSync(path.join(d, 'backup.db'), `${live}.restore`);
    expect(applyPendingRestore(live, new Date('2026-11-28T12:00:00Z'))).toBe('restored');
    expect(names(live)).toEqual(['FromBackup']);
    const files = fs.readdirSync(d);
    expect(files.filter(f => f.includes('.restore'))).toEqual([]); // no second copy of the data left behind
    expect(files).not.toContain('guardline.db.restore');
    const kept = files.find(f => f.startsWith('guardline.db.before-restore-') && !f.endsWith('-wal') && !f.endsWith('-shm'))!;
    expect(names(path.join(d, kept))).toEqual(['Current']);
    // A second start does not restore again.
    expect(applyPendingRestore(live)).toBe('none');
  });

  it('keeps calls that were only in the old database\'s -wal file (server stopped without a checkpoint)', () => {
    const d = tmp();
    const live = path.join(d, 'guardline.db');
    makeDbFile(live, 'Current');
    // Like a crash: a write sits in the -wal and the connection is never closed cleanly.
    const crashed = new Database(live);
    crashed.pragma('wal_autocheckpoint = 0');
    addMargaret(crashed, { name: 'OnlyInWal', real_number: '+15550003333', guardline_number: '+15550004444' });
    expect(fs.existsSync(`${live}-wal`)).toBe(true);
    makeDbFile(path.join(d, 'backup.db'), 'FromBackup');
    fs.renameSync(path.join(d, 'backup.db'), `${live}.restore`);
    expect(applyPendingRestore(live, new Date('2026-11-28T12:00:00Z'))).toBe('restored');
    expect(names(live)).toEqual(['FromBackup']);
    const kept = path.join(d, 'guardline.db.before-restore-20261128T120000Z');
    expect(fs.existsSync(`${kept}-wal`)).toBe(true);
    // The -wal is a copy taken while the connection was open; read it from a fresh copy of both files.
    const copy = path.join(d, 'check.db');
    fs.copyFileSync(kept, copy); fs.copyFileSync(`${kept}-wal`, `${copy}-wal`);
    expect(names(copy).sort()).toEqual(['Current', 'OnlyInWal']);
    crashed.close();
  });

  it('puts the old database back when the swap fails half way (review 2)', () => {
    const d = tmp();
    const live = path.join(d, 'guardline.db');
    makeDbFile(live, 'Current');
    const before = fs.readFileSync(live);
    const backup = path.join(d, 'backup.db');
    makeDbFile(backup, 'FromBackup');
    const real = fs.renameSync;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(from).endsWith('.restoring')) throw new Error('disk full');
      return real(from, to);
    });
    try {
      expect(() => restoreBackup({ backup, dbPath: live, assumeStopped: true })).toThrow('disk full');
    } finally { spy.mockRestore(); }
    expect(fs.readFileSync(live).equals(before)).toBe(true);
    expect(fs.readdirSync(d).filter(f => f.includes('before-restore') || f.endsWith('.restoring'))).toEqual([]);
  });

  it('says plainly when the old database could not be put back', () => {
    const d = tmp();
    const live = path.join(d, 'guardline.db');
    makeDbFile(live, 'Current');
    const backup = path.join(d, 'backup.db');
    makeDbFile(backup, 'FromBackup');
    const real = fs.renameSync;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(from).endsWith('.restoring')) throw new Error('disk full');
      if (String(from).includes('before-restore')) throw new Error('still busy');
      return real(from, to);
    });
    try {
      expect(() => restoreBackup({ backup, dbPath: live, assumeStopped: true })).toThrow(RestoreIncompleteError);
    } finally { spy.mockRestore(); }
    const kept = fs.readdirSync(d).find(f => f.startsWith('guardline.db.before-restore-') && !f.includes('-wal') && !f.includes('-shm'))!;
    expect(names(path.join(d, kept))).toEqual(['Current']); // nothing lost: it is where the message says
  });

  it('sets a damaged upload aside and keeps the current data, so GuardLine still starts', () => {
    const d = tmp();
    const live = path.join(d, 'guardline.db');
    makeDbFile(live, 'Current');
    const before = fs.readFileSync(live);
    fs.writeFileSync(`${live}.restore`, 'this is not a database');
    expect(applyPendingRestore(live, new Date('2026-11-28T12:00:00Z'))).toBe('rejected');
    expect(fs.readFileSync(live).equals(before)).toBe(true);
    expect(fs.readdirSync(d)).toContain('guardline.db.restore-rejected-20261128T120000Z');
    expect(names(live)).toEqual(['Current']);
  });
});
