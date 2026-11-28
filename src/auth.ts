// Dashboard login, session cookies, per-person access, rate limits and Twilio webhook signatures.

import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import twilio from 'twilio';
import type Database from 'better-sqlite3';
import type { Config } from './config.js';
import { getRecipientByFamilyCode } from './db.js';

export interface Session {
  role: 'admin' | 'family';
  recipientId?: string;
  exp: number;
}

declare module 'express-serve-static-core' {
  interface Request {
    session?: Session;
  }
}

const COOKIE = 'gl_session';
const SESSION_MS = 7 * 86400e3;

function key(config: Config): Buffer {
  // Changing ADMIN_SECRET signs everyone out.
  return crypto.createHash('sha256').update(`guardline-session:${config.adminSecret}`).digest();
}

function sign(payload: string, config: Config): string {
  return crypto.createHmac('sha256', key(config)).update(payload).digest('base64url');
}

export function makeSessionToken(s: Omit<Session, 'exp'>, config: Config, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ ...s, exp: now + SESSION_MS })).toString('base64url');
  return `${payload}.${sign(payload, config)}`;
}

export function readSessionToken(token: string | undefined, config: Config, now = Date.now()): Session | null {
  if (!token) return null;
  const [payload, mac] = token.split('.');
  if (!payload || !mac) return null;
  const expected = sign(payload, config);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Session;
    if (typeof s.exp !== 'number' || s.exp < now) return null;
    if (s.role !== 'admin' && s.role !== 'family') return null;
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

/** Check a login secret: the admin password or a family code. */
export function login(secret: unknown, db: Database.Database, config: Config): Omit<Session, 'exp'> | null {
  if (typeof secret !== 'string' || !secret || secret.length > 200) return null;
  if (safeEqual(secret, config.adminSecret)) return { role: 'admin' };
  const r = getRecipientByFamilyCode(db, secret.trim());
  if (r) return { role: 'family', recipientId: r.id };
  return null;
}

export function sessionMiddleware(config: Config) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const auth = req.headers.authorization;
    if (auth?.startsWith('Bearer ') && safeEqual(auth.slice(7), config.adminSecret)) {
      req.session = { role: 'admin', exp: Date.now() + 60_000 };
    } else {
      req.session = readSessionToken(readCookie(req, COOKIE), config) ?? undefined;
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
export function twilioSignature(config: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    const signature = req.headers['x-twilio-signature'];
    const url = config.publicBaseUrl + req.originalUrl;
    const ok = typeof signature === 'string'
      && twilio.validateRequest(config.twilioAuthToken, signature, url, req.body ?? {});
    if (!ok) {
      res.status(403).type('text/plain').send('Forbidden');
      return;
    }
    next();
  };
}
