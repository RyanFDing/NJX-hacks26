// Dashboard login, session cookies, per-person access, rate limits and Twilio webhook signatures.

import crypto from 'crypto';
import net from 'net';
import type { NextFunction, Request, Response } from 'express';
import twilio from 'twilio';
import type Database from 'better-sqlite3';
import type { Config } from './config.js';
import { getOrCreateMeta, getRecipient, getRecipientByFamilyCode } from './db.js';
import { getFamily, getFamilyByOwnerSecret } from './families.js';
import type { RecipientRow } from './types.js';

/**
 * admin: the install's operator (ADMIN_SECRET). Manages people with no family, creates and removes
 * families, never reads a family's calls or facts.
 * owner: one family's owner secret. Manages that family's people only.
 * family: a family code. Sees one person's calls, as she chose.
 */
export type Role = 'admin' | 'owner' | 'family';

export interface Session {
  role: Role;
  recipientId?: string;
  familyId?: string;
  /** Fingerprint of the secret the session was made with; changing that secret ends the session. */
  ver: string;
  exp: number;
}

declare module 'express-serve-static-core' {
  interface Request {
    session?: Session;
  }
}

const COOKIE = 'gl_session';
const SESSION_MS = 7 * 86400e3;

// The signing key is random and kept in the database, never derived from ADMIN_SECRET, so a
// family member holding their own cookie cannot use it to guess the admin password offline.
const keys = new WeakMap<Database.Database, Buffer>();
function sessionKey(db: Database.Database): Buffer {
  let k = keys.get(db);
  if (!k) {
    k = Buffer.from(getOrCreateMeta(db, 'session_key', () => crypto.randomBytes(32).toString('base64')), 'base64');
    keys.set(db, k);
  }
  return k;
}

function mac(db: Database.Database, data: string): string {
  return crypto.createHmac('sha256', sessionKey(db)).update(data).digest('base64url');
}

/**
 * Signing out ends every session of that role (or that person's family code), so a copied cookie
 * stops working at logout (security review 2 L1).
 * shortcut: logout signs out every device of that role or person, not just this one; per-device
 * revocation needs a sessions table, add one if families complain about being signed out.
 */
type Who = Pick<Session, 'role' | 'recipientId' | 'familyId'>;

function epochKey(s: Who): string {
  if (s.role === 'admin') return 'logout_epoch:admin';
  if (s.role === 'owner') return `logout_epoch:owner:${s.familyId ?? ''}`;
  return `logout_epoch:family:${s.recipientId ?? ''}`;
}
function logoutEpoch(db: Database.Database, s: Who): string {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(epochKey(s)) as { value: string } | undefined;
  return row?.value ?? '0';
}
export function revokeSessions(db: Database.Database, s: Who): void {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(epochKey(s), crypto.randomBytes(9).toString('base64url'));
}

/**
 * Admin sessions end when ADMIN_SECRET changes; owner sessions when that family's owner secret is
 * replaced or the family is removed; family sessions when their code is replaced or removed, or
 * their person moves to another family. All end at logout.
 */
function currentVer(db: Database.Database, config: Config, s: Who): string | null {
  if (s.role === 'admin') return mac(db, `admin:${config.adminSecret}:${logoutEpoch(db, s)}`).slice(0, 16);
  if (s.role === 'owner') {
    const f = s.familyId ? getFamily(db, s.familyId) : null;
    if (!f) return null;
    return mac(db, `owner:${f.id}:${f.owner_secret_hash}:${logoutEpoch(db, s)}`).slice(0, 16);
  }
  const r = s.recipientId ? getRecipient(db, s.recipientId) : null;
  if (!r?.family_code_hash) return null;
  return mac(db, `family:${r.family_code_hash}:${r.family_id ?? ''}:${logoutEpoch(db, s)}`).slice(0, 16);
}

export function makeSessionToken(s: Who, db: Database.Database, config: Config, now = Date.now()): string {
  const ver = currentVer(db, config, s) ?? '';
  const payload = Buffer.from(JSON.stringify({ ...s, ver, exp: now + SESSION_MS })).toString('base64url');
  return `${payload}.${mac(db, payload)}`;
}

export function readSessionToken(token: string | undefined, db: Database.Database, config: Config, now = Date.now()): Session | null {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = mac(db, payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Session;
    if (typeof s.exp !== 'number' || s.exp < now) return null;
    if (s.role !== 'admin' && s.role !== 'owner' && s.role !== 'family') return null;
    const ver = currentVer(db, config, s);
    if (!ver || s.ver !== ver) return null;
    return s;
  } catch {
    return null;
  }
}

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

export function cookieHeader(token: string, config: Config, maxAgeMs = SESSION_MS): string {
  const secure = config.publicBaseUrl.startsWith('https://') ? '; Secure' : '';
  return `${COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(maxAgeMs / 1000)}${secure}`;
}

// ── Client addresses ─────────────────────────────────────────────────────────

/**
 * The key one client is limited by: an IPv4 address as is, an IPv6 address by its /64, since one
 * home or server is usually given a whole /64 (security review 2 H3, M2).
 */
export function addressKey(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  const bare = ip.split('%')[0];
  if (!net.isIPv6(bare)) return ip;
  const [head, tail] = bare.split('::');
  const left = head ? head.split(':') : [];
  const right = tail === undefined ? [] : tail ? tail.split(':') : [];
  const rightGroups = right.reduce((n, g) => n + (g.includes('.') ? 2 : 1), 0);
  const groups = [...left, ...Array(Math.max(0, 8 - left.length - rightGroups)).fill('0'), ...right];
  return `${groups.slice(0, 4).map(g => parseInt(g, 16).toString(16)).join(':')}::/64`;
}

/**
 * A map of per-address counters that can never grow past `max` entries or block the event loop:
 * expired entries are pruned on an unref'd timer, and when full the oldest entry is dropped.
 */
const MAX_TRACKED = 10_000;
const PRUNE_MS = 60_000;
type Counter = { count: number; reset: number };
function counterMap(): Map<string, Counter> {
  const m = new Map<string, Counter>();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of m) if (v.reset <= now) m.delete(k);
  }, PRUNE_MS).unref();
  return m;
}
function bump(m: Map<string, Counter>, key: string, windowMs: number, now: number): Counter {
  let c = m.get(key);
  if (!c || c.reset <= now) {
    c = { count: 0, reset: now + windowMs };
    m.delete(key);
    if (m.size >= MAX_TRACKED) m.delete(m.keys().next().value!);
    m.set(key, c);
  }
  c.count++;
  return c;
}

// ── Failed sign-ins ──────────────────────────────────────────────────────────
// One budget per address (/64 for IPv6) for both the login form and Bearer headers: 10 wrong
// secrets in 15 minutes, and 100 from everyone together, so many addresses cannot add up to an
// unlimited guess rate (security review 2 M2). A correct Bearer secret gets through an ordinary lockout but not the hard ceiling (see below);
// the login form is (a stranger can lock the dashboard, never the calls).
// shortcut: in memory, per process (one machine).
const FAIL_WINDOW_MS = 15 * 60_000;
const FAIL_MAX = 10;
const GLOBAL_FAIL_MAX = 100;
const failures = counterMap();
let globalFailures: Counter = { count: 0, reset: 0 };

function clientIp(req: Request): string {
  return addressKey(req.ip || req.socket.remoteAddress);
}

/** For tests. */
export function resetAuthFailures(): void {
  failures.clear();
  globalFailures = { count: 0, reset: 0 };
}

export function authBlocked(req: Request, now = Date.now()): boolean {
  if (globalFailures.reset > now && globalFailures.count >= GLOBAL_FAIL_MAX) return true;
  const f = failures.get(clientIp(req));
  return !!f && f.reset > now && f.count >= FAIL_MAX;
}

/**
 * Past this many wrong secrets from one address, or the global ceiling, even the correct Bearer
 * secret is refused, so a locked-out address cannot keep guessing and learn the answer from a 200
 * (security review 2 verify, MAJOR 2). Below it, the owner who mistyped a few times still gets in.
 */
const HARD_FAIL_MAX = 30;
export function authHardBlocked(req: Request, now = Date.now()): boolean {
  if (globalFailures.reset > now && globalFailures.count >= GLOBAL_FAIL_MAX) return true;
  const f = failures.get(clientIp(req));
  return !!f && f.reset > now && f.count >= HARD_FAIL_MAX;
}

export function noteAuthFailure(req: Request, now = Date.now()): void {
  bump(failures, clientIp(req), FAIL_WINDOW_MS, now);
  if (globalFailures.reset <= now) globalFailures = { count: 0, reset: now + FAIL_WINDOW_MS };
  globalFailures.count++;
}

/** Check a login secret: the admin password, a family's owner secret, or a family code. */
export function login(secret: unknown, db: Database.Database, config: Config): Who | null {
  if (typeof secret !== 'string' || !secret || secret.length > 200) return null;
  if (safeEqual(secret, config.adminSecret)) return { role: 'admin' };
  const f = getFamilyByOwnerSecret(db, secret.trim());
  if (f) return { role: 'owner', familyId: f.id };
  const r = getRecipientByFamilyCode(db, secret.trim());
  if (r) return { role: 'family', recipientId: r.id };
  return null;
}

export function sessionMiddleware(db: Database.Database, config: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    const auth = req.headers.authorization;
    if (auth?.startsWith('Bearer ')) {
      // A correct secret works through an ordinary lockout (Azure deploy finding), but every wrong
      // one is counted, even while locked, and past the hard ceiling nothing gets in.
      const right = safeEqual(auth.slice(7), config.adminSecret);
      if (authHardBlocked(req) || (!right && authBlocked(req))) {
        if (!right) noteAuthFailure(req);
        res.status(429).json({ error: 'Too many tries. Wait 15 minutes.' });
        return;
      }
      if (!right) {
        noteAuthFailure(req);
        res.status(401).json({ error: 'Please sign in.' });
        return;
      }
      req.session = { role: 'admin', ver: '', exp: Date.now() + 60_000 };
    } else {
      req.session = readSessionToken(readCookie(req, COOKIE), db, config) ?? undefined;
      if (req.method === 'POST' && /^\/logout\/?$/i.test(req.path) && req.session) {
        try { revokeSessions(db, req.session); } catch (err) { console.error('Could not end the sessions at logout:', err instanceof Error ? err.message : err); }
      }
    }
    next();
  };
}

export function requireSession(req: Request, res: Response, next: NextFunction): void {
  if (!req.session) {
    res.status(401).json({ error: 'Please sign in.' });
    return;
  }
  next();
}

/** The install admin only: install-wide settings and the list of families. */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.session?.role !== 'admin') {
    res.status(403).json({ error: 'Only the admin can do that.' });
    return;
  }
  next();
}

/**
 * The person who manages a protected person: the admin for the install's own people, the owner
 * for their family's. Use after the /recipients/:rid loader, which has already checked canAccess,
 * so an admin here can only be looking at a person with no family.
 */
export function requireManager(req: Request, res: Response, next: NextFunction): void {
  if (!isManager(req.session)) {
    res.status(403).json({ error: 'Only the person who set up GuardLine can do that.' });
    return;
  }
  next();
}

export function isManager(s: Session | undefined): boolean {
  return s?.role === 'admin' || s?.role === 'owner';
}

/**
 * Whether this session may see this person at all. The admin sees only people with no family;
 * an owner only their family's people; a family code only its own person.
 */
export function canAccess(s: Session | undefined, r: Pick<RecipientRow, 'id' | 'family_id'>): boolean {
  if (!s) return false;
  if (s.role === 'admin') return !r.family_id;
  if (s.role === 'owner') return !!s.familyId && r.family_id === s.familyId;
  return s.recipientId === r.id;
}

/**
 * Reject cross-site writes: browsers send Origin on POST/PATCH/DELETE; if present it must be ours.
 * (SameSite=Strict already keeps the cookie off cross-site requests; this is a second lock.)
 */
export function sameOriginWrites(config: Config) {
  const allowed = new URL(config.publicBaseUrl).origin;
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    const origin = req.headers.origin;
    // Only our own public origin: the request's Host header is not trusted (security review 2 L5).
    if (origin && origin !== allowed) {
      res.status(403).json({ error: 'Cross-site request refused.' });
      return;
    }
    next();
  };
}

// ── Rate limiting ────────────────────────────────────────────────────────────
// shortcut: in-memory fixed windows, per process; fine for the single machine GuardLine runs on.
// Move to a shared store if it ever runs on more than one machine.

export function rateLimit(opts: { windowMs: number; max: number; message?: string }) {
  const hits = counterMap();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const h = bump(hits, addressKey(req.ip || req.socket.remoteAddress), opts.windowMs, now);
    if (h.count > opts.max) {
      res.setHeader('Retry-After', Math.ceil((h.reset - now) / 1000));
      res.status(429).json({ error: opts.message ?? 'Too many requests. Please wait a minute.' });
      return;
    }
    next();
  };
}

// ── Twilio webhook signatures ────────────────────────────────────────────────

/** Rejects any /voice request that is not signed by Twilio for exactly our public URL. */
let lastSignatureWarning = 0;

export function twilioSignature(config: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    const signature = req.headers['x-twilio-signature'];
    const url = config.publicBaseUrl + req.originalUrl;
    const ok = typeof signature === 'string'
      && twilio.validateRequest(config.twilioAuthToken, signature, url, req.body ?? {});
    if (!ok) {
      // Log (at most once a minute): a wrong PUBLIC_BASE_URL makes every real call fail here,
      // which silently turns screening off while the fallback still rings her.
      const now = Date.now();
      if (now - lastSignatureWarning > 60_000) {
        lastSignatureWarning = now;
        console.warn(`Twilio signature check failed for ${url}${typeof signature === 'string' ? '' : ' (no signature header)'}. If this is a real Twilio call, PUBLIC_BASE_URL must be exactly the address set in Twilio.`);
      }
      res.status(403).type('text/plain').send('Forbidden');
      return;
    }
    next();
  };
}
