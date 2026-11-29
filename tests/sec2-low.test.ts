import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/index.js';
import { getRecipient, updateRecipient, hashCode } from '../src/db.js';
import { isInternalHost } from '../src/api.js';
import { makeDeps, addMargaret, twilioSign, ADMIN, BASE } from './helpers.js';
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';

function post(app: any, p: string, params: Record<string, string>) {
  return request(app).post(p).type('form').send(params).set('X-Twilio-Signature', twilioSign(p, params));
}

describe('security review 2, lows', () => {
  let deps: ReturnType<typeof makeDeps>;
  let app: ReturnType<typeof createApp>;
  let rid: string;
  beforeEach(() => {
    deps = makeDeps();
    app = createApp(deps);
    rid = addMargaret(deps.db).id;
  });
  const admin = (r: request.Test) => r.set('Authorization', `Bearer ${ADMIN}`).set('Origin', BASE);

  it('L2: a replayed consent or visibility answer applies once per CallSid', async () => {
    const p = `/voice/consent?rid=${rid}&via=setup`;
    const params = { CallSid: 'CAreplay1', Digits: '1' };
    await post(app, p, params);
    expect(getRecipient(deps.db, rid)!.consent_at).toBeTruthy();
    updateRecipient(deps.db, rid, { consent_at: null });
    await post(app, p, params); // replay
    expect(getRecipient(deps.db, rid)!.consent_at).toBeNull();
    await post(app, p, { CallSid: 'CAreplay2', Digits: '1' }); // a new call applies
    expect(getRecipient(deps.db, rid)!.consent_at).toBeTruthy();

    const v = `/voice/visibility?rid=${rid}`;
    await post(app, v, { CallSid: 'CAv1', Digits: '1' });
    expect(getRecipient(deps.db, rid)!.visibility).toBe('all');
    updateRecipient(deps.db, rid, { visibility: 'concerns' });
    await post(app, v, { CallSid: 'CAv1', Digits: '1' });
    expect(getRecipient(deps.db, rid)!.visibility).toBe('concerns');
  });

  it('L3: family sessions get 403 on facts and setup/status; admin still works', async () => {
    updateRecipient(deps.db, rid, { family_code_hash: hashCode('ABCD-EFGH-JKLM-NPQR') });
    const login = await request(app).post('/api/login').set('Origin', BASE).send({ secret: 'ABCD-EFGH-JKLM-NPQR' });
    const cookie = login.headers['set-cookie'];
    for (const u of ['facts', 'setup/status']) {
      expect((await request(app).get(`/api/recipients/${rid}/${u}`).set('Cookie', cookie)).status).toBe(403);
      expect((await admin(request(app).get(`/api/recipients/${rid}/${u}`))).status).toBe(200);
    }
  });

  it('L4: the backup copy has no session_key', async () => {
    await admin(request(app).get('/api/me')); // makes sure a session key exists
    deps.db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('session_key', ?)").run(Buffer.from('k'.repeat(32)).toString('base64'));
    const key = deps.db.prepare("SELECT 1 FROM meta WHERE key = 'session_key'").get();
    const res = await admin(request(app).get('/api/backup')).buffer(true).parse((r, cb) => { const c: Buffer[] = []; r.on('data', d => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); });
    expect(res.status).toBe(200);
    const f = path.join(os.tmpdir(), `sec2-low-${Date.now()}.db`);
    fs.writeFileSync(f, res.body);
    const copy = new Database(f, { readonly: true });
    expect(copy.prepare("SELECT 1 FROM meta WHERE key = 'session_key'").get()).toBeUndefined();
    // Not left in free pages either: the key's value appears nowhere in the file (no VACUUM needed).
    const value = (deps.db.prepare("SELECT value FROM meta WHERE key = 'session_key'").get() as { value?: string } | undefined)?.value;
    expect(value).toBeTruthy();
    expect((res.body as Buffer).includes(Buffer.from(String(value)))).toBe(false);
    expect(copy.prepare('SELECT COUNT(*) AS n FROM recipients').get()).toEqual({ n: 1 });
    copy.close(); fs.rmSync(f);
    if (key) expect(deps.db.prepare("SELECT 1 FROM meta WHERE key = 'session_key'").get()).toBeTruthy(); // the live one is kept
  });

  it('L6: deploy-fly.sh stops when fly secrets list fails', () => {
    const sh = fs.readFileSync('scripts/deploy-fly.sh', 'utf8');
    expect(sh).toMatch(/secrets list[^\n]*2>\/dev\/null\)" \|\| fail/);
    expect(sh).not.toMatch(/secrets list[^\n]*\|\| true/);
  });

  it('L7: a database error in /voice/incoming rings her instead of a 500', async () => {
    const ok = await post(app, '/voice/incoming', { CallSid: 'CA1', From: '+15559990000', To: '+15550002222' });
    expect(ok.status).toBe(200);
    deps.db.exec('DROP TABLE recipients');
    const res = await post(app, '/voice/incoming', { CallSid: 'CA2', From: '+15559990000', To: '+15550002222' });
    expect(res.status).toBe(200);
    expect(res.text).toContain('<Number>+15550001111</Number>');
    // A number never seen: Twilio's own fallback (503), still never a 500.
    const other = await post(app, '/voice/incoming', { CallSid: 'CA3', From: '+15559990000', To: '+15550003333' });
    expect(other.status).toBe(503);
  });

  it('L8: her own GuardLine number failing STIR is screened, not trusted as the loop guard', async () => {
    const p = { CallSid: 'CA8', From: '+15550002222', To: '+15550002222' };
    const trusted = await post(app, '/voice/incoming', p);
    expect(trusted.text).toContain('<Record');
    const failed = await post(app, '/voice/incoming', { ...p, CallSid: 'CA9', StirVerstat: 'TN-Validation-Failed-A' });
    expect(failed.text).toContain('<Stream');
  });

  it('L9: ntfy_server rejects internal addresses', async () => {
    for (const bad of ['localhost', '127.0.0.1', '10.1.2.3', '192.168.0.5', '172.16.0.1', '169.254.169.254', '[::1]', '[fd00::1]', '[::ffff:127.0.0.1]', 'ntfy.internal', 'printer.local', 'metadata']) {
      const r = await admin(request(app).patch(`/api/recipients/${rid}`)).send({ ntfy_server: `https://${bad}` });
      expect(r.status, bad).toBe(400);
    }
    const ok = await admin(request(app).patch(`/api/recipients/${rid}`)).send({ ntfy_server: 'https://ntfy.example.com' });
    expect(ok.status).toBe(200);
    expect(isInternalHost('8.8.8.8')).toBe(false);
  });
});
