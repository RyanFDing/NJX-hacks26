// Families: several unrelated families on one install (docs/API.md "Families and owners").
//
// A family has one owner secret. The owner runs setup and reads everything for that family's
// protected people. The install admin (ADMIN_SECRET) creates and removes families but cannot read
// their calls, transcripts, saved numbers or facts through the API. People with no family
// (family_id NULL) are the install's own, as before this change: the admin manages them exactly as
// it always did, so a one-family install needs no migration step.
//
// What this does NOT protect against: whoever runs the server can read the SQLite file and the
// Twilio console directly. The owner role keeps families apart in the dashboard and the API only.

import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { newId } from './db.js';

type DB = Database.Database;

export interface FamilyRow {
  id: string;
  name: string;
  owner_secret_hash: string;
  /** When the install admin last issued a new owner secret (null if only the owner ever set it). */
  owner_reset_at: string | null;
  created_at: string;
}

export interface PublicFamily {
  id: string;
  name: string;
  owner_reset_at: string | null;
  created_at: string;
  people: number;
  live: number;
  /** Every person in the family has the Twilio fallback set (so a dead server still rings them). */
  fallback_set: boolean;
}

/** Schema for families; called from initDb. Adding the column keeps every old person family-less (the admin's). */
export function initFamilies(db: DB): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS families (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      owner_secret_hash TEXT NOT NULL UNIQUE,
      owner_reset_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);
  const cols = (db.prepare('PRAGMA table_info(recipients)').all() as { name: string }[]).map(c => c.name);
  if (!cols.includes('family_id')) db.exec('ALTER TABLE recipients ADD COLUMN family_id TEXT REFERENCES families(id)');
  db.exec('CREATE INDEX IF NOT EXISTS recipients_family ON recipients (family_id)');
}

/** Owner secrets are random and long (about 160 bits), so a plain salted SHA-256 is enough to store them. */
export function hashOwnerSecret(secret: string): string {
  return crypto.createHash('sha256').update(`guardline-owner:${secret.trim()}`).digest('hex');
}

/** A new owner secret: "gl-owner-" and 32 url-safe characters. Shown once, never stored in plain text. */
export function newOwnerSecret(): string {
  return `gl-owner-${crypto.randomBytes(24).toString('base64url')}`;
}

export function getFamily(db: DB, id: string): FamilyRow | null {
  return (db.prepare('SELECT * FROM families WHERE id = ?').get(id) as FamilyRow) ?? null;
}

export function getFamilyByOwnerSecret(db: DB, secret: string): FamilyRow | null {
  if (!secret.startsWith('gl-owner-')) return null;
  return (db.prepare('SELECT * FROM families WHERE owner_secret_hash = ?').get(hashOwnerSecret(secret)) as FamilyRow) ?? null;
}

export function toPublicFamily(db: DB, f: FamilyRow): PublicFamily {
  const c = db.prepare(`SELECT COUNT(*) AS people, SUM(live_at IS NOT NULL AND declined_at IS NULL) AS live,
                               SUM(fallback_set = 0) AS no_fallback FROM recipients WHERE family_id = ?`).get(f.id) as
    { people: number; live: number | null; no_fallback: number | null };
  return {
    id: f.id, name: f.name, owner_reset_at: f.owner_reset_at, created_at: f.created_at,
    people: c.people, live: c.live ?? 0, fallback_set: c.people > 0 && !c.no_fallback,
  };
}

export function listFamilies(db: DB): FamilyRow[] {
  return db.prepare('SELECT * FROM families ORDER BY created_at').all() as FamilyRow[];
}

/**
 * Create a family and return its owner secret (shown once). `adopt` moves people who have no
 * family yet into it: that is the migration path for an install that already protects several
 * families under the admin. Once moved, the admin can no longer read their calls.
 */
export function createFamily(db: DB, name: string, adopt: string[] = []): { family: FamilyRow; secret: string } {
  const secret = newOwnerSecret();
  const id = newId();
  db.transaction(() => {
    db.prepare('INSERT INTO families (id, name, owner_secret_hash) VALUES (?, ?, ?)').run(id, name, hashOwnerSecret(secret));
    const move = db.prepare('UPDATE recipients SET family_id = ? WHERE id = ? AND family_id IS NULL');
    for (const rid of adopt) {
      if (move.run(id, rid).changes !== 1) throw new FamilyError(`No unassigned person with id ${rid}.`);
    }
  })();
  return { family: getFamily(db, id)!, secret };
}

export class FamilyError extends Error {}

/** Replace the owner secret. `byAdmin` records the reset so the owner can see it happened. */
export function rotateOwnerSecret(db: DB, familyId: string, byAdmin: boolean): string {
  const secret = newOwnerSecret();
  db.prepare(`UPDATE families SET owner_secret_hash = ?, owner_reset_at = CASE WHEN ? THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE owner_reset_at END WHERE id = ?`)
    .run(hashOwnerSecret(secret), byAdmin ? 1 : 0, familyId);
  return secret;
}

export function renameFamily(db: DB, familyId: string, name: string): void {
  db.prepare('UPDATE families SET name = ? WHERE id = ?').run(name, familyId);
}

export function setRecipientFamily(db: DB, recipientId: string, familyId: string | null): void {
  db.prepare('UPDATE recipients SET family_id = ? WHERE id = ?').run(familyId, recipientId);
}

export function familyRecipientIds(db: DB, familyId: string): string[] {
  return (db.prepare('SELECT id FROM recipients WHERE family_id = ?').all(familyId) as { id: string }[]).map(r => r.id);
}

/** Remove the family row; its people must already be deleted. */
export function deleteFamilyRow(db: DB, familyId: string): void {
  db.prepare('DELETE FROM families WHERE id = ?').run(familyId);
  db.prepare("DELETE FROM meta WHERE key = ?").run(`logout_epoch:owner:${familyId}`);
}

/**
 * Trim a backup copy down to what one reader may hold. `familyId` null: the admin's copy, with
 * every family's people and rows removed and owner secret hashes blanked. A family id: that
 * owner's copy, with only that family's people and rows. Either way no session key or logout epochs.
 */
export function trimBackup(copy: DB, familyId: string | null): void {
  copy.pragma('foreign_keys = OFF');
  // IS, not =: with =, a NULL family_id makes NOT (...) NULL and the row would stay in an owner's copy.
  const keep = familyId === null ? 'family_id IS NULL' : 'family_id IS @fid';
  const params = familyId === null ? {} : { fid: familyId };
  // The admin's copy keeps rows with no person (old hackathon rows are the install's); an owner's does not.
  const drop = familyId === null
    ? 'recipient_id IN (SELECT id FROM recipients WHERE family_id IS NOT NULL)'
    : 'recipient_id IS NULL OR recipient_id NOT IN (SELECT id FROM recipients WHERE family_id = @fid)';
  copy.transaction(() => {
    for (const t of ['calls', 'whitelist', 'security_context']) copy.prepare(`DELETE FROM ${t} WHERE ${drop}`).run(params);
    copy.prepare(`DELETE FROM recipients WHERE NOT (${keep})`).run(params);
    if (familyId === null) copy.prepare("UPDATE families SET owner_secret_hash = 'removed-' || id").run();
    else {
      copy.prepare('DELETE FROM families WHERE id != @fid').run(params);
      copy.prepare("UPDATE families SET owner_secret_hash = 'removed-' || id").run();
      // Twilio recording ids waiting to be deleted are the install's, not the family's.
      copy.prepare('DELETE FROM pending_recording_deletes').run();
    }
    copy.prepare("DELETE FROM meta WHERE key = 'session_key' OR key LIKE 'logout_epoch:%'").run();
  })();
}
