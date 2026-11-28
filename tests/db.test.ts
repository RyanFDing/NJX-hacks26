import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3';
import {
  initDb, migrateLegacyEnv, logCall, getCallHistory, getCallById, addContact, findContact, getContacts, getSecurityContext,
  addSecurityFact, deleteRecipientData, sweepRetention, getSummary, setVoicemail, listRecipients, updateRecipient, getRecipient,
} from '../src/db.js';
import { makeDb, addMargaret } from './helpers.js';
import type { CallRecord } from '../src/types.js';

function call(over: Partial<CallRecord> = {}): CallRecord {
  return {
    id: `CA${Math.random().toString(16).slice(2)}`, caller_number: '+15559990000', caller_name: null, stated_relationship: null,
    stated_purpose: null, knew_recipient_name: null, confidence_score: 0.9, risk_reasoning: 'r', outcome: 'forwarded',
    transcript: null, created_at: new Date().toISOString(), ...over,
  };
}

describe('database', () => {
  it('keeps each person\'s calls, contacts and facts apart', () => {
    const db = makeDb();
    const a = addMargaret(db);
    const b = addMargaret(db, { name: 'Walter', guardline_number: '+15550003333' });
    logCall(db, call({ id: 'CA1', recipient_id: a.id }));
    logCall(db, call({ id: 'CA2', recipient_id: b.id }));
    addContact(db, a.id, { id: 'c1', phone_number: '+15550004444', name: 'Pharmacy', relationship: null, kind: 'trusted' });
    expect(getCallHistory(db, a.id).map(c => c.id)).toEqual(['CA1']);
    expect(getCallById(db, b.id, 'CA1')).toBeNull();
    expect(findContact(db, a.id, '(555) 000-4444')).not.toBeNull();
    expect(findContact(db, b.id, '+15550004444')).toBeNull();
  });

  it('round-trips red flags and the caller_spoke flag', () => {
    const db = makeDb();
    const a = addMargaret(db);
    logCall(db, call({ id: 'CA1', recipient_id: a.id, red_flags: ['gift cards'], caller_spoke: true }));
    const c = getCallById(db, a.id, 'CA1')!;
    expect(c.red_flags).toEqual(['gift cards']);
    expect(c.caller_spoke).toBe(true);
  });

  it('the same number can be saved for two people', () => {
    const db = makeDb();
    const a = addMargaret(db);
    const b = addMargaret(db, { guardline_number: '+15550003333' });
    const c = { id: 'x', phone_number: '+15550004444', name: 'Pharmacy', relationship: null, kind: 'trusted' as const };
    expect(addContact(db, a.id, c)).toBe(true);
    expect(addContact(db, b.id, { ...c, id: 'y' })).toBe(true);
    expect(addContact(db, a.id, { ...c, id: 'z' })).toBe(false);
  });

  it('migrates a hackathon database and .env into one protected person', () => {
    const db = new Database(':memory:');
    db.exec(`
      CREATE TABLE calls (id TEXT PRIMARY KEY, caller_number TEXT NOT NULL, caller_name TEXT, stated_relationship TEXT, stated_purpose TEXT,
        knew_recipient_name BOOLEAN, confidence_score REAL, risk_reasoning TEXT, outcome TEXT NOT NULL, transcript TEXT, created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE whitelist (id TEXT PRIMARY KEY, phone_number TEXT UNIQUE NOT NULL, name TEXT NOT NULL, relationship TEXT);
      CREATE TABLE security_context (id TEXT PRIMARY KEY, fact TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));
      INSERT INTO calls (id, caller_number, outcome) VALUES ('CAold', '+15559990000', 'blocked');
      INSERT INTO whitelist (id, phone_number, name) VALUES ('w1', '+15550005555', 'Son');
      INSERT INTO security_context (id, fact) VALUES ('f1', 'Her first dog was called Biscuit.');
    `);
    initDb(db);
    const id = migrateLegacyEnv(db, {
      twilioPhoneNumber: '+15550002222', recipientPhoneNumber: '555-000-1111', recipientName: 'Margaret', ntfyTopic: 'old-topic',
      whitelistNumbers: ['+15550006666'],
    })!;
    expect(id).toBeTruthy();
    const r = getRecipient(db, id)!;
    expect(r.real_number).toBe('+15550001111');
    expect(r.ntfy_topic).toBe('old-topic');
    expect(getCallHistory(db, id).map(c => c.id)).toEqual(['CAold']);
    expect(getContacts(db, id).map(c => c.phone_number).sort()).toEqual(['+15550005555', '+15550006666']);
    expect(getSecurityContext(db, id)).toHaveLength(1);
    // Runs once only.
    expect(migrateLegacyEnv(db, { twilioPhoneNumber: '+15550007777', recipientPhoneNumber: '+15550008888', whitelistNumbers: [] })).toBeNull();
    expect(listRecipients(db)).toHaveLength(1);
    // initDb is safe to run again.
    initDb(db);
    expect(getContacts(db, id)).toHaveLength(2);
  });

  it('gives a new person a long random ntfy topic', () => {
    const db = makeDb();
    const a = addMargaret(db);
    const b = addMargaret(db, { guardline_number: '+15550003333' });
    expect(a.ntfy_topic).toMatch(/^guardline-[a-z0-9x]{16,}$/);
    expect(a.ntfy_topic).not.toBe(b.ntfy_topic);
  });

  it('delete-data removes calls, contacts and facts and returns voicemail SIDs', () => {
    const db = makeDb();
    const a = addMargaret(db);
    logCall(db, call({ id: 'CA1', recipient_id: a.id }));
    setVoicemail(db, 'CA1', 'RE1', 12);
    addContact(db, a.id, { id: 'c1', phone_number: '+15550004444', name: 'P', relationship: null, kind: 'trusted' });
    addSecurityFact(db, a.id, { id: 'f1', fact: 'x', created_at: new Date().toISOString() });
    expect(deleteRecipientData(db, a.id)).toEqual({ calls: 1, contacts: 1, facts: 1, recordingSids: ['RE1'] });
    expect(getCallHistory(db, a.id)).toEqual([]);
  });

  it('retention deletes only calls older than each person\'s setting', () => {
    const db = makeDb();
    const a = addMargaret(db);
    updateRecipient(db, a.id, { retention_days: 7 });
    const now = Date.now();
    logCall(db, call({ id: 'old', recipient_id: a.id, created_at: new Date(now - 8 * 86400e3).toISOString() }));
    logCall(db, call({ id: 'new', recipient_id: a.id, created_at: new Date(now - 6 * 86400e3).toISOString() }));
    setVoicemail(db, 'old', 'REold', 5);
    expect(sweepRetention(db, now)).toEqual({ deleted: 1, recordingSids: ['REold'] });
    expect(getCallHistory(db, a.id).map(c => c.id)).toEqual(['new']);
  });

  it('summarises the week', () => {
    const db = makeDb();
    const a = addMargaret(db);
    for (const outcome of ['blocked', 'blocked', 'held', 'forwarded', 'hung_up', 'whitelisted'] as const) logCall(db, call({ recipient_id: a.id, outcome }));
    const s = getSummary(db, a.id);
    expect(s.week).toMatchObject({ checked: 5, stopped: 2, caution: 1, put_through: 1, hung_up: 1 });
    expect(s.last_call_at).toBeTruthy();
  });
});
