import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import request from 'supertest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createApp } from '../src/index.js';
import { initDb, logCall, addSecurityFact, listRecipients } from '../src/db.js';
import { resetAuthFailures } from '../src/auth.js';
import { makeDeps, makeConfig, addMargaret, ADMIN } from './helpers.js';
import { verifyBackup, restoreBackup } from '../scripts/deploy-restore.js';

let dir: string;
let backupFile: string;
let sourceRows: { recipients: unknown[]; calls: unknown[]; facts: unknown[] };

function rows(file: string) {
  const db = new Database(file, { readonly: true });
  try {
    return {
      recipients: db.prepare('SELECT * FROM recipients ORDER BY id').all(),
      calls: db.prepare('SELECT * FROM calls ORDER BY id').all(),
      facts: db.prepare('SELECT * FROM security_context ORDER BY id').all(),
      sessionKey: db.prepare("SELECT 1 FROM meta WHERE key = 'session_key'").get(),
    };
  } finally { db.close(); }
}

function fresh(name: string): string {
  const p = path.join(dir, name);
  const db = new Database(p);
  initDb(db);
  db.close();
  return p;
}

beforeAll(async () => {
  resetAuthFailures();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-restore-'));
  const src = path.join(dir, 'source.db');
  const db = new Database(src);
  initDb(db);
  const r = addMargaret(db);
  addSecurityFact(db, r.id, { id: 'F1', fact: 'Her bank never calls her.', created_at: new Date().toISOString() } as any);
  for (const [id, who] of [['CA1', 'Pat'], ['CA2', 'Sam']]) {
    logCall(db, {
      id, recipient_id: r.id, caller_number: '+15559990000', caller_name: who, stated_relationship: null, stated_purpose: 'test',
      knew_recipient_name: false, confidence_score: 0.1, risk_reasoning: 'fictional', outcome: 'blocked', red_flags: ['gift cards'],
      transcript: JSON.stringify([{ role: 'caller', text: 'fictional words', timestamp: 'x' }]), created_at: new Date().toISOString(),
    });
  }
  const app = createApp(makeDeps(db, makeConfig()));
  const login = await request(app).post('/api/login').send({ secret: ADMIN });
  const cookie = login.headers['set-cookie'][0].split(';')[0];
  const res = await request(app).get('/api/backup').set('Cookie', cookie)
    .buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', d => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
  expect(res.status).toBe(200);
  backupFile = path.join(dir, 'guardline-backup.db');
  fs.writeFileSync(backupFile, res.body as Buffer);
  db.close();
  sourceRows = rows(src);
});

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
beforeEach(() => resetAuthFailures());

describe('backup and restore round trip', () => {
  it('verifies a backup made by the real route, with matching counts', () => {
    const v = verifyBackup(backupFile);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.tables.recipients).toBe(1);
    expect(v.tables.calls).toBe(2);
    expect(v.tables.security_context).toBe(1);
    expect(v.schema).toContain('meta');
  });

  it('restores into a new path with identical rows, and no session key yet', () => {
    const target = path.join(dir, 'new.db');
    const r = restoreBackup({ backup: backupFile, dbPath: target, assumeStopped: true });
    expect(r.previous).toBeNull();
    const got = rows(target);
    expect(got.recipients).toEqual(sourceRows.recipients);
    expect(got.calls).toEqual(sourceRows.calls);
    expect(got.facts).toEqual(sourceRows.facts);
    expect(got.sessionKey).toBeUndefined();
    expect(fs.existsSync(`${target}.restoring`)).toBe(false);
  });

  it('refuses unless the server is said to be stopped, changing nothing', () => {
    const target = fresh('refuse.db');
    const before = fs.readFileSync(target);
    expect(() => restoreBackup({ backup: backupFile, dbPath: target })).toThrow(/Stop the GuardLine server/);
    expect(fs.readFileSync(target).equals(before)).toBe(true);
  });

  it('restores over an existing database, keeping the old one aside', () => {
    const target = fresh('existing.db');
    const old = new Database(target);
    old.prepare("INSERT INTO meta (key, value) VALUES ('marker', 'old')").run();
    old.close();
    const now = new Date('2026-11-28T12:00:00Z');
    const { previous } = restoreBackup({ backup: backupFile, dbPath: target, now, assumeStopped: true });
    expect(previous).toBe(`${target}.before-restore-20261128T120000Z`);
    const kept = new Database(previous!, { readonly: true });
    expect((kept.prepare("SELECT value FROM meta WHERE key='marker'").get() as any).value).toBe('old');
    kept.close();
    expect(rows(target).calls).toEqual(sourceRows.calls);
    const live = new Database(target, { readonly: true });
    expect(live.prepare("SELECT 1 FROM meta WHERE key='marker'").get()).toBeUndefined();
    live.close();
  });

  it('rejects a damaged or non-database file and leaves the existing database untouched', () => {
    const target = fresh('safe.db');
    const before = fs.readFileSync(target);

    const text = path.join(dir, 'notes.txt');
    fs.writeFileSync(text, 'this is not a database, just some words that are long enough to look like a file');
    expect(verifyBackup(text).ok).toBe(false);
    expect(() => restoreBackup({ backup: text, dbPath: target, assumeStopped: true })).toThrow(/not a GuardLine backup/);

    const bytes = Buffer.from(fs.readFileSync(backupFile));
    for (let i = 0; i < bytes.length; i++) if (i >= 16 && i % 7 === 0) bytes[i] ^= 0xff;
    const damaged = path.join(dir, 'damaged.db');
    fs.writeFileSync(damaged, bytes);
    const v = verifyBackup(damaged);
    expect(v.ok).toBe(false);
    expect(() => restoreBackup({ backup: damaged, dbPath: target, assumeStopped: true })).toThrow();

    expect(fs.readFileSync(target).equals(before)).toBe(true);
    expect(fs.readdirSync(dir).filter(f => f.startsWith('safe.db.'))).toEqual([]);
  });

  it('the server starts on the restored database and the admin can list the person', async () => {
    const target = path.join(dir, 'live.db');
    restoreBackup({ backup: backupFile, dbPath: target, assumeStopped: true });
    const db = new Database(target);
    try {
      const app = createApp(makeDeps(db, makeConfig()));
      expect((await request(app).get('/health')).status).toBe(200);
      const login = await request(app).post('/api/login').send({ secret: ADMIN });
      expect(login.status).toBe(200);
      const list = await request(app).get('/api/recipients').set('Cookie', login.headers['set-cookie'][0].split(';')[0]);
      expect(list.status).toBe(200);
      expect(list.body.map((r: any) => r.name)).toEqual(['Margaret']);
      expect(listRecipients(db)).toHaveLength(1);
      expect(db.prepare("SELECT 1 FROM meta WHERE key = 'session_key'").get()).toBeTruthy();
    } finally { db.close(); }
  });
});
