// Dashboard API (docs/API.md). Every route below /recipients/:rid checks that the session may
// see that person; a family session asking for anyone else gets 404, as if they did not exist.

import { Router, type NextFunction, type Request, type Response } from 'express';
import crypto from 'crypto';
import net from 'net';
import Database from 'better-sqlite3';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { serviceStatus } from './service-health.js';
import { runDoctor } from './doctor.js';
import { PRESETS } from './core/decision.js';
import type { Config } from './config.js';
import type { CallControl } from './call-control.js';
import type { CallRecord, RecipientRow } from './types.js';
import {
  addContact, addSecurityFact, createRecipient, deleteRecipient, deleteRecipientData, getCallById, getCallHistory, getContacts,
  getRecipient, getSecurityContext, getSummary, hashCode, listRecipients, newId, removeContact, removeSecurityFact,
  toPublicRecipient, updateRecipient, queueRecordingDelete, markTestCall, purgeDeleted, type RecipientUpdate,
} from './db.js';
import { buildAlert, sendAlert } from './alerts.js';
import { authBlocked, canAccess, cookieHeader, isManager, login, makeSessionToken, noteAuthFailure, requireAdmin, requireManager, requireSession } from './auth.js';
import {
  assignNumber, createFamily, deleteFamilyRow, FamilyError, familyRecipientIds, getFamily, getFamilyByOwnerSecret, listFamilies, numberFamily, ownerMayRing,
  renameFamily, rotateOwnerSecret, setRecipientFamily, toPublicFamily, trimBackup, unassignNumber,
} from './families.js';
import type { Session } from './auth.js';
import { normalizeNumber } from './phone.js';
import { fallbackTwiml } from './twiml.js';
import { FORWARDING_CODES } from './forwarding-codes.js';
import { noteSetupCall } from './setup-calls.js';

export interface ApiDeps {
  db: Database.Database;
  config: Config;
  control: CallControl;
}

declare module 'express-serve-static-core' {
  interface Request {
    recipient?: RecipientRow;
  }
}

const bad = (res: Response, status: number, error: string) => res.status(status).json({ error });

function str(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t && t.length <= max ? t : null;
}

/**
 * With "concerns only" visibility (the parent's choice), calls that were put through cleanly or
 * came from a saved number keep no details: they are listed as "Put through. No details kept (her
 * choice)." with no number, name, reason or transcript (PRO-BAR M3).
 */
/** An IANA time zone name the runtime knows, or null. */
export function validTimeZone(v: unknown): string | null {
  if (typeof v !== 'string' || !v || v.length > 64) return null;
  try { new Intl.DateTimeFormat('en-US', { timeZone: v }); return v; } catch { return null; }
}

/** True for an address the alert server must not be: localhost, private, link-local or internal names (security review 2 L9). */
export function isInternalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h) return true;
  const kind = net.isIP(h);
  if (kind === 4) {
    const [a, b] = h.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (kind === 6) {
    // Loopback, unspecified, unique-local (fc00::/7), link-local and site-local (fe80::/9), IPv4-mapped or
    // -compatible (::a.b.c.d, ::7f00:1), NAT64 (64:ff9b::/96).
    return h === '::' || h === '::1' || /^f[cd]/.test(h) || /^fe[89a-f]/.test(h) || h.startsWith('::ffff:') || /^::[0-9a-f]{1,4}(:[0-9a-f]{1,4})?$/.test(h) || /^::\d/.test(h) || h.startsWith('64:ff9b:');
  }
  // shortcut: names are not resolved, so a public name pointing at a private address passes; upgrade with a DNS check at send time.
  return !h.includes('.') || h === 'localhost' || /\.(localhost|local|internal|lan|home|corp|intranet)$/.test(h);
}

export function detailsKept(r: RecipientRow, c: CallRecord): boolean {
  // Kept nothing at the time (her default then): nothing to show even if she widens it later.
  if (c.caller_number === '') return false;
  if (r.visibility === 'all') return true;
  // A call she did not pick up was one GuardLine had already put through (or a saved number):
  // under her default, its caller and any message stay private (PSYCH-REVIEW-6 M4).
  return c.outcome === 'blocked' || c.outcome === 'held' || c.outcome === 'hung_up';
}

/** Kept for callers that only need yes/no. Every call is listed now; details may be withheld. */
export function visibleTo(r: RecipientRow, c: CallRecord): boolean {
  return detailsKept(r, c);
}

/** The call as the dashboard sees it: no raw score, transcript parsed, details withheld by her choice. */
export function publicCall(c: CallRecord, r?: RecipientRow) {
  if (r && !detailsKept(r, c)) {
    return {
      id: c.id, recipient_id: c.recipient_id ?? null, caller_number: null, caller_name: null, stated_purpose: null,
      outcome: c.outcome, decision_source: c.decision_source === 'direct' ? 'direct' : null, sure: null, risk_reasoning: null, red_flags: [],
      questions_asked: null, screening_ms: null, transcript: null, has_voicemail: !!c.voicemail_sid, voicemail_seconds: null,
      voicemail_text: null, details_kept: false, is_test: !!c.is_test, created_at: c.created_at,
    };
  }
  let transcript = null;
  try { transcript = c.transcript ? JSON.parse(c.transcript) : null; } catch { transcript = null; }
  return {
    details_kept: true,
    id: c.id,
    recipient_id: c.recipient_id ?? null,
    caller_number: c.caller_number,
    caller_name: c.caller_name,
    stated_purpose: c.stated_purpose,
    outcome: c.outcome,
    decision_source: c.decision_source ?? null,
    sure: c.confidence_score == null ? null : c.confidence_score >= 0.85 || c.confidence_score <= 0.15,
    risk_reasoning: c.risk_reasoning,
    red_flags: c.red_flags ?? [],
    questions_asked: c.questions_asked ?? null,
    screening_ms: c.screening_ms ?? null,
    transcript: Array.isArray(transcript) ? transcript : null,
    has_voicemail: !!c.voicemail_sid,
    voicemail_seconds: c.voicemail_seconds ?? null,
    voicemail_text: c.voicemail_text ?? null,
    is_test: !!c.is_test,
    created_at: c.created_at,
  };
}

/** Outbound setup calls a family owner may place per day, and people per family (both on the operator's bill). */
export const OWNER_CALLS_PER_DAY = 10;
export const PEOPLE_PER_FAMILY = 10;

/**
 * Which numbers this manager may use for a person (null when allowed, else the reason). An owner
 * may only use a GuardLine number the admin gave their family, and may only have GuardLine ring a
 * US or Canadian number that is not premium rate. The admin may not use a number given to a family.
 */
function numberRule(db: Database.Database, s: Session, numbers: { guardline?: string; real?: string }): { status: number; error: string } | null {
  if (numbers.guardline !== undefined) {
    const fam = numberFamily(db, numbers.guardline);
    if (s.role === 'owner' && fam !== s.familyId) {
      return { status: 403, error: 'That GuardLine number is not assigned to your family. Ask the person who runs this server to give you one.' };
    }
    if (s.role === 'admin' && fam) return { status: 409, error: 'That GuardLine number belongs to a family on this server.' };
  }
  if (s.role === 'owner' && numbers.real !== undefined && !ownerMayRing(numbers.real)) {
    return { status: 400, error: 'Enter a US or Canadian number, starting with +1. GuardLine cannot ring other countries.' };
  }
  return null;
}

export function createApiRouter(deps: ApiDeps): Router {
  const { db, config, control } = deps;
  const router = Router();
  // shortcut: in memory, per process, so a restart resets the budget; move to the database if owners abuse it.
  const ownerCalls = new Map<string, { count: number; reset: number }>();
  const ownerCallBudget = (familyId: string, now = Date.now()) => {
    let c = ownerCalls.get(familyId);
    if (!c || c.reset <= now) { c = { count: 0, reset: now + 86400e3 }; ownerCalls.set(familyId, c); }
    if (c.count >= OWNER_CALLS_PER_DAY) return false;
    c.count++;
    return true;
  };
  /**
   * A GuardLine number may not be anyone's real number, nor a real number anyone's GuardLine number
   * (a ring loop). GuardLine numbers are compared across the install; real numbers only among the
   * people this session can already see, so the check cannot be used to test whether a number is a
   * protected person's in another family (security review G2 #4). A GuardLine number is a Twilio
   * number and a real number is her carrier's, so a clash across families is not a practical loop.
   */
  const numberClash = (s: Session, selfId: string | null, gl: string, real: string) =>
    listRecipients(db).some(o => o.id !== selfId && (o.guardline_number === real || (o.real_number === gl && canAccess(s, o))));

  // ── Sessions ──
  router.post('/login', (req, res) => {
    // A correct family password always works, even during a lockout: it is 192 random bits, so
    // letting it through helps no guesser, and a stranger's wrong tries cannot lock families out
    // (security review G2 #8). Wrong ones still count below.
    const secret = req.body?.secret;
    const owner = typeof secret === 'string' && secret.length <= 200 ? getFamilyByOwnerSecret(db, secret.trim()) : null;
    if (owner) {
      const s = { role: 'owner' as const, familyId: owner.id };
      res.setHeader('Set-Cookie', cookieHeader(makeSessionToken(s, db, config), config));
      return res.json(s);
    }
    if (authBlocked(req)) return bad(res, 429, 'Too many tries. Wait 15 minutes.');
    const s = login(secret, db, config);
    if (!s) {
      noteAuthFailure(req);
      return bad(res, 401, 'That password or family code is not right.');
    }
    res.setHeader('Set-Cookie', cookieHeader(makeSessionToken(s, db, config), config));
    res.json(s);
  });
  router.post('/logout', (_req, res) => {
    res.setHeader('Set-Cookie', cookieHeader('', config, 0));
    res.json({ ok: true });
  });

  // "Am I signed in?" without a 401: the sign-in page asks this on every load, and a 401 there showed
  // as an error in the browser console (QA passes 7 to 9). /me keeps its 401 for scripts.
  router.get('/session', (req, res) => {
    res.json(req.session ? { role: req.session.role, recipientId: req.session.recipientId, familyId: req.session.familyId } : { role: null });
  });

  router.use(requireSession);
  router.get('/me', (req, res) => {
    const s = req.session!;
    const family = s.familyId ? getFamily(db, s.familyId) : null;
    res.json({ role: s.role, recipientId: s.recipientId, familyId: s.familyId, family_name: family?.name });
  });

  router.get('/forwarding-codes', (_req, res) => res.json(FORWARDING_CODES));
  router.get('/presets', (_req, res) => res.json(PRESETS));

  // "Is everything set up right?" (Settings > Server check). Admin only: it names settings.
  router.get('/doctor', requireAdmin, async (_req, res) => {
    res.json({ checks: await runDoctor({ db, config, control }) });
  });

  // Whether screening has been failing (shown as a banner on the dashboard).
  router.get('/service-status', (_req, res) => res.json(serviceStatus()));

  // A copy of the database, for the person who set GuardLine up to keep somewhere safe. The
  // admin's copy holds only the install's own people (no family's calls); an owner's holds only
  // that family's people. Never cached. Whole-volume snapshots are the operator's disaster copy.
  router.get('/backup', requireManager, async (req, res) => {
    const file = path.join(os.tmpdir(), `guardline-backup-${crypto.randomUUID()}.db`);
    try {
      await db.backup(file);
      // The copy must not carry the session signing key (security review 2 L4); VACUUM so it is not left in free pages.
      const copy = new Database(file);
      try { trimBackup(copy, req.session!.role === 'owner' ? req.session!.familyId! : null); copy.exec('VACUUM'); } finally { copy.close(); }
      res.setHeader('Content-Type', 'application/vnd.sqlite3');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Disposition', `attachment; filename="guardline-backup-${new Date().toISOString().slice(0, 10)}.db"`);
      res.send(await fs.readFile(file));
    } catch (err) {
      console.error('Backup failed:', err instanceof Error ? err.message : err);
      bad(res, 500, 'The backup could not be made. Try again in a minute.');
    } finally {
      fs.rm(file, { force: true }).catch(() => {});
    }
  });

  // ── Families (several unrelated families on one install) ──
  // The admin creates and removes families and sees counts only; each family's owner manages its
  // people. Nothing here returns a call, transcript, saved number, fact or phone number.
  router.get('/families', requireAdmin, (_req, res) => {
    res.json(listFamilies(db).map(f => toPublicFamily(db, f)));
  });

  router.post('/families', requireAdmin, (req, res) => {
    const name = str(req.body?.name, 60);
    if (!name) return bad(res, 400, 'Please enter a family name, 60 characters or fewer.');
    const adopt = req.body?.adopt;
    if (adopt !== undefined && (!Array.isArray(adopt) || adopt.length > 50 || !adopt.every(a => typeof a === 'string'))) {
      return bad(res, 400, 'adopt must be a list of person ids.');
    }
    const rawNumbers = req.body?.numbers;
    if (rawNumbers !== undefined && (!Array.isArray(rawNumbers) || rawNumbers.length > 20)) return bad(res, 400, 'numbers must be a list of up to 20 GuardLine numbers.');
    const numbers = (rawNumbers ?? []).map((n: unknown) => normalizeNumber(typeof n === 'string' ? n : null));
    if (numbers.some((n: string | null) => !n)) return bad(res, 400, 'One of the numbers does not look right.');
    try {
      const { family, secret } = createFamily(db, name, adopt ?? [], numbers);
      res.status(201).json({ family: toPublicFamily(db, family), owner_secret: secret });
    } catch (err) {
      if (err instanceof FamilyError) return bad(res, 400, err.message);
      throw err;
    }
  });

  router.use('/families/:fid', requireAdmin, (req: Request, res: Response, next: NextFunction) => {
    if (!getFamily(db, String(req.params.fid))) return bad(res, 404, 'Not found.');
    next();
  });

  router.patch('/families/:fid', (req, res) => {
    const name = str(req.body?.name, 60);
    if (!name) return bad(res, 400, 'Please enter a family name, 60 characters or fewer.');
    renameFamily(db, String(req.params.fid), name);
    res.json(toPublicFamily(db, getFamily(db, String(req.params.fid))!));
  });

  // GuardLine (Twilio) numbers the family may use. The admin buys them in Twilio and gives them here.
  router.post('/families/:fid/numbers', (req, res) => {
    const n = normalizeNumber(req.body?.number);
    if (!n) return bad(res, 400, 'Please enter the GuardLine (Twilio) number, like 555 123 4567.');
    try { assignNumber(db, String(req.params.fid), n); } catch (err) {
      if (err instanceof FamilyError) return bad(res, 409, err.message);
      throw err;
    }
    res.status(201).json(toPublicFamily(db, getFamily(db, String(req.params.fid))!));
  });
  router.delete('/families/:fid/numbers/:number', (req, res) => {
    const n = normalizeNumber(String(req.params.number));
    if (!n) return bad(res, 404, 'Not found.');
    try { if (!unassignNumber(db, String(req.params.fid), n)) return bad(res, 404, 'Not found.'); } catch (err) {
      if (err instanceof FamilyError) return bad(res, 409, err.message);
      throw err;
    }
    res.json(toPublicFamily(db, getFamily(db, String(req.params.fid))!));
  });

  // A lost owner secret. Ends the owner's sessions and is shown to the owner (owner_reset_at), so
  // an admin cannot quietly sign in as a family.
  router.post('/families/:fid/owner-secret', (req, res) => {
    const secret = rotateOwnerSecret(db, String(req.params.fid), true);
    res.json({ family: toPublicFamily(db, getFamily(db, String(req.params.fid))!), owner_secret: secret });
  });

  // Remove a family and everything of theirs. The family's name must be sent back as `confirm`.
  router.delete('/families/:fid', async (req, res) => {
    const f = getFamily(db, String(req.params.fid))!;
    if (req.body?.confirm !== f.name) return bad(res, 400, `To remove this family and all of its calls, send its name as "confirm".`);
    // Sign the owner out first, so no one adds a person while this runs.
    rotateOwnerSecret(db, f.id, true);
    let people = 0, recordings = 0, recordings_pending = 0, fallbacks_left = 0;
    for (let ids = familyRecipientIds(db, f.id); ids.length; ids = familyRecipientIds(db, f.id)) {
      for (const rid of ids) {
        const r = getRecipient(db, rid);
        if (!r) continue;
        const out = await removePerson(r);
        people++; recordings += out.recordings; recordings_pending += out.recordings_pending;
        if (r.fallback_flow_sid && !out.fallback_removed) fallbacks_left++;
      }
    }
    deleteFamilyRow(db, f.id);
    res.json({ ok: true, people, recordings, recordings_pending, fallbacks_left });
  });

  // The owner's own family.
  const requireOwner = (req: Request, res: Response, next: NextFunction) => {
    if (req.session?.role !== 'owner' || !req.session.familyId || !getFamily(db, req.session.familyId)) return bad(res, 403, 'Only a family owner can do that.');
    next();
  };
  router.get('/family', requireOwner, (req, res) => res.json(toPublicFamily(db, getFamily(db, req.session!.familyId!)!)));

  // A new owner secret chosen by the owner (do this after the admin hands one over, so only the
  // family knows it). Ends every other owner session; this one gets a fresh cookie.
  router.post('/family/owner-secret', requireOwner, (req, res) => {
    const secret = rotateOwnerSecret(db, req.session!.familyId!, false);
    res.setHeader('Set-Cookie', cookieHeader(makeSessionToken({ role: 'owner', familyId: req.session!.familyId }, db, config), config));
    res.json({ owner_secret: secret });
  });

  // ── Recipients ──
  router.get('/recipients', (req, res) => {
    const all = listRecipients(db).filter(r => canAccess(req.session, r));
    res.json(all.map(toPublicRecipient));
  });

  router.post('/recipients', requireManager, (req, res) => {
    const b = req.body ?? {};
    const name = str(b.name, 60);
    const label = str(b.label, 30) ?? 'Mom';
    const family_name = str(b.family_name, 60) ?? '';
    const real_number = normalizeNumber(b.real_number);
    const guardline_number = normalizeNumber(b.guardline_number);
    if (!name) return bad(res, 400, 'Please enter her first name.');
    if (!real_number) return bad(res, 400, 'Please enter her real phone number, like 555 123 4567.');
    if (!guardline_number) return bad(res, 400, 'Please enter the GuardLine (Twilio) number, like 555 123 4567.');
    if (real_number === guardline_number) return bad(res, 400, 'Her real number and the GuardLine number must be different.');
    const rule = numberRule(db, req.session!, { guardline: guardline_number, real: real_number });
    if (rule) return bad(res, rule.status, rule.error);
    if (numberClash(req.session!, null, guardline_number, real_number)) {
      return bad(res, 409, "That number is already someone's real number or GuardLine number here.");
    }
    if (req.session!.role === 'owner' && familyRecipientIds(db, req.session!.familyId!).length >= PEOPLE_PER_FAMILY) {
      return bad(res, 409, `A family can protect up to ${PEOPLE_PER_FAMILY} people on this install.`);
    }
    const route = b.route === 'B' ? 'B' : 'A';
    const carrier = ['verizon', 'att', 'tmobile', 'other'].includes(b.carrier) ? b.carrier : null;
    try {
      let r = createRecipient(db, { name, label, family_name, real_number, guardline_number, route, carrier });
      // An owner's new person belongs to their family; the admin's stays the install's own.
      if (req.session!.role === 'owner') { setRecipientFamily(db, r.id, req.session!.familyId!); r = getRecipient(db, r.id)!; }
      const tz = validTimeZone(b.time_zone);
      if (tz) r = updateRecipient(db, r.id, { time_zone: tz }) ?? r;
      res.status(201).json(toPublicRecipient(r));
    } catch (err) {
      if (String(err).includes('UNIQUE')) return bad(res, 409, 'That GuardLine number is already protecting someone.');
      throw err;
    }
  });

  // Load and check access for every /recipients/:rid route.
  router.use('/recipients/:rid', (req: Request, res: Response, next: NextFunction) => {
    const r = getRecipient(db, String(req.params.rid));
    if (!r || !canAccess(req.session, r)) return bad(res, 404, 'Not found.');
    req.recipient = r;
    next();
  });

  router.get('/recipients/:rid', (req, res) => res.json(toPublicRecipient(req.recipient!)));

  router.patch('/recipients/:rid', (req, res) => {
    const b = req.body ?? {};
    const admin = isManager(req.session);
    const patch: RecipientUpdate = {};
    if (admin) {
      if (b.name !== undefined) { const v = str(b.name, 60); if (!v) return bad(res, 400, 'Please enter her first name.'); patch.name = v; }
      if (b.label !== undefined) { const v = str(b.label, 30); if (!v) return bad(res, 400, 'Please enter a word like Mom or Dad.'); patch.label = v; }
      if (b.family_name !== undefined) patch.family_name = str(b.family_name, 60) ?? '';
      if (b.real_number !== undefined) { const v = normalizeNumber(b.real_number); if (!v) return bad(res, 400, 'That phone number does not look right.'); patch.real_number = v;
        // A different phone has not said yes: it goes back to the setup call (CODE-REVIEW-PROBAR #10).
        // Nor has it chosen to share every call (relay review 1100 m1).
        if (v !== req.recipient!.real_number) { patch.live_at = null; patch.consent_at = null; patch.visibility = 'concerns'; patch.visibility_declined_at = null; patch.reached_at = null; } }
      if (b.guardline_number !== undefined) { const v = normalizeNumber(b.guardline_number); if (!v) return bad(res, 400, 'That phone number does not look right.'); patch.guardline_number = v; }
      if (b.route !== undefined) patch.route = b.route === 'B' ? 'B' : 'A';
      if (b.time_zone !== undefined) { const tz = validTimeZone(b.time_zone); if (tz) patch.time_zone = tz; }
      if (b.carrier !== undefined) patch.carrier = ['verizon', 'att', 'tmobile', 'other'].includes(b.carrier) ? b.carrier : null;
      if (b.ntfy_server !== undefined) {
        try { const u = new URL(String(b.ntfy_server)); if (u.protocol !== 'https:' || isInternalHost(u.hostname)) throw new Error(); patch.ntfy_server = u.toString().replace(/\/+$/, ''); }
        catch { return bad(res, 400, 'The alert server must be a public https address.'); }
        // A new server never gets the old server's token (relay review 1100 m2).
        if (patch.ntfy_server !== req.recipient!.ntfy_server && b.ntfy_token === undefined) patch.ntfy_token = null;
      }
      if (b.ntfy_token !== undefined) patch.ntfy_token = typeof b.ntfy_token === 'string' && b.ntfy_token.trim() ? b.ntfy_token.trim().slice(0, 200) : null;
    }
    // Visibility is the parent's choice: anyone may narrow it, but only her own key press on a
    // call (setup/call-her with purpose 'visibility') can widen it to every call (PRO-BAR M3).
    if (b.visibility !== undefined) {
      const v = b.visibility === 'all' ? 'all' : 'concerns';
      if (v === 'all' && req.recipient!.visibility !== 'all') {
        return bad(res, 403, `Only ${req.recipient!.label} can choose that, by pressing 1 on a call. Use "Ask on the phone" in Settings.`);
      }
      patch.visibility = v;
    }
    // Resume after she said no (only once the family has talked with her; the dashboard says so).
    if (admin && b.declined_at === null) { patch.declined_at = null; }
    // Pausing, the preset and the weekly summary are the admin's: a family code holder could pause
    // but never resume (go-live is admin only), so they may not pause either (QA-PASS-3 #6).
    // Anything that changes screening or erases her record is the admin's (relay review 1100 M2).
    const adminOnly = ['live', 'preset', 'weekly_summary', 'retention_days', 'name', 'label', 'family_name', 'real_number', 'guardline_number', 'route', 'carrier', 'ntfy_server', 'ntfy_token', 'declined_at', 'time_zone'];
    if (!admin && adminOnly.some(k => b[k] !== undefined)) {
      return bad(res, 403, 'Only the person who set up GuardLine can pause it or change these settings. Ask them to do it.');
    }
    if (b.live === false) patch.live_at = null;
    if (b.alert_forwarded !== undefined) patch.alert_forwarded = b.alert_forwarded ? 1 : 0;
    if (b.weekly_summary !== undefined) patch.weekly_summary = b.weekly_summary ? 1 : 0;
    if (b.preset !== undefined) {
      if (!['clear', 'warn_more', 'never_stop'].includes(b.preset)) return bad(res, 400, 'Choose one of the three settings.');
      patch.preset = b.preset;
    }
    if (b.retention_days !== undefined) {
      const d = Number(b.retention_days);
      if (!Number.isInteger(d) || d < 1 || d > 365) return bad(res, 400, 'Keep history for 1 to 365 days.');
      patch.retention_days = d;
    }
    const cur = req.recipient!;
    const real = (patch.real_number as string | undefined) ?? cur.real_number;
    const gl = (patch.guardline_number as string | undefined) ?? cur.guardline_number;
    if (real === gl) return bad(res, 400, 'Her real number and the GuardLine number must be different.');
    const rule = numberRule(db, req.session!, {
      guardline: patch.guardline_number !== undefined && patch.guardline_number !== cur.guardline_number ? gl : undefined,
      real: patch.real_number !== undefined && patch.real_number !== cur.real_number ? real : undefined,
    });
    if (rule) return bad(res, rule.status, rule.error);
    // Only when a number changes: an unrelated setting (such as pause) must never be refused over an old clash.
    if ((gl !== cur.guardline_number || real !== cur.real_number) && numberClash(req.session!, cur.id, gl, real)) {
      return bad(res, 409, "That number is already someone's real number or GuardLine number here.");
    }
    try {
      res.json(toPublicRecipient(updateRecipient(db, req.recipient!.id, patch)!));
    } catch (err) {
      if (String(err).includes('UNIQUE')) return bad(res, 409, 'That GuardLine number is already protecting someone.');
      throw err;
    }
  });

  /** Delete voice messages in Twilio; any that fail are queued and retried by the hourly sweep. */
  const deleteRecordings = async (sids: string[]) => {
    let deleted = 0;
    let queued = 0;
    for (const sid of sids) {
      try { await control.deleteRecording(sid); deleted++; } catch (err) {
        queueRecordingDelete(db, sid);
        queued++;
        console.error(`Could not delete recording ${sid} now; will retry:`, err instanceof Error ? err.message : err);
      }
    }
    return { deleted, queued };
  };

  /** Remove a person, their history and their voice messages, and the Twilio fallback flow that holds her number. */
  const removePerson = async (r: RecipientRow) => {
    const { recordingSids } = deleteRecipient(db, r.id);
    purgeDeleted(db);
    const { deleted, queued } = await deleteRecordings(recordingSids);
    let fallback_removed = false;
    if (r.fallback_flow_sid) {
      try { await control.deleteFallback(r.fallback_flow_sid); fallback_removed = true; } catch (err) {
        console.error('Could not delete the fallback flow:', err instanceof Error ? err.message : err);
      }
    }
    return { recordings: deleted, recordings_pending: queued, fallback_removed };
  };

  router.delete('/recipients/:rid', requireManager, async (req, res) => {
    res.json({ ok: true, ...(await removePerson(req.recipient!)) });
  });

  router.post('/recipients/:rid/delete-data', requireManager, async (req, res) => {
    const { calls, contacts, facts, recordingSids } = deleteRecipientData(db, req.recipient!.id);
    purgeDeleted(db);
    const { deleted, queued } = await deleteRecordings(recordingSids);
    res.json({ deleted: { calls, contacts, facts, recordings: deleted }, recordings_pending: queued });
  });

  router.post('/recipients/:rid/family-code', requireManager, (req, res) => {
    // Four groups of four letters and digits: easy to read out, about 80 bits.
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = crypto.randomBytes(16);
    const raw = Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
    const code = raw.match(/.{4}/g)!.join('-');
    updateRecipient(db, req.recipient!.id, { family_code_hash: hashCode(code) });
    res.json({ code });
  });
  router.delete('/recipients/:rid/family-code', requireManager, (req, res) => {
    updateRecipient(db, req.recipient!.id, { family_code_hash: null });
    res.json({ ok: true });
  });

  // ── Calls ──
  router.get('/recipients/:rid/calls', (req, res) => {
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 50;
    const since = typeof req.query.since === 'string' && !Number.isNaN(Date.parse(req.query.since)) ? new Date(req.query.since).toISOString() : undefined;
    const r = req.recipient!;
    res.json(getCallHistory(db, r.id, { limit: Number.isFinite(limit) ? limit : 50, since }).map(c => publicCall(c, r)));
  });

  router.get('/recipients/:rid/calls/:id', (req, res) => {
    const c = getCallById(db, req.recipient!.id, String(req.params.id));
    if (!c) return bad(res, 404, 'Call not found.');
    res.json(publicCall(c, req.recipient!));
  });

  // The family's own setup test call (step 8): kept out of the caution banner and week counts.
  router.post('/recipients/:rid/calls/:id/test', requireManager, (req, res) => {
    if (!markTestCall(db, req.recipient!.id, String(req.params.id))) return bad(res, 404, 'Call not found.');
    res.json({ ok: true });
  });

  router.get('/recipients/:rid/calls/:id/voicemail', async (req, res) => {
    const c = getCallById(db, req.recipient!.id, String(req.params.id));
    if (!c?.voicemail_sid) return bad(res, 404, 'No message for this call.');
    if (!detailsKept(req.recipient!, c)) return bad(res, 403, `This message is private by ${req.recipient!.label}'s choice. It stays private unless ${req.recipient!.label} shares it.`);
    try {
      const upstream = await control.fetchRecordingMp3(c.voicemail_sid);
      if (!upstream.ok || !upstream.body) return bad(res, 502, 'Twilio did not return the message. Try again in a minute.');
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      bad(res, 502, 'Could not reach Twilio to fetch the message.');
    }
  });

  router.post('/recipients/:rid/calls/:id/trust', requireManager, (req, res) => {
    const c = getCallById(db, req.recipient!.id, String(req.params.id));
    if (!c) return bad(res, 404, 'Call not found.');
    if (!visibleTo(req.recipient!, c)) return bad(res, 400, 'No details were kept for this call, by her choice, so its number cannot be saved from here.');
    const n = normalizeNumber(c.caller_number);
    if (!n) return bad(res, 400, 'This caller has no usable number to save.');
    if (n === req.recipient!.guardline_number || n === req.recipient!.real_number) return bad(res, 400, 'That is one of her own numbers, so it cannot be saved here.');
    const contact = { id: newId(), phone_number: n, name: str(req.body?.name, 60) ?? c.caller_name?.slice(0, 60) ?? 'Saved from a call', relationship: null, kind: 'trusted' as const };
    if (!addContact(db, req.recipient!.id, contact)) return bad(res, 409, 'That number is already saved.');
    res.status(201).json(contact);
  });

  router.get('/recipients/:rid/summary', (req, res) => res.json(getSummary(db, req.recipient!.id, Date.now(), req.recipient!.visibility === 'all')));

  // ── Saved numbers ──
  router.get('/recipients/:rid/contacts', (req, res) => res.json(getContacts(db, req.recipient!.id)));
  router.post('/recipients/:rid/contacts', requireManager, (req, res) => {
    const b = req.body ?? {};
    const phone_number = normalizeNumber(b.phone_number);
    const name = str(b.name, 60);
    if (!phone_number) return bad(res, 400, 'Please enter a phone number, like 555 123 4567.');
    if (!name) return bad(res, 400, 'Please enter a name.');
    const contact = { id: newId(), phone_number, name, relationship: str(b.relationship, 60), kind: b.kind === 'emergency' ? 'emergency' as const : 'trusted' as const };
    if (!addContact(db, req.recipient!.id, contact)) return bad(res, 409, 'That number is already saved.');
    res.status(201).json(contact);
  });
  router.delete('/recipients/:rid/contacts/:id', requireManager, (req, res) => {
    if (!removeContact(db, req.recipient!.id, String(req.params.id))) return bad(res, 404, 'Not found.');
    res.json({ ok: true });
  });

  // ── Facts ──
  router.get('/recipients/:rid/facts', requireManager, (req, res) => res.json(getSecurityContext(db, req.recipient!.id)));
  router.post('/recipients/:rid/facts', requireManager, (req, res) => {
    const fact = str(req.body?.fact, 200);
    if (!fact) return bad(res, 400, 'Please write the fact in 200 characters or fewer.');
    const entry = { id: newId(), fact, created_at: new Date().toISOString() };
    addSecurityFact(db, req.recipient!.id, entry);
    res.status(201).json(entry);
  });
  router.delete('/recipients/:rid/facts/:id', requireManager, (req, res) => {
    if (!removeSecurityFact(db, req.recipient!.id, String(req.params.id))) return bad(res, 404, 'Not found.');
    res.json({ ok: true });
  });

  // ── Alerts ──
  router.post('/recipients/:rid/alerts/test', async (req, res) => {
    const r = req.recipient!;
    const ok = await sendAlert(r, buildAlert('test', r)!, `${config.publicBaseUrl}/`);
    if (!ok) return bad(res, 502, isManager(req.session) ? 'The alert service did not accept the test. Check the topic and token.' : 'The test alert was not sent. The alert service did not accept it. Try again in a few minutes. If it keeps happening, ask the person who set up GuardLine to check it.');
    res.json({ ok: true });
  });

  // ── Setup ──
  const setupStatus = async (r: RecipientRow) => {
    const voiceUrl = `${config.publicBaseUrl}/voice/incoming`;
    let twilio_account: 'full' | 'trial' | 'unknown' = 'unknown';
    let number_found = false;
    let voice_url_ok = false;
    let fallback_set = !!r.fallback_set;
    try {
      twilio_account = await control.accountType();
      const n = await control.findNumber(r.guardline_number);
      if (n) {
        number_found = true;
        voice_url_ok = n.voiceUrl === voiceUrl;
        fallback_set = !!n.voiceFallbackUrl && !n.voiceFallbackUrl.startsWith(config.publicBaseUrl);
        if (fallback_set !== !!r.fallback_set) updateRecipient(db, r.id, { fallback_set: fallback_set ? 1 : 0 });
      }
    } catch (err) {
      console.error('Setup status check failed:', err instanceof Error ? err.message : err);
    }
    const summary = getSummary(db, r.id, Date.now(), r.visibility === 'all');
    return {
      twilio_account, number_found, voice_url_ok, fallback_set,
      fallback_twiml: fallbackTwiml(r.real_number, r.guardline_number),
      voice_url: voiceUrl,
      contacts: getContacts(db, r.id).length,
      consent_at: r.consent_at,
      last_call_at: summary.last_call_at,
    };
  };

  router.get('/recipients/:rid/setup/status', requireManager, async (req, res) => res.json(await setupStatus(req.recipient!)));

  router.post('/recipients/:rid/setup/connect-number', requireManager, async (req, res) => {
    const r = req.recipient!;
    try {
      const n = await control.findNumber(r.guardline_number);
      if (!n) return bad(res, 400, `That number is not in this server's Twilio account. Check the GuardLine number, or buy it in the Twilio Console first.`);
      await control.setVoiceUrl(n.sid, `${config.publicBaseUrl}/voice/incoming`);
    } catch (err) {
      console.error('connect-number failed:', err instanceof Error ? err.message : err);
      return bad(res, 502, 'Twilio did not accept the change. Check the Twilio keys on the server and try again.');
    }
    res.json(await setupStatus(getRecipient(db, r.id)!));
  });

  // Ring her from her GuardLine number to ask (with the family member beside her). purpose:
  // 'consent' (before the number goes live) or 'visibility' (before the family may see every call).
  router.post('/recipients/:rid/setup/call-her', requireManager, async (req, res) => {
    const r = req.recipient!;
    const purpose = req.body?.purpose === 'visibility' ? 'visibility' : 'consent';
    // Asking to see every call is not repeated for 30 days after she kept it as it is (PSYCH-SETUP-WALK M6).
    if (purpose === 'visibility' && r.declined_at) return bad(res, 409, `${r.label} said no to GuardLine, so there is nothing to share.`);
    if (purpose === 'visibility' && r.visibility_declined_at && Date.now() - Date.parse(r.visibility_declined_at) < 30 * 86400e3) {
      return bad(res, 409, `${r.label} chose to keep it as it is. You can ask again 30 days after that.`);
    }
    // Calls are placed on the operator's Twilio account, so a family owner gets a daily budget (spent only on a call we try to place).
    if (req.session!.role === 'owner' && !ownerCallBudget(req.session!.familyId!)) {
      return bad(res, 429, `That is ${OWNER_CALLS_PER_DAY} calls today. Try again tomorrow.`);
    }
    try {
      await control.placeCall({
        to: r.real_number,
        from: r.guardline_number,
        url: `${config.publicBaseUrl}/voice/setup-call?rid=${encodeURIComponent(r.id)}&purpose=${purpose}`,
      });
      noteSetupCall(r.guardline_number);
    } catch (err) {
      console.error('setup call failed:', err instanceof Error ? err.message : err);
      return bad(res, 502, 'Twilio could not place the call. Finish step 4 (connect the number) first, and check the Twilio account is upgraded.');
    }
    res.json({ ok: true, purpose });
  });

  // Turn screening on. Normally after she said yes on the setup call; `without_consent` is the
  // fallback: GuardLine then asks her on the first call it puts through cleanly.
  router.post('/recipients/:rid/go-live', requireManager, (req, res) => {
    const r = req.recipient!;
    if (r.declined_at) return bad(res, 409, `${r.label} said no. Talk with ${r.label} first, then turn GuardLine back on in Settings.`);
    if (!r.consent_at && req.body?.without_consent !== true) {
      return bad(res, 409, `${r.label} has not said yes yet. Use "Call ${r.label} now" in setup, or go live and let GuardLine ask on the first call.`);
    }
    res.json(toPublicRecipient(updateRecipient(db, r.id, { live_at: r.live_at ?? new Date().toISOString() })!));
  });

  router.post('/recipients/:rid/setup/auto-fallback', requireManager, async (req, res) => {
    const r = req.recipient!;
    try {
      const n = await control.findNumber(r.guardline_number);
      if (!n) return bad(res, 400, `That number is not in this server's Twilio account.`);
      if (r.fallback_flow_sid) {
        try { await control.deleteFallback(r.fallback_flow_sid); } catch { /* an old flow that is already gone */ }
      }
      const { flowSid } = await control.createFallback(n.sid, r.real_number, r.label, r.guardline_number);
      updateRecipient(db, r.id, { fallback_flow_sid: flowSid });
    } catch (err) {
      console.error('auto-fallback failed:', err instanceof Error ? err.message : err);
      return bad(res, 502, 'Twilio did not accept the automatic setup. Please use the manual steps below.');
    }
    res.json(await setupStatus(getRecipient(db, r.id)!));
  });

  return router;
}
