// Lane G2: several unrelated families on one install. Every /api route is tried as each owner
// against the other family's ids, and as the install admin against a family's ids.

import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import Database from 'better-sqlite3';
import { createApp } from '../src/index.js';
import { logCall, setVoicemail, addSecurityFact, addContact, getRecipient, hashCode, updateRecipient, newId, initDb, createRecipient } from '../src/db.js';
import { createFamily, getFamily, setRecipientFamily } from '../src/families.js';
import { makeDeps, addMargaret, ADMIN } from './helpers.js';
import { resetAuthFailures } from '../src/auth.js';
import { OWNER_CALLS_PER_DAY, PEOPLE_PER_FAMILY } from '../src/api.js';

beforeEach(() => resetAuthFailures());

const SECRET_WORDS = /Kevin|secret words|grandson Tim|\+1555|Margaret|Ruth|Pharmacy/;

/** Every route that names a person, with the ids it needs. */
const PERSON_ROUTES: [string, string][] = [
  ['get', '/api/recipients/RID'], ['patch', '/api/recipients/RID'], ['delete', '/api/recipients/RID'],
  ['post', '/api/recipients/RID/delete-data'], ['post', '/api/recipients/RID/family-code'], ['delete', '/api/recipients/RID/family-code'],
  ['get', '/api/recipients/RID/calls'], ['get', '/api/recipients/RID/calls/CALL'], ['post', '/api/recipients/RID/calls/CALL/test'],
  ['get', '/api/recipients/RID/calls/CALL/voicemail'], ['post', '/api/recipients/RID/calls/CALL/trust'], ['get', '/api/recipients/RID/summary'],
  ['get', '/api/recipients/RID/contacts'], ['post', '/api/recipients/RID/contacts'], ['delete', '/api/recipients/RID/contacts/CONTACT'],
  ['get', '/api/recipients/RID/facts'], ['post', '/api/recipients/RID/facts'], ['delete', '/api/recipients/RID/facts/FACT'],
  ['post', '/api/recipients/RID/alerts/test'], ['get', '/api/recipients/RID/setup/status'], ['post', '/api/recipients/RID/setup/connect-number'],
  ['post', '/api/recipients/RID/setup/call-her'], ['post', '/api/recipients/RID/go-live'], ['post', '/api/recipients/RID/setup/auto-fallback'],
];

type Person = { rid: string; call: string; contact: string; fact: string };

function seedPerson(db: Database.Database, name: string, n: number, familyId: string | null): Person {
  const r = addMargaret(db, { name, real_number: `+1555000${n}111`, guardline_number: `+1555000${n}222` });
  if (familyId) setRecipientFamily(db, r.id, familyId);
  const call = `CA${n}${newId().slice(0, 8)}`;
  logCall(db, {
    id: call, recipient_id: r.id, caller_number: `+1555999${n}000`, caller_name: 'Kevin', stated_relationship: null, stated_purpose: 'virus',
    knew_recipient_name: false, confidence_score: 0.02, risk_reasoning: 'Tech support', outcome: 'blocked', red_flags: ['remote access'],
    transcript: JSON.stringify([{ role: 'caller', text: 'secret words', timestamp: 'x' }]), created_at: new Date().toISOString(),
  });
  setVoicemail(db, call, `RE${n}0000000000000000000000000000001`.slice(0, 34), 9);
  const contact = newId();
  addContact(db, r.id, { id: contact, phone_number: `+1555888${n}000`, name: 'Pharmacy', relationship: null, kind: 'trusted' });
  const fact = newId();
  addSecurityFact(db, r.id, { id: fact, fact: 'grandson Tim', created_at: new Date().toISOString() });
  return { rid: r.id, call, contact, fact };
}

const fill = (path: string, p: Person) => path.replace('RID', p.rid).replace('CALL', p.call).replace('CONTACT', p.contact).replace('FACT', p.fact);
const cookieOf = (res: request.Response) => res.headers['set-cookie'][0].split(';')[0];

describe('owner role: families kept apart', () => {
  let deps: ReturnType<typeof makeDeps>;
  let app: ReturnType<typeof createApp>;
  let fa: { id: string; secret: string }, fb: { id: string; secret: string };
  let own: Person, a: Person, b: Person;
  let ownerA: string, ownerB: string, admin: string;

  beforeEach(async () => {
    deps = makeDeps();
    app = createApp(deps);
    const A = createFamily(deps.db, 'The Parks');
    const B = createFamily(deps.db, 'The Ortegas');
    fa = { id: A.family.id, secret: A.secret };
    fb = { id: B.family.id, secret: B.secret };
    own = seedPerson(deps.db, 'Ruth', 1, null);
    a = seedPerson(deps.db, 'Margaret', 2, fa.id);
    b = seedPerson(deps.db, 'Margaret', 3, fb.id);
    ownerA = cookieOf(await request(app).post('/api/login').send({ secret: fa.secret }));
    ownerB = cookieOf(await request(app).post('/api/login').send({ secret: fb.secret }));
    admin = cookieOf(await request(app).post('/api/login').send({ secret: ADMIN }));
  });

  it('an owner secret signs in as that family\'s owner', async () => {
    const me = await request(app).get('/api/me').set('Cookie', ownerA);
    expect(me.body).toEqual({ role: 'owner', familyId: fa.id, family_name: 'The Parks' });
  });

  it.each(PERSON_ROUTES)('owner A gets 404 on %s %s for family B, and nothing changes', async (method, path) => {
    const res = await (request(app) as any)[method](fill(path, b)).set('Cookie', ownerA).send({ fact: 'x', phone_number: '5551234567', name: 'X', confirm: 'x' });
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toMatch(SECRET_WORDS);
    expect(deps.control.placeCall).not.toHaveBeenCalled();
    expect(deps.control.deleteRecording).not.toHaveBeenCalled();
    expect(getRecipient(deps.db, b.rid)).not.toBeNull();
  });

  it.each(PERSON_ROUTES)('owner B gets 404 on %s %s for family A', async (method, path) => {
    const res = await (request(app) as any)[method](fill(path, a)).set('Cookie', ownerB).send({});
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toMatch(SECRET_WORDS);
  });

  it.each(PERSON_ROUTES)('the install admin gets 404 on %s %s for a family\'s person', async (method, path) => {
    const res = await (request(app) as any)[method](fill(path, a)).set('Cookie', admin).send({});
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toMatch(SECRET_WORDS);
    expect(getRecipient(deps.db, a.rid)).not.toBeNull();
  });

  it.each(PERSON_ROUTES)('an owner gets 404 on %s %s for the install\'s own person', async (method, path) => {
    const res = await (request(app) as any)[method](fill(path, own)).set('Cookie', ownerA).send({});
    expect(res.status).toBe(404);
  });

  it('the Bearer admin header cannot read a family either', async () => {
    const res = await request(app).get(`/api/recipients/${a.rid}/calls`).set('Authorization', `Bearer ${ADMIN}`);
    expect(res.status).toBe(404);
  });

  it('each lists only its own people', async () => {
    const ids = async (c: string) => (await request(app).get('/api/recipients').set('Cookie', c)).body.map((r: { id: string }) => r.id);
    expect(await ids(ownerA)).toEqual([a.rid]);
    expect(await ids(ownerB)).toEqual([b.rid]);
    expect(await ids(admin)).toEqual([own.rid]);
  });

  it('an owner reads and manages their own family: calls, facts, saved numbers, setup, family code', async () => {
    const calls = await request(app).get(`/api/recipients/${a.rid}/calls`).set('Cookie', ownerA);
    expect(calls.status).toBe(200);
    expect(calls.body[0].transcript[0].text).toBe('secret words');
    expect((await request(app).get(`/api/recipients/${a.rid}/facts`).set('Cookie', ownerA)).body[0].fact).toBe('grandson Tim');
    expect((await request(app).post(`/api/recipients/${a.rid}/facts`).set('Cookie', ownerA).send({ fact: 'dog is Biscuit' })).status).toBe(201);
    expect((await request(app).post(`/api/recipients/${a.rid}/contacts`).set('Cookie', ownerA).send({ phone_number: '5557770000', name: 'Doctor' })).status).toBe(201);
    expect((await request(app).get(`/api/recipients/${a.rid}/setup/status`).set('Cookie', ownerA)).status).toBe(200);
    expect((await request(app).post(`/api/recipients/${a.rid}/setup/call-her`).set('Cookie', ownerA).send({})).status).toBe(200);
    expect(deps.control.placeCall).toHaveBeenCalledOnce();
    expect((await request(app).patch(`/api/recipients/${a.rid}`).set('Cookie', ownerA).send({ preset: 'warn_more', label: 'Mum' })).body.label).toBe('Mum');
    const code = await request(app).post(`/api/recipients/${a.rid}/family-code`).set('Cookie', ownerA);
    expect(code.status).toBe(200);
    const fam = cookieOf(await request(app).post('/api/login').send({ secret: code.body.code }));
    expect((await request(app).get(`/api/recipients/${a.rid}/summary`).set('Cookie', fam)).status).toBe(200);
    expect((await request(app).get(`/api/recipients/${b.rid}/summary`).set('Cookie', fam)).status).toBe(404);
    // A family code is still not a manager.
    expect((await request(app).get(`/api/recipients/${a.rid}/facts`).set('Cookie', fam)).status).toBe(403);
    expect((await request(app).get('/api/family').set('Cookie', fam)).status).toBe(403);
  });

  it('a person an owner adds belongs to their family, and the admin cannot see them', async () => {
    const res = await request(app).post('/api/recipients').set('Cookie', ownerA)
      .send({ name: 'Joan', real_number: '5550004111', guardline_number: '5550004222' });
    expect(res.status).toBe(201);
    expect(getRecipient(deps.db, res.body.id)!.family_id).toBe(fa.id);
    expect((await request(app).get(`/api/recipients/${res.body.id}`).set('Cookie', admin)).status).toBe(404);
    expect((await request(app).get(`/api/recipients/${res.body.id}`).set('Cookie', ownerB)).status).toBe(404);
  });

  it('a family is limited in people and in setup calls (the operator pays)', async () => {
    for (let i = 1; i < PEOPLE_PER_FAMILY; i++) {
      const res = await request(app).post('/api/recipients').set('Cookie', ownerA)
        .send({ name: `P${i}`, real_number: `55560${String(i).padStart(2, '0')}111`, guardline_number: `55560${String(i).padStart(2, '0')}222` });
      expect(res.status).toBe(201);
    }
    expect((await request(app).post('/api/recipients').set('Cookie', ownerA).send({ name: 'One more', real_number: '5556999111', guardline_number: '5556999222' })).status).toBe(409);
    for (let i = 0; i < OWNER_CALLS_PER_DAY; i++) {
      expect((await request(app).post(`/api/recipients/${a.rid}/setup/call-her`).set('Cookie', ownerA).send({})).status).toBe(200);
    }
    expect((await request(app).post(`/api/recipients/${a.rid}/setup/call-her`).set('Cookie', ownerA).send({})).status).toBe(429);
    // Another family's budget is separate.
    expect((await request(app).post(`/api/recipients/${b.rid}/setup/call-her`).set('Cookie', ownerB).send({})).status).toBe(200);
  });

  it('install-wide routes: the server check is the admin\'s; families admin routes refuse owners and family codes', async () => {
    expect((await request(app).get('/api/doctor').set('Cookie', ownerA)).status).toBe(403);
    for (const [m, p] of [['get', '/api/families'], ['post', '/api/families'], ['patch', `/api/families/${fb.id}`], ['post', `/api/families/${fb.id}/owner-secret`], ['delete', `/api/families/${fb.id}`]]) {
      expect((await (request(app) as any)[m](p).set('Cookie', ownerA).send({ name: 'x', confirm: 'The Ortegas' })).status).toBe(403);
    }
    expect(getFamily(deps.db, fb.id)).not.toBeNull();
    expect((await request(app).get('/api/family').set('Cookie', admin)).status).toBe(403);
  });

  it('the admin sees family counts only, never names of people, numbers or calls', async () => {
    const res = await request(app).get('/api/families').set('Cookie', admin);
    expect(res.status).toBe(200);
    expect(res.body.map((f: { name: string }) => f.name)).toEqual(['The Parks', 'The Ortegas']);
    expect(res.body[0]).toMatchObject({ people: 1, live: 1, fallback_set: false, owner_reset_at: null });
    expect(JSON.stringify(res.body)).not.toMatch(SECRET_WORDS);
    expect(JSON.stringify(res.body)).not.toMatch(/owner_secret_hash|[0-9a-f]{64}/);
  });

  it('the admin creates a family and gets its owner secret once', async () => {
    const res = await request(app).post('/api/families').set('Cookie', admin).send({ name: 'The Kims' });
    expect(res.status).toBe(201);
    expect(res.body.owner_secret).toMatch(/^gl-owner-[A-Za-z0-9_-]{32}$/);
    const me = await request(app).get('/api/me').set('Cookie', cookieOf(await request(app).post('/api/login').send({ secret: res.body.owner_secret })));
    expect(me.body).toMatchObject({ role: 'owner', familyId: res.body.family.id });
    expect((await request(app).get('/api/families').set('Cookie', admin)).body).toHaveLength(3);
    expect((await request(app).post('/api/families').set('Cookie', admin).send({})).status).toBe(400);
  });

  it('migration: adopting the install\'s own people moves them into a family, out of the admin\'s reach', async () => {
    const res = await request(app).post('/api/families').set('Cookie', admin).send({ name: 'The Chens', adopt: [own.rid] });
    expect(res.status).toBe(201);
    expect(res.body.family.people).toBe(1);
    expect((await request(app).get(`/api/recipients/${own.rid}/calls`).set('Cookie', admin)).status).toBe(404);
    const owner = cookieOf(await request(app).post('/api/login').send({ secret: res.body.owner_secret }));
    expect((await request(app).get(`/api/recipients/${own.rid}/calls`).set('Cookie', owner)).body[0].transcript[0].text).toBe('secret words');
    // A person already in a family cannot be adopted (all or nothing).
    const again = await request(app).post('/api/families').set('Cookie', admin).send({ name: 'Grab', adopt: [a.rid] });
    expect(again.status).toBe(400);
    expect(getRecipient(deps.db, a.rid)!.family_id).toBe(fa.id);
    expect((await request(app).get('/api/families').set('Cookie', admin)).body.map((f: { name: string }) => f.name)).not.toContain('Grab');
  });

  it('a family code session ends when its person moves into a family', async () => {
    updateRecipient(deps.db, own.rid, { family_code_hash: hashCode('ABCD-EFGH-JKLM-NPQR') });
    const fam = cookieOf(await request(app).post('/api/login').send({ secret: 'ABCD-EFGH-JKLM-NPQR' }));
    expect((await request(app).get('/api/me').set('Cookie', fam)).status).toBe(200);
    setRecipientFamily(deps.db, own.rid, fa.id);
    expect((await request(app).get('/api/me').set('Cookie', fam)).status).toBe(401);
  });

  it('the owner rotates their own secret: the old one and other sessions stop, this session keeps going', async () => {
    const other = cookieOf(await request(app).post('/api/login').send({ secret: fa.secret }));
    const res = await request(app).post('/api/family/owner-secret').set('Cookie', ownerA);
    expect(res.status).toBe(200);
    const fresh = cookieOf(res);
    expect((await request(app).get('/api/me').set('Cookie', fresh)).status).toBe(200);
    expect((await request(app).get('/api/me').set('Cookie', other)).status).toBe(401);
    expect((await request(app).post('/api/login').send({ secret: fa.secret })).status).toBe(401);
    expect((await request(app).post('/api/login').send({ secret: res.body.owner_secret })).status).toBe(200);
    expect((await request(app).get('/api/family').set('Cookie', fresh)).body.owner_reset_at).toBeNull();
    // Family B is untouched.
    expect((await request(app).get('/api/me').set('Cookie', ownerB)).status).toBe(200);
  });

  it('an admin reset of the owner secret signs the owner out and is shown to the owner', async () => {
    const res = await request(app).post(`/api/families/${fa.id}/owner-secret`).set('Cookie', admin);
    expect(res.status).toBe(200);
    expect((await request(app).get('/api/me').set('Cookie', ownerA)).status).toBe(401);
    const owner = cookieOf(await request(app).post('/api/login').send({ secret: res.body.owner_secret }));
    expect((await request(app).get('/api/family').set('Cookie', owner)).body.owner_reset_at).toEqual(expect.any(String));
  });

  it('owner logout ends that family\'s owner sessions only', async () => {
    const other = cookieOf(await request(app).post('/api/login').send({ secret: fa.secret }));
    await request(app).post('/api/logout').set('Cookie', ownerA);
    expect((await request(app).get('/api/me').set('Cookie', other)).status).toBe(401);
    expect((await request(app).get('/api/me').set('Cookie', ownerB)).status).toBe(200);
    expect((await request(app).get('/api/me').set('Cookie', admin)).status).toBe(200);
  });

  it('the admin renames a family; unknown family ids are 404', async () => {
    expect((await request(app).patch(`/api/families/${fa.id}`).set('Cookie', admin).send({ name: 'Park family' })).body.name).toBe('Park family');
    expect((await request(app).patch('/api/families/nope').set('Cookie', admin).send({ name: 'x' })).status).toBe(404);
    expect((await request(app).post('/api/families/nope/owner-secret').set('Cookie', admin)).status).toBe(404);
  });

  it('removing a family needs its name, then deletes its people, calls and voice messages, and ends its sessions', async () => {
    updateRecipient(deps.db, a.rid, { fallback_flow_sid: 'FWa' });
    expect((await request(app).delete(`/api/families/${fa.id}`).set('Cookie', admin).send({ confirm: 'wrong' })).status).toBe(400);
    const res = await request(app).delete(`/api/families/${fa.id}`).set('Cookie', admin).send({ confirm: 'The Parks' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, people: 1, recordings: 1, fallbacks_left: 0 });
    expect(deps.control.deleteFallback).toHaveBeenCalledWith('FWa');
    expect(getRecipient(deps.db, a.rid)).toBeNull();
    expect((deps.db.prepare('SELECT COUNT(*) AS n FROM calls WHERE recipient_id = ?').get(a.rid) as { n: number }).n).toBe(0);
    expect(getFamily(deps.db, fa.id)).toBeNull();
    expect((await request(app).get('/api/me').set('Cookie', ownerA)).status).toBe(401);
    expect((await request(app).post('/api/login').send({ secret: fa.secret })).status).toBe(401);
    expect(getRecipient(deps.db, b.rid)).not.toBeNull();
  });

  const backupOf = async (cookie: string) => {
    const res = await request(app).get('/api/backup').set('Cookie', cookie).buffer(true)
      .parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); });
    expect(res.status).toBe(200);
    const copy = new Database(res.body as Buffer);
    const people = (copy.prepare('SELECT id FROM recipients').all() as { id: string }[]).map(r => r.id);
    const calls = (copy.prepare('SELECT recipient_id FROM calls').all() as { recipient_id: string }[]).map(r => r.recipient_id);
    const facts = (copy.prepare('SELECT recipient_id FROM security_context').all() as { recipient_id: string }[]).map(r => r.recipient_id);
    const contacts = (copy.prepare('SELECT recipient_id FROM whitelist').all() as { recipient_id: string }[]).map(r => r.recipient_id);
    const families = copy.prepare('SELECT id, owner_secret_hash FROM families').all() as { id: string; owner_secret_hash: string }[];
    const meta = (copy.prepare('SELECT key FROM meta').all() as { key: string }[]).map(r => r.key);
    copy.close();
    return { people, calls, facts, contacts, families, meta };
  };

  it('backups: the admin\'s holds only the install\'s own people, an owner\'s only that family', async () => {
    const adm = await backupOf(admin);
    expect(adm.people).toEqual([own.rid]);
    expect(adm.calls).toEqual([own.rid]);
    expect(adm.facts).toEqual([own.rid]);
    expect(adm.contacts).toEqual([own.rid]);
    expect(adm.families.every(f => f.owner_secret_hash.startsWith('removed-'))).toBe(true);
    expect(adm.meta).not.toContain('session_key');

    const oa = await backupOf(ownerA);
    expect(oa.people).toEqual([a.rid]);
    expect(oa.calls).toEqual([a.rid]);
    expect(oa.facts).toEqual([a.rid]);
    expect(oa.contacts).toEqual([a.rid]);
    expect(oa.families.map(f => f.id)).toEqual([fa.id]);
    expect(oa.families[0].owner_secret_hash.startsWith('removed-')).toBe(true);
    expect(oa.meta.some(k => k === 'session_key' || k.startsWith('logout_epoch:'))).toBe(false);
  });
});

describe('owner role: an install with no families works as before', () => {
  it('the admin manages its people exactly as before', async () => {
    const deps = makeDeps();
    const app = createApp(deps);
    const p = seedPerson(deps.db, 'Margaret', 5, null);
    const admin = cookieOf(await request(app).post('/api/login').send({ secret: ADMIN }));
    expect((await request(app).get(`/api/recipients/${p.rid}/calls`).set('Cookie', admin)).body[0].transcript[0].text).toBe('secret words');
    expect((await request(app).get(`/api/recipients/${p.rid}/facts`).set('Cookie', admin)).status).toBe(200);
    expect((await request(app).get('/api/families').set('Cookie', admin)).body).toEqual([]);
  });

  it('an old database gains the families table and keeps every person with the admin', () => {
    const db = new Database(':memory:');
    db.exec(`CREATE TABLE recipients (id TEXT PRIMARY KEY, name TEXT NOT NULL, label TEXT NOT NULL DEFAULT 'Mom', family_name TEXT NOT NULL DEFAULT '',
      real_number TEXT NOT NULL, guardline_number TEXT NOT NULL UNIQUE, route TEXT NOT NULL DEFAULT 'A', carrier TEXT, visibility TEXT NOT NULL DEFAULT 'concerns',
      alert_forwarded INTEGER NOT NULL DEFAULT 0, retention_days INTEGER NOT NULL DEFAULT 30, ntfy_server TEXT NOT NULL DEFAULT 'https://ntfy.sh', ntfy_topic TEXT NOT NULL,
      ntfy_token TEXT, consent_at TEXT, declined_at TEXT, fallback_set INTEGER NOT NULL DEFAULT 0, family_code_hash TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
    db.prepare("INSERT INTO recipients (id, name, real_number, guardline_number, ntfy_topic) VALUES ('r1', 'Old', '+15550001111', '+15550002222', 't')").run();
    initDb(db);
    initDb(db); // twice is harmless
    expect(getRecipient(db, 'r1')!.family_id).toBeNull();
    expect(db.prepare('SELECT COUNT(*) AS n FROM families').get()).toEqual({ n: 0 });
    const r = createRecipient(db, { name: 'New', label: 'Dad', family_name: '', real_number: '+15550003111', guardline_number: '+15550003222' });
    expect(r.family_id).toBeNull();
  });
});

describe('owner role: the admin\'s server check', () => {
  it('names the family, not the person, for a family\'s number', async () => {
    const { runDoctor } = await import('../src/doctor.js');
    const deps = makeDeps();
    const { family } = createFamily(deps.db, 'The Parks');
    const r = addMargaret(deps.db, { name: 'Margaret', label: 'Grandma Jo' });
    setRecipientFamily(deps.db, r.id, family.id);
    const checks = await runDoctor({ ...deps, fetchImpl: (async () => new Response('', { status: 401 })) as any, env: {} });
    const mine = checks.filter(c => c.name.startsWith('GuardLine number'));
    expect(mine).toHaveLength(1);
    expect(mine[0].name).toBe('GuardLine number for someone in The Parks');
    expect(JSON.stringify(checks)).not.toMatch(/Grandma Jo|Margaret|\+15550001111/);
    expect(mine[0].fix).toMatch(/owner of The Parks/);
  });
});
