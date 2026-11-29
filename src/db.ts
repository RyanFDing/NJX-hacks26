import Database from 'better-sqlite3';
import crypto from 'crypto';
import type { CallRecord, Contact, Recipient, RecipientRow, SecurityFact } from './types.js';
import type { Config } from './config.js';
import { normalizeNumber } from './phone.js';
import { initFamilies } from './families.js';

type DB = Database.Database;

// ── Schema and migrations ────────────────────────────────────────────────────

function columns(db: DB, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(c => c.name);
}

function addColumn(db: DB, table: string, def: string): void {
  const name = def.split(/\s+/)[0];
  if (!columns(db, table).includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${def}`);
}

export function initDb(db: DB): void {
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  // Deleted rows are overwritten, not just marked free, so "deleted" is true in the file and in
  // backups made afterwards (relay review 1100 M1).
  db.pragma('secure_delete = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS recipients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT 'Mom',
      family_name TEXT NOT NULL DEFAULT '',
      real_number TEXT NOT NULL,
      guardline_number TEXT NOT NULL UNIQUE,
      route TEXT NOT NULL DEFAULT 'A',
      carrier TEXT,
      visibility TEXT NOT NULL DEFAULT 'concerns',
      alert_forwarded INTEGER NOT NULL DEFAULT 0,
      retention_days INTEGER NOT NULL DEFAULT 30,
      ntfy_server TEXT NOT NULL DEFAULT 'https://ntfy.sh',
      ntfy_topic TEXT NOT NULL,
      ntfy_token TEXT,
      consent_at TEXT,
      declined_at TEXT,
      fallback_set INTEGER NOT NULL DEFAULT 0,
      family_code_hash TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY,
      caller_number TEXT NOT NULL,
      caller_name TEXT,
      stated_relationship TEXT,
      stated_purpose TEXT,
      knew_recipient_name BOOLEAN,
      confidence_score REAL,
      risk_reasoning TEXT,
      outcome TEXT NOT NULL,
      transcript TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);
  // v2 columns (added in place so an old hackathon database keeps its rows).
  addColumn(db, 'calls', 'recipient_id TEXT');
  addColumn(db, 'calls', 'red_flags TEXT');
  addColumn(db, 'calls', 'decision_source TEXT');
  addColumn(db, 'calls', 'questions_asked INTEGER');
  addColumn(db, 'calls', 'screening_ms INTEGER');
  addColumn(db, 'calls', 'caller_spoke INTEGER');
  addColumn(db, 'calls', 'voicemail_sid TEXT');
  addColumn(db, 'calls', 'voicemail_seconds INTEGER');
  addColumn(db, 'calls', 'voicemail_text TEXT');
  addColumn(db, 'calls', 'answered INTEGER NOT NULL DEFAULT 0');
  addColumn(db, 'calls', 'is_test INTEGER NOT NULL DEFAULT 0');
  db.exec('CREATE INDEX IF NOT EXISTS calls_recipient_time ON calls (recipient_id, created_at)');

  // The old whitelist had UNIQUE(phone_number) across everyone; v2 is unique per person.
  const wlCols = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='whitelist'").get()
    ? columns(db, 'whitelist') : [];
  if (wlCols.length && !wlCols.includes('recipient_id')) {
    db.exec(`
      ALTER TABLE whitelist RENAME TO whitelist_v1;
      CREATE TABLE whitelist (
        id TEXT PRIMARY KEY,
        recipient_id TEXT,
        phone_number TEXT NOT NULL,
        name TEXT NOT NULL,
        relationship TEXT,
        kind TEXT NOT NULL DEFAULT 'trusted',
        UNIQUE (recipient_id, phone_number)
      );
      INSERT INTO whitelist (id, recipient_id, phone_number, name, relationship, kind)
        SELECT id, NULL, phone_number, name, relationship, 'trusted' FROM whitelist_v1;
      DROP TABLE whitelist_v1;
    `);
  } else {
    db.exec(`
      CREATE TABLE IF NOT EXISTS whitelist (
        id TEXT PRIMARY KEY,
        recipient_id TEXT,
        phone_number TEXT NOT NULL,
        name TEXT NOT NULL,
        relationship TEXT,
        kind TEXT NOT NULL DEFAULT 'trusted',
        UNIQUE (recipient_id, phone_number)
      )
    `);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS security_context (
      id TEXT PRIMARY KEY,
      fact TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);
  addColumn(db, 'security_context', 'recipient_id TEXT');
  addColumn(db, 'recipients', 'declined_at TEXT');
  addColumn(db, 'recipients', 'fallback_flow_sid TEXT');
  addColumn(db, 'recipients', 'weekly_summary INTEGER NOT NULL DEFAULT 1');
  addColumn(db, 'recipients', 'last_summary_at TEXT');
  addColumn(db, 'recipients', "preset TEXT NOT NULL DEFAULT 'clear'");
  addColumn(db, 'recipients', 'visibility_declined_at TEXT');
  addColumn(db, 'recipients', 'reached_at TEXT');
  addColumn(db, 'recipients', 'time_zone TEXT');
  if (!columns(db, 'recipients').includes('live_at')) {
    // People who existed before setup calls were screened already: keep them live.
    db.exec('ALTER TABLE recipients ADD COLUMN live_at TEXT');
    db.exec('UPDATE recipients SET live_at = COALESCE(consent_at, created_at) WHERE declined_at IS NULL');
  }
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  // Voice messages whose deletion in Twilio failed; retried by the retention sweep.
  db.exec("CREATE TABLE IF NOT EXISTS pending_recording_deletes (sid TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))");
  initFamilies(db);
}

/**
 * Import the hackathon single-person `.env` settings once: if there are no recipients yet and
 * the legacy variables are set, create one recipient and attach every existing row to them.
 * Returns the new recipient's id, or null when nothing was imported.
 */
export function migrateLegacyEnv(db: DB, legacy: Config['legacy']): string | null {
  const count = (db.prepare('SELECT COUNT(*) AS n FROM recipients').get() as { n: number }).n;
  const guardline = normalizeNumber(legacy.twilioPhoneNumber);
  const real = normalizeNumber(legacy.recipientPhoneNumber);
  if (count > 0 || !guardline || !real) return null;

  const id = newId();
  db.transaction(() => {
    db.prepare(`INSERT INTO recipients (id, name, label, real_number, guardline_number, ntfy_topic, visibility, live_at)
                VALUES (?, ?, 'Mom', ?, ?, ?, 'all', strftime('%Y-%m-%dT%H:%M:%fZ','now'))`)
      .run(id, legacy.recipientName || 'them', real, guardline, legacy.ntfyTopic || randomTopic());
    db.prepare('UPDATE calls SET recipient_id = ? WHERE recipient_id IS NULL').run(id);
    db.prepare('UPDATE whitelist SET recipient_id = ? WHERE recipient_id IS NULL').run(id);
    db.prepare('UPDATE security_context SET recipient_id = ? WHERE recipient_id IS NULL').run(id);
    for (const raw of legacy.whitelistNumbers) {
      const n = normalizeNumber(raw);
      if (n) db.prepare("INSERT OR IGNORE INTO whitelist (id, recipient_id, phone_number, name, kind) VALUES (?, ?, ?, 'Saved number', 'trusted')").run(newId(), id, n);
    }
  })();
  return id;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

export function getOrCreateMeta(db: DB, key: string, make: () => string): string {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
  if (row) return row.value;
  const value = make();
  db.prepare('INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)').run(key, value);
  return (db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string }).value;
}

export function queueRecordingDelete(db: DB, sid: string): void {
  db.prepare('INSERT OR IGNORE INTO pending_recording_deletes (sid) VALUES (?)').run(sid);
}

export function pendingRecordingDeletes(db: DB): string[] {
  return (db.prepare('SELECT sid FROM pending_recording_deletes').all() as { sid: string }[]).map(r => r.sid);
}

export function clearRecordingDelete(db: DB, sid: string): void {
  db.prepare('DELETE FROM pending_recording_deletes WHERE sid = ?').run(sid);
}

export function newId(): string {
  return crypto.randomUUID();
}

/** A long random ntfy topic: ntfy.sh topics are public to anyone who knows the name. */
export function randomTopic(): string {
  return `guardline-${crypto.randomBytes(15).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
}

/** Family codes are read out loud: ignore case, spaces and dashes. */
export function normalizeFamilyCode(code: string): string {
  const raw = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (raw.match(/.{1,4}/g) ?? []).join('-');
}

export function hashCode(code: string): string {
  return crypto.createHash('sha256').update(`guardline-family:${normalizeFamilyCode(code)}`).digest('hex');
}

// ── Recipients ───────────────────────────────────────────────────────────────

export function toPublicRecipient(r: RecipientRow): Recipient {
  return {
    id: r.id,
    name: r.name,
    label: r.label,
    family_name: r.family_name,
    real_number: r.real_number,
    guardline_number: r.guardline_number,
    route: r.route,
    carrier: r.carrier,
    visibility: r.visibility,
    alert_forwarded: !!r.alert_forwarded,
    retention_days: r.retention_days,
    ntfy_server: r.ntfy_server,
    ntfy_topic: r.ntfy_topic,
    has_ntfy_token: !!r.ntfy_token,
    consent_at: r.consent_at,
    declined_at: r.declined_at,
    live_at: r.live_at,
    weekly_summary: !!r.weekly_summary,
    preset: r.preset,
    visibility_declined_at: r.visibility_declined_at ?? null,
    reached_at: r.reached_at ?? null,
    time_zone: r.time_zone ?? null,
    fallback_set: !!r.fallback_set,
    has_family_code: !!r.family_code_hash,
    created_at: r.created_at,
  };
}

export function listRecipients(db: DB): RecipientRow[] {
  return db.prepare('SELECT * FROM recipients ORDER BY created_at').all() as RecipientRow[];
}

export function getRecipient(db: DB, id: string): RecipientRow | null {
  return (db.prepare('SELECT * FROM recipients WHERE id = ?').get(id) as RecipientRow) ?? null;
}

export function getRecipientByGuardlineNumber(db: DB, number: string): RecipientRow | null {
  const n = normalizeNumber(number);
  if (!n) return null;
  return (db.prepare('SELECT * FROM recipients WHERE guardline_number = ?').get(n) as RecipientRow) ?? null;
}

export function getRecipientByFamilyCode(db: DB, code: string): RecipientRow | null {
  return (db.prepare('SELECT * FROM recipients WHERE family_code_hash = ?').get(hashCode(code)) as RecipientRow) ?? null;
}

export interface NewRecipient {
  name: string; label: string; family_name: string; real_number: string; guardline_number: string;
  route?: 'A' | 'B'; carrier?: string | null;
}

export function createRecipient(db: DB, input: NewRecipient): RecipientRow {
  const id = newId();
  db.prepare(`INSERT INTO recipients (id, name, label, family_name, real_number, guardline_number, route, carrier, ntfy_topic)
              VALUES (@id, @name, @label, @family_name, @real_number, @guardline_number, @route, @carrier, @ntfy_topic)`)
    .run({ id, ...input, route: input.route ?? 'A', carrier: input.carrier ?? null, ntfy_topic: randomTopic() });
  return getRecipient(db, id)!;
}

const UPDATABLE = ['name', 'label', 'family_name', 'real_number', 'guardline_number', 'route', 'carrier', 'visibility',
  'alert_forwarded', 'retention_days', 'ntfy_server', 'ntfy_token', 'consent_at', 'declined_at', 'live_at', 'weekly_summary', 'last_summary_at', 'preset', 'visibility_declined_at', 'reached_at', 'time_zone', 'fallback_set', 'fallback_flow_sid', 'family_code_hash'] as const;
export type RecipientUpdate = Partial<Record<(typeof UPDATABLE)[number], string | number | null>>;

export function updateRecipient(db: DB, id: string, patch: RecipientUpdate): RecipientRow | null {
  const keys = Object.keys(patch).filter(k => (UPDATABLE as readonly string[]).includes(k));
  if (keys.length) {
    db.prepare(`UPDATE recipients SET ${keys.map(k => `${k} = @${k}`).join(', ')} WHERE id = @id`).run({ ...patch, id });
  }
  return getRecipient(db, id);
}

/** Delete a person's call history, saved numbers and facts. Returns the voicemail SIDs to delete in Twilio. */
/** Fold the write-ahead log into the file so deleted rows leave no old copies behind. */
export function purgeDeleted(db: DB): void {
  try { db.pragma('wal_checkpoint(TRUNCATE)'); } catch (err) { console.error('Checkpoint after delete failed:', err instanceof Error ? err.message : err); }
}

export function deleteRecipientData(db: DB, id: string): { calls: number; contacts: number; facts: number; recordingSids: string[] } {
  return db.transaction(() => {
    const recordingSids = (db.prepare('SELECT voicemail_sid FROM calls WHERE recipient_id = ? AND voicemail_sid IS NOT NULL').all(id) as { voicemail_sid: string }[]).map(r => r.voicemail_sid);
    const calls = db.prepare('DELETE FROM calls WHERE recipient_id = ?').run(id).changes;
    const contacts = db.prepare('DELETE FROM whitelist WHERE recipient_id = ?').run(id).changes;
    const facts = db.prepare('DELETE FROM security_context WHERE recipient_id = ?').run(id).changes;
    return { calls, contacts, facts, recordingSids };
  })();
}

export function deleteRecipient(db: DB, id: string): { recordingSids: string[] } {
  return db.transaction(() => {
    const { recordingSids } = deleteRecipientData(db, id);
    db.prepare('DELETE FROM recipients WHERE id = ?').run(id);
    return { recordingSids };
  })();
}

// ── Facts ────────────────────────────────────────────────────────────────────

export function getSecurityContext(db: DB, recipientId: string): SecurityFact[] {
  return db.prepare('SELECT id, fact, created_at FROM security_context WHERE recipient_id = ? ORDER BY created_at ASC').all(recipientId) as SecurityFact[];
}

export function addSecurityFact(db: DB, recipientId: string, entry: SecurityFact): void {
  db.prepare('INSERT INTO security_context (id, recipient_id, fact, created_at) VALUES (@id, @recipient_id, @fact, @created_at)').run({ ...entry, recipient_id: recipientId });
}

export function removeSecurityFact(db: DB, recipientId: string, id: string): boolean {
  return db.prepare('DELETE FROM security_context WHERE id = ? AND recipient_id = ?').run(id, recipientId).changes > 0;
}

// ── Saved numbers ────────────────────────────────────────────────────────────

export function getContacts(db: DB, recipientId: string): Contact[] {
  return db.prepare('SELECT id, phone_number, name, relationship, kind FROM whitelist WHERE recipient_id = ? ORDER BY kind DESC, name').all(recipientId) as Contact[];
}

/** Returns false if the number is already saved for this person. */
export function addContact(db: DB, recipientId: string, c: Contact): boolean {
  const r = db.prepare(`INSERT OR IGNORE INTO whitelist (id, recipient_id, phone_number, name, relationship, kind)
                        VALUES (@id, @recipient_id, @phone_number, @name, @relationship, @kind)`).run({ ...c, recipient_id: recipientId });
  return r.changes > 0;
}

export function removeContact(db: DB, recipientId: string, id: string): boolean {
  return db.prepare('DELETE FROM whitelist WHERE id = ? AND recipient_id = ?').run(id, recipientId).changes > 0;
}

export function findContact(db: DB, recipientId: string, phoneNumber: string): Contact | null {
  const n = normalizeNumber(phoneNumber) ?? phoneNumber;
  return (db.prepare('SELECT id, phone_number, name, relationship, kind FROM whitelist WHERE recipient_id = ? AND phone_number = ?').get(recipientId, n) as Contact) ?? null;
}

// ── Calls ────────────────────────────────────────────────────────────────────

export function logCall(db: DB, call: CallRecord): void {
  db.prepare(`
    INSERT OR REPLACE INTO calls (id, recipient_id, caller_number, caller_name, stated_relationship, stated_purpose,
      knew_recipient_name, confidence_score, risk_reasoning, red_flags, outcome, decision_source, questions_asked,
      screening_ms, caller_spoke, transcript, voicemail_sid, voicemail_seconds, created_at)
    VALUES (@id, @recipient_id, @caller_number, @caller_name, @stated_relationship, @stated_purpose,
      @knew_recipient_name, @confidence_score, @risk_reasoning, @red_flags, @outcome, @decision_source, @questions_asked,
      @screening_ms, @caller_spoke, @transcript, @voicemail_sid, @voicemail_seconds, @created_at)
  `).run({
    ...call,
    recipient_id: call.recipient_id ?? null,
    decision_source: call.decision_source ?? null,
    questions_asked: call.questions_asked ?? null,
    screening_ms: call.screening_ms ?? null,
    voicemail_sid: call.voicemail_sid ?? null,
    voicemail_seconds: call.voicemail_seconds ?? null,
    red_flags: call.red_flags ? JSON.stringify(call.red_flags) : null,
    knew_recipient_name: call.knew_recipient_name == null ? null : call.knew_recipient_name ? 1 : 0,
    caller_spoke: call.caller_spoke == null ? null : call.caller_spoke ? 1 : 0,
  });
  // The first call GuardLine ever logged for her: proof that calls reach it, kept when history is
  // deleted (CODE-REVIEW-2 m5).
  if (call.recipient_id) db.prepare('UPDATE recipients SET reached_at = COALESCE(reached_at, ?) WHERE id = ?').run(call.created_at, call.recipient_id);
}

interface CallRow extends Omit<CallRecord, 'red_flags' | 'caller_spoke'> { red_flags: string | null; caller_spoke: number | null }

function rowToCall(r: CallRow): CallRecord {
  let flags: string[] = [];
  try { flags = r.red_flags ? JSON.parse(r.red_flags) : []; } catch { flags = []; }
  return { ...r, red_flags: flags, caller_spoke: r.caller_spoke == null ? null : !!r.caller_spoke, knew_recipient_name: r.knew_recipient_name == null ? null : !!r.knew_recipient_name };
}

export function getCallHistory(db: DB, recipientId: string, opts: { limit?: number; since?: string } = {}): CallRecord[] {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const rows = opts.since
    ? db.prepare('SELECT * FROM calls WHERE recipient_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT ?').all(recipientId, opts.since, limit)
    : db.prepare('SELECT * FROM calls WHERE recipient_id = ? ORDER BY created_at DESC LIMIT ?').all(recipientId, limit);
  return (rows as CallRow[]).map(rowToCall);
}

export function getCallById(db: DB, recipientId: string, id: string): CallRecord | null {
  const r = db.prepare('SELECT * FROM calls WHERE id = ? AND recipient_id = ?').get(id, recipientId) as CallRow | undefined;
  return r ? rowToCall(r) : null;
}

/** For webhooks that only know the CallSid. */
export function getCallBySid(db: DB, id: string): CallRecord | null {
  const r = db.prepare('SELECT * FROM calls WHERE id = ?').get(id) as CallRow | undefined;
  return r ? rowToCall(r) : null;
}

/** Mark the family's own setup test call (PSYCH-SETUP-WALK M4b). */
export function markTestCall(db: DB, recipientId: string, callId: string, now = Date.now()): boolean {
  // Only a recent call can be the family's test (QA pass 6 #2).
  return db.prepare("UPDATE calls SET is_test = 1 WHERE id = ? AND recipient_id = ? AND created_at >= ? AND COALESCE(decision_source, '') != 'direct'").run(callId, recipientId, new Date(now - 2 * 3600e3).toISOString()).changes > 0;
}

/** The ring to her for this call is over, answered or not (a flag for the saved-number loop guard). */
export function markAnswered(db: DB, callSid: string, recipientId: string): void {
  db.prepare('UPDATE calls SET answered = 1 WHERE id = ? AND recipient_id = ?').run(callSid, recipientId);
}

/** A saved number rung through to her in the last `ms` whose ring is still going. */
export function recentUnansweredSaved(db: DB, recipientId: string, number: string, ms: number, now = Date.now()): boolean {
  return !!db.prepare("SELECT 1 FROM calls WHERE recipient_id = ? AND caller_number = ? AND outcome = 'whitelisted' AND answered = 0 AND created_at >= ? LIMIT 1")
    .get(recipientId, number, new Date(now - ms).toISOString());
}

/** Add a short fact about how the call ended to its reasoning (only for this person's call). */
export function appendCallNote(db: DB, callSid: string, recipientId: string, note: string): void {
  db.prepare("UPDATE calls SET risk_reasoning = TRIM(COALESCE(risk_reasoning, '') || ' ' || ?) WHERE id = ? AND recipient_id = ?").run(note, callSid, recipientId);
}

export function setVoicemailText(db: DB, callSid: string, text: string): void {
  db.prepare('UPDATE calls SET voicemail_text = ? WHERE id = ?').run(text.slice(0, 4000), callSid);
}

export function setVoicemail(db: DB, callSid: string, recordingSid: string, seconds: number | null): boolean {
  return db.prepare('UPDATE calls SET voicemail_sid = ?, voicemail_seconds = ? WHERE id = ?').run(recordingSid, seconds, callSid).changes > 0;
}

/** The most recent earlier call from this number to this person, if any, within `withinMs`. */
export function lastCallFrom(db: DB, recipientId: string, callerNumber: string, withinMs: number, now = Date.now()): CallRecord | null {
  const since = new Date(now - withinMs).toISOString();
  const r = db.prepare('SELECT * FROM calls WHERE recipient_id = ? AND caller_number = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 1')
    .get(recipientId, callerNumber, since) as CallRow | undefined;
  return r ? rowToCall(r) : null;
}

export function countCallsFrom(db: DB, recipientId: string, callerNumber: string, where: { outcome?: string; source?: string }, withinMs: number, now = Date.now()): number {
  const since = new Date(now - withinMs).toISOString();
  let sql = 'SELECT COUNT(*) AS n FROM calls WHERE recipient_id = ? AND caller_number = ? AND created_at >= ?';
  const args: unknown[] = [recipientId, callerNumber, since];
  if (where.outcome) { sql += ' AND outcome = ?'; args.push(where.outcome); }
  if (where.source) { sql += ' AND decision_source = ?'; args.push(where.source); }
  return (db.prepare(sql).get(...args) as { n: number }).n;
}

export interface WeekSummary { checked: number; stopped: number; caution: number; put_through: number; hung_up: number; messages: number; not_checked: number }

/** `allVisible`: she chose to let the family see every call; otherwise messages on calls put through stay private and are not counted. */
/** `from`: count from this time instead of the last 7 days (the weekly push counts from its last send). */
export function getSummary(db: DB, recipientId: string, now = Date.now(), allVisible = false, from?: string): { week: WeekSummary; last_call_at: string | null } {
  const since = from ?? new Date(now - 7 * 86400e3).toISOString();
  // A call that rang through without a check (GuardLine had a problem, or too many calls at once) is
  // counted on its own, not as checked (CODE-REVIEW-3 m2, CODE-REVIEW-5 m2).
  const rows = db.prepare("SELECT outcome, decision_source IN ('direct', 'busy') AS direct, COUNT(*) AS n, SUM(voicemail_sid IS NOT NULL AND caller_number != '' AND (? OR outcome IN ('blocked', 'held', 'hung_up'))) AS vm FROM calls WHERE recipient_id = ? AND created_at >= ? AND outcome NOT IN ('whitelisted', 'missed') AND is_test = 0 GROUP BY outcome, direct").all(allVisible ? 1 : 0, recipientId, since) as { outcome: string; direct: number | null; n: number; vm: number }[];
  const week: WeekSummary = { checked: 0, stopped: 0, caution: 0, put_through: 0, hung_up: 0, messages: 0, not_checked: 0 };
  for (const r of rows) {
    week.messages += r.vm || 0;
    if (r.direct) { week.not_checked += r.n; continue; }
    week.checked += r.n;
    if (r.outcome === 'blocked') week.stopped += r.n;
    else if (r.outcome === 'held') week.caution += r.n;
    else if (r.outcome === 'forwarded') week.put_through += r.n;
    else if (r.outcome === 'hung_up') week.hung_up += r.n;
  }
  const last = db.prepare('SELECT created_at FROM calls WHERE recipient_id = ? ORDER BY created_at DESC LIMIT 1').get(recipientId) as { created_at: string } | undefined;
  return { week, last_call_at: last?.created_at ?? null };
}

/** Retention sweep: delete calls older than each person's retention. Returns voicemail SIDs to delete in Twilio. */
export function sweepRetention(db: DB, now = Date.now()): { deleted: number; recordingSids: string[] } {
  let deleted = 0;
  const recordingSids: string[] = [];
  for (const r of listRecipients(db)) {
    const cutoff = new Date(now - r.retention_days * 86400e3).toISOString();
    const sids = db.prepare('SELECT voicemail_sid FROM calls WHERE recipient_id = ? AND created_at < ? AND voicemail_sid IS NOT NULL').all(r.id, cutoff) as { voicemail_sid: string }[];
    recordingSids.push(...sids.map(s => s.voicemail_sid));
    deleted += db.prepare('DELETE FROM calls WHERE recipient_id = ? AND created_at < ?').run(r.id, cutoff).changes;
  }
  // Calls whose person no longer exists (or never had one) are deleted too.
  const orphanSids = db.prepare('SELECT voicemail_sid FROM calls WHERE (recipient_id IS NULL OR recipient_id NOT IN (SELECT id FROM recipients)) AND voicemail_sid IS NOT NULL').all() as { voicemail_sid: string }[];
  recordingSids.push(...orphanSids.map(s => s.voicemail_sid));
  deleted += db.prepare('DELETE FROM calls WHERE recipient_id IS NULL OR recipient_id NOT IN (SELECT id FROM recipients)').run().changes;
  if (deleted) purgeDeleted(db);
  return { deleted, recordingSids };
}
