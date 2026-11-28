// Dashboard login, session cookies, per-person access, rate limits and Twilio webhook signatures.

import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import twilio from 'twilio';
import type Database from 'better-sqlite3';
import type { Config } from './config.js';
import { getOrCreateMeta, getRecipient, getRecipientByFamilyCode } from './db.js';

export interface Session {
  role: 'admin' | 'family';
  recipientId?: string;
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

/** Admin sessions end when ADMIN_SECRET changes; family sessions end when their code is replaced or removed. */
function currentVer(db: Database.Database, config: Config, role: Session['role'], recipientId?: string): string | null {
  if (role === 'admin') return mac(db, `admin:${config.adminSecret}`).slice(0, 16);
  const r = recipientId ? getRecipient(db, recipientId) : null;
  if (!r?.family_code_hash) return null;
  return mac(db, `family:${r.family_code_hash}`).slice(0, 16);
}

export function makeSessionToken(s: Pick<Session, 'role' | 'recipientId'>, db: Database.Database, config: Config, now = Date.now()): string {
  const ver = currentVer(db, config, s.role, s.recipientId) ?? '';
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
    if (s.role !== 'admin' && s.role !== 'family') return null;
    const ver = currentVer(db, config, s.role, s.recipientId);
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

// ── Failed sign-ins ──────────────────────────────────────────────────────────
// One budget per address for both the login form and Bearer headers: 10 wrong secrets in 15 minutes.
// shortcut: in memory, per process (one machine).
const FAIL_WINDOW_MS = 15 * 60_000;
const FAIL_MAX = 10;
const failures = new Map<string, { count: number; reset: number }>();

function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

/** For tests. */
export function resetAuthFailures(): void {
  failures.clear();
}

export function authBlocked(req: Request, now = Date.now()): boolean {
  const f = failures.get(clientIp(req));
  return !!f && f.reset > now && f.count >= FAIL_MAX;
}

export function noteAuthFailure(req: Request, now = Date.now()): void {
  const ip = clientIp(req);
  let f = failures.get(ip);
  if (!f || f.reset <= now) {
    f = { count: 0, reset: now + FAIL_WINDOW_MS };
    failures.set(ip, f);
    if (failures.size > 10_000) for (const [k, v] of failures) if (v.reset <= now) failures.delete(k);
  }
  f.count++;
}

/** Check a login secret: the admin password or a family code. */
export function login(secret: unknown, db: Database.Database, config: Config): Pick<Session, 'role' | 'recipientId'> | null {
  if (typeof secret !== 'string' || !secret || secret.length > 200) return null;
  if (safeEqual(secret, config.adminSecret)) return { role: 'admin' };
  const r = getRecipientByFamilyCode(db, secret.trim());
  if (r) return { role: 'family', recipientId: r.id };
  return null;
}

export function sessionMiddleware(db: Database.Database, config: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    const auth = req.headers.authorization;
    if (auth?.startsWith('Bearer ')) {
      if (authBlocked(req)) {
        res.status(429).json({ error: 'Too many tries. Wait 15 minutes.' });
        return;
      }
      if (!safeEqual(auth.slice(7), config.adminSecret)) {
        noteAuthFailure(req);
        res.status(401).json({ error: 'Please sign in.' });
        return;
      }
      req.session = { role: 'admin', ver: '', exp: Date.now() + 60_000 };
    } else {
      req.session = readSessionToken(readCookie(req, COOKIE), db, config) ?? undefined;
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

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.session?.role !== 'admin') {
    res.status(403).json({ error: 'Only the admin can do that.' });
    return;
  }
  next();
}

/** Whether this session may see this person. Family sessions see only their own. */
export function canAccess(s: Session | undefined, recipientId: string): boolean {
  if (!s) return false;
  return s.role === 'admin' || s.recipientId === recipientId;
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
    if (origin && origin !== allowed && origin !== `${req.protocol}://${req.headers.host}`) {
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
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    let h = hits.get(ip);
    if (!h || h.reset <= now) {
      h = { count: 0, reset: now + opts.windowMs };
      hits.set(ip, h);
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    }
    h.count++;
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
