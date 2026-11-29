import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/index.js';
import { logCall, setVoicemail, updateRecipient, hashCode, getContacts } from '../src/db.js';
import { makeDeps, addMargaret, ADMIN, BASE } from './helpers.js';
import { resetAuthFailures } from '../src/auth.js';

beforeEach(() => resetAuthFailures());

const ROUTES: [string, string][] = [
  ['get', '/api/me'], ['get', '/api/recipients'], ['post', '/api/recipients'], ['get', '/api/recipients/RID'],
  ['patch', '/api/recipients/RID'], ['delete', '/api/recipients/RID'], ['post', '/api/recipients/RID/delete-data'],
  ['post', '/api/recipients/RID/family-code'], ['get', '/api/recipients/RID/calls'], ['get', '/api/recipients/RID/calls/CA1'],
  ['get', '/api/recipients/RID/calls/CA1/voicemail'], ['post', '/api/recipients/RID/calls/CA1/trust'], ['get', '/api/recipients/RID/summary'],
  ['get', '/api/recipients/RID/contacts'], ['post', '/api/recipients/RID/contacts'], ['get', '/api/recipients/RID/facts'],
  ['post', '/api/recipients/RID/facts'], ['post', '/api/recipients/RID/alerts/test'], ['get', '/api/recipients/RID/setup/status'],
  ['post', '/api/recipients/RID/setup/connect-number'], ['get', '/api/forwarding-codes'],
];

describe('API security (slice 2)', () => {
  let deps: ReturnType<typeof makeDeps>;
  let app: ReturnType<typeof createApp>;
  let rid: string;

  beforeEach(() => {
    deps = makeDeps();
    app = createApp(deps);
    rid = addMargaret(deps.db).id;
    logCall(deps.db, {
      id: 'CA1', recipient_id: rid, caller_number: '+15559990000', caller_name: 'Kevin', stated_relationship: null, stated_purpose: 'virus',
      knew_recipient_name: false, confidence_score: 0.02, risk_reasoning: 'Tech support', outcome: 'blocked', red_flags: ['remote access'],
      transcript: JSON.stringify([{ role: 'caller', text: 'secret words', timestamp: 'x' }]), created_at: new Date().toISOString(),
    });
    setVoicemail(deps.db, 'CA1', 'RE00000000000000000000000000000001', 9);
  });

  it.each(ROUTES)('unauthenticated %s %s gets 401 and no data', async (method, path) => {
    const res = await (request(app) as any)[method](path.replace('RID', rid)).send({});
    expect(res.status).toBe(401);
    expect(JSON.stringify(res.body)).not.toMatch(/Kevin|secret words|Margaret|\+1555/);
    expect(deps.control.deleteRecording).not.toHaveBeenCalled();
  });

  it('a wrong password is refused and a right one signs in with a safe cookie', async () => {
    expect((await request(app).post('/api/login').send({ secret: 'nope' })).status).toBe(401);
    const res = await request(app).post('/api/login').send({ secret: ADMIN });
    expect(res.status).toBe(200);
    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Secure/);
    const me = await request(app).get('/api/me').set('Cookie', cookie.split(';')[0]);
    expect(me.body).toEqual({ role: 'admin' });
  });

  it('a tampered cookie is refused', async () => {
    const res = await request(app).post('/api/login').send({ secret: ADMIN });
    const [name, value] = res.headers['set-cookie'][0].split(';')[0].split('=');
    const [payload] = decodeURIComponent(value).split('.');
    const forged = Buffer.from(JSON.stringify({ role: 'admin', exp: Date.now() + 1e9 })).toString('base64url');
    expect(forged).not.toBe(payload);
    expect((await request(app).get('/api/me').set('Cookie', `${name}=${forged}.${decodeURIComponent(value).split('.')[1]}`)).status).toBe(401);
  });

  it('login is rate limited', async () => {
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await request(app).post('/api/login').send({ secret: `wrong${i}` })).status;
    expect(last).toBe(429);
  });

  it('a family code sees only its own person', async () => {
    const other = addMargaret(deps.db, { name: 'Walter', guardline_number: '+15550003333' });
    updateRecipient(deps.db, rid, { family_code_hash: hashCode('ABCD-EFGH-JKLM-NPQR') });
    const login = await request(app).post('/api/login').send({ secret: 'ABCD-EFGH-JKLM-NPQR' });
    expect(login.body).toEqual({ role: 'family', recipientId: rid });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const list = await request(app).get('/api/recipients').set('Cookie', cookie);
    expect(list.body.map((r: any) => r.id)).toEqual([rid]);
    expect((await request(app).get(`/api/recipients/${other.id}/calls`).set('Cookie', cookie)).status).toBe(404);
    expect((await request(app).get(`/api/recipients/${rid}/calls`).set('Cookie', cookie)).status).toBe(200);
    expect((await request(app).post('/api/recipients').set('Cookie', cookie).send({})).status).toBe(403);
    expect((await request(app).delete(`/api/recipients/${rid}`).set('Cookie', cookie)).status).toBe(403);
  });

  it('wrong Bearer passwords count toward the same sign-in limit (security M1)', async () => {
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await request(app).get('/api/me').set('Authorization', `Bearer wrong-${i}`)).status;
    expect(last).toBe(429);
    expect((await request(app).post('/api/login').send({ secret: ADMIN })).status).toBe(429);
  });

  it('a family session ends when the code is replaced or removed (security M3)', async () => {
    updateRecipient(deps.db, rid, { family_code_hash: hashCode('ABCD-EFGH-JKLM-NPQR') });
    const login = await request(app).post('/api/login').send({ secret: 'ABCD-EFGH-JKLM-NPQR' });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    expect((await request(app).get('/api/me').set('Cookie', cookie)).status).toBe(200);
    await request(app).post(`/api/recipients/${rid}/family-code`).set('Authorization', `Bearer ${ADMIN}`);
    expect((await request(app).get('/api/me').set('Cookie', cookie)).status).toBe(401);
  });

  it('the cookie is not signed with the admin password (security M2)', async () => {
    const res = await request(app).post('/api/login').send({ secret: ADMIN });
    const token = decodeURIComponent(res.headers['set-cookie'][0].split(';')[0].split('=')[1]);
    const [payload, sig] = token.split('.');
    const crypto = await import('crypto');
    const old = crypto.createHmac('sha256', crypto.createHash('sha256').update(`guardline-session:${ADMIN}`).digest()).update(payload).digest('base64url');
    expect(sig).not.toBe(old);
  });

  it('a family session cannot widen what it sees (security M4)', async () => {
    updateRecipient(deps.db, rid, { family_code_hash: hashCode('ABCD-EFGH-JKLM-NPQR') });
    const login = await request(app).post('/api/login').send({ secret: 'ABCD-EFGH-JKLM-NPQR' });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    expect((await request(app).patch(`/api/recipients/${rid}`).set('Cookie', cookie).send({ visibility: 'all' })).status).toBe(403);
    expect((await request(app).patch(`/api/recipients/${rid}`).set('Cookie', cookie).send({ visibility: 'concerns' })).status).toBe(200);
    // It cannot pause (it could never resume), change the preset or the weekly summary (QA-PASS-3 #6).
    for (const body of [{ live: false }, { preset: 'never_stop' }, { weekly_summary: false }, { retention_days: 1 }, { real_number: '+15550009999' }, { ntfy_server: 'https://ntfy.example' }]) {
      expect((await request(app).patch(`/api/recipients/${rid}`).set('Cookie', cookie).send(body)).status).toBe(403);
    }
    // Nor add numbers that skip screening, remove saved numbers, or wipe her history (relay 1100 M2).
    expect((await request(app).post(`/api/recipients/${rid}/contacts`).set('Cookie', cookie).send({ name: 'Bank', phone_number: '+15550006666' })).status).toBe(403);
    expect((await request(app).delete(`/api/recipients/${rid}/contacts/x`).set('Cookie', cookie)).status).toBe(403);
    expect((await request(app).post(`/api/recipients/${rid}/delete-data`).set('Cookie', cookie)).status).toBe(403);
    expect((await request(app).post(`/api/recipients/${rid}/facts`).set('Cookie', cookie).send({ fact: 'x' })).status).toBe(403);
  });

  it('a failed Twilio delete is queued and retried, not forgotten (security M5)', async () => {
    deps.control.deleteRecording.mockRejectedValueOnce(new Error('Twilio 503'));
    const res = await request(app).post(`/api/recipients/${rid}/delete-data`).set('Authorization', `Bearer ${ADMIN}`);
    expect(res.body.recordings_pending).toBe(1);
    const { pendingRecordingDeletes } = await import('../src/db.js');
    expect(pendingRecordingDeletes(deps.db)).toEqual(['RE00000000000000000000000000000001']);
    const { runRetention } = await import('../src/retention.js');
    await runRetention(deps.db, deps.control);
    expect(pendingRecordingDeletes(deps.db)).toEqual([]);
  });

  it('removing a person also removes the Twilio fallback flow that holds her number', async () => {
    updateRecipient(deps.db, rid, { fallback_flow_sid: 'FW9' });
    const res = await request(app).delete(`/api/recipients/${rid}`).set('Authorization', `Bearer ${ADMIN}`);
    expect(res.body.fallback_removed).toBe(true);
    expect(deps.control.deleteFallback).toHaveBeenCalledWith('FW9');
  });

  it('cross-site writes are refused', async () => {
    const res = await request(app).post(`/api/recipients/${rid}/delete-data`).set('Authorization', `Bearer ${ADMIN}`).set('Origin', 'https://evil.test');
    expect(res.status).toBe(403);
    const ok = await request(app).post(`/api/recipients/${rid}/facts`).set('Authorization', `Bearer ${ADMIN}`).set('Origin', BASE).send({ fact: 'x' });
    expect(ok.status).toBe(201);
  });

  it('never returns the ntfy token, the family code hash or the raw score', async () => {
    updateRecipient(deps.db, rid, { ntfy_token: 'tk_secret', family_code_hash: 'h' });
    const r = await request(app).get(`/api/recipients/${rid}`).set('Authorization', `Bearer ${ADMIN}`);
    expect(r.body.has_ntfy_token).toBe(true);
    expect(JSON.stringify(r.body)).not.toMatch(/tk_secret|family_code_hash/);
    const c = await request(app).get(`/api/recipients/${rid}/calls/CA1`).set('Authorization', `Bearer ${ADMIN}`);
    expect(c.body.sure).toBe(true);
    expect(c.body).not.toHaveProperty('confidence_score');
    expect(c.body.transcript[0].text).toBe('secret words');
  });

  it('delete-data deletes the voice message in Twilio too', async () => {
    const res = await request(app).post(`/api/recipients/${rid}/delete-data`).set('Authorization', `Bearer ${ADMIN}`);
    expect(res.body.deleted).toEqual({ calls: 1, contacts: 0, facts: 0, recordings: 1 });
    expect(deps.control.deleteRecording).toHaveBeenCalledWith('RE00000000000000000000000000000001');
    const after = await request(app).get(`/api/recipients/${rid}/calls`).set('Authorization', `Bearer ${ADMIN}`);
    expect(after.body).toEqual([]);
  });
});

describe('API behaviour', () => {
  let deps: ReturnType<typeof makeDeps>;
  let app: ReturnType<typeof createApp>;
  const auth = { Authorization: `Bearer ${ADMIN}` };
  beforeEach(() => { deps = makeDeps(); app = createApp(deps); });

  it('creates a person with normalised numbers and refuses a duplicate GuardLine number', async () => {
    const body = { name: 'Margaret', label: 'Mom', family_name: 'Dana', real_number: '(555) 000-1111', guardline_number: '555.000.2222' };
    const res = await request(app).post('/api/recipients').set(auth).send(body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ real_number: '+15550001111', guardline_number: '+15550002222', visibility: 'concerns', alert_forwarded: false });
    expect((await request(app).post('/api/recipients').set(auth).send(body)).status).toBe(409);
    expect((await request(app).post('/api/recipients').set(auth).send({ ...body, guardline_number: 'abc' })).status).toBe(400);
  });

  it('adds, lists and removes saved numbers, refusing duplicates', async () => {
    const rid = addMargaret(deps.db).id;
    const add = await request(app).post(`/api/recipients/${rid}/contacts`).set(auth).send({ phone_number: '555 000 4444', name: 'Pharmacy', kind: 'emergency' });
    expect(add.status).toBe(201);
    expect(add.body.kind).toBe('emergency');
    expect((await request(app).post(`/api/recipients/${rid}/contacts`).set(auth).send({ phone_number: '+15550004444', name: 'Again' })).status).toBe(409);
    expect((await request(app).delete(`/api/recipients/${rid}/contacts/${add.body.id}`).set(auth)).status).toBe(200);
    expect(getContacts(deps.db, rid)).toEqual([]);
  });

  it('"always let through" saves the caller of a call', async () => {
    const rid = addMargaret(deps.db).id;
    logCall(deps.db, { id: 'CA9', recipient_id: rid, caller_number: '+15559990001', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: null, risk_reasoning: null, outcome: 'hung_up', transcript: null, created_at: new Date().toISOString() });
    const res = await request(app).post(`/api/recipients/${rid}/calls/CA9/trust`).set(auth).send({ name: 'Clinic' });
    expect(res.status).toBe(201);
    expect(getContacts(deps.db, rid)[0]).toMatchObject({ phone_number: '+15559990001', name: 'Clinic' });
  });

  it('with "concerns only", clean and saved-number calls are listed with no details kept (PRO-BAR M3)', async () => {
    const rid = addMargaret(deps.db).id;
    const mk = (id: string, outcome: any) => logCall(deps.db, { id, recipient_id: rid, caller_number: '+15559990001', caller_name: 'Ruth', stated_relationship: null, stated_purpose: 'ride', knew_recipient_name: true, confidence_score: 0.9, risk_reasoning: 'r', outcome, transcript: JSON.stringify([{ role: 'caller', text: 'secret', timestamp: 't' }]), created_at: new Date().toISOString() });
    mk('CAok', 'forwarded'); mk('CAsaved', 'whitelisted'); mk('CAstop', 'blocked'); mk('CAwarn', 'held');
    const list = await request(app).get(`/api/recipients/${rid}/calls`).set(auth);
    expect(list.body).toHaveLength(4);
    const ok = list.body.find((c: any) => c.id === 'CAok');
    expect(ok).toMatchObject({ details_kept: false, caller_number: null, caller_name: null, transcript: null, risk_reasoning: null });
    expect(JSON.stringify(ok)).not.toMatch(/Ruth|secret|9990001/);
    expect(list.body.find((c: any) => c.id === 'CAstop').details_kept).toBe(true);
    const detail = await request(app).get(`/api/recipients/${rid}/calls/CAok`).set(auth);
    expect(detail.body.transcript).toBeNull();
    expect((await request(app).post(`/api/recipients/${rid}/calls/CAok/trust`).set(auth)).status).toBe(400);
    const sum = await request(app).get(`/api/recipients/${rid}/summary`).set(auth);
    expect(sum.body.week.put_through).toBe(1);
    updateRecipient(deps.db, rid, { visibility: 'all' });
    const all = await request(app).get(`/api/recipients/${rid}/calls`).set(auth);
    expect(all.body.find((c: any) => c.id === 'CAok').caller_name).toBe('Ruth');
  });

  it('under the default, a message left on a call she did not pick up stays private', async () => {
    const rid = addMargaret(deps.db).id;
    logCall(deps.db, { id: 'CAmiss', recipient_id: rid, caller_number: '+15559990001', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: null, risk_reasoning: 'x', outcome: 'missed', decision_source: 'loop', transcript: null, created_at: new Date().toISOString() });
    setVoicemail(deps.db, 'CAmiss', 'RE00000000000000000000000000000009', 7);
    const { setVoicemailText } = await import('../src/db.js');
    setVoicemailText(deps.db, 'CAmiss', 'Hi it is Linda from church');
    const c = (await request(app).get(`/api/recipients/${rid}/calls`).set(auth)).body.find((x: any) => x.id === 'CAmiss');
    expect(c).toMatchObject({ details_kept: false, has_voicemail: true, voicemail_text: null, caller_number: null });
    expect((await request(app).get(`/api/recipients/${rid}/calls/CAmiss/voicemail`).set(auth)).status).toBe(403);
  });

  it('refuses numbers that would loop: GuardLine number equal to a real number, here or for another person', async () => {
    const rid = addMargaret(deps.db).id;
    expect((await request(app).patch(`/api/recipients/${rid}`).set(auth).send({ guardline_number: '+15550001111' })).status).toBe(400);
    expect((await request(app).patch(`/api/recipients/${rid}`).set(auth).send({ real_number: '+15550002222' })).status).toBe(400);
    const body = { name: 'Walter', label: 'Dad', real_number: '+15550007777', guardline_number: '+15550001111' };
    expect((await request(app).post('/api/recipients').set(auth).send(body)).status).toBe(409);
  });

  it('malformed JSON is a 400, not a server error', async () => {
    const res = await request(app).post('/api/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
  });

  it('family codes ignore case, spaces and dashes', async () => {
    const rid = addMargaret(deps.db).id;
    const { body } = await request(app).post(`/api/recipients/${rid}/family-code`).set(auth);
    const sloppy = body.code.toLowerCase().replace(/-/g, ' ');
    expect((await request(app).post('/api/login').send({ secret: sloppy })).body.role).toBe('family');
  });

  it('a loop call is not counted as put through and cannot be trusted', async () => {
    const rid = addMargaret(deps.db).id;
    logCall(deps.db, { id: 'CAloop', recipient_id: rid, caller_number: '+15550002222', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: null, risk_reasoning: 'x', outcome: 'missed', decision_source: 'loop', transcript: null, created_at: new Date().toISOString() });
    expect((await request(app).get(`/api/recipients/${rid}/summary`).set(auth)).body.week.put_through).toBe(0);
    expect((await request(app).post(`/api/recipients/${rid}/calls/CAloop/trust`).set(auth)).status).toBe(400);
  });

  it('the admin can download a backup of the database; a family code cannot', async () => {
    const rid = addMargaret(deps.db).id;
    const res = await request(app).get('/api/backup').set(auth).buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); });
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/guardline-backup-/);
    expect((res.body as Buffer).subarray(0, 15).toString()).toBe('SQLite format 3');
    updateRecipient(deps.db, rid, { family_code_hash: hashCode('ABCD-EFGH-JKLM-NPQR') });
    const login = await request(app).post('/api/login').send({ secret: 'ABCD-EFGH-JKLM-NPQR' });
    expect((await request(app).get('/api/backup').set('Cookie', login.headers['set-cookie'][0].split(';')[0])).status).toBe(403);
  });

  it('reports whether screening is working', async () => {
    const res = await request(app).get('/api/service-status').set(auth);
    expect(res.body).toHaveProperty('ok');
  });

  it('setup: call her to ask, then go live; going live without her yes needs an explicit fallback', async () => {
    const r = addMargaret(deps.db, { live: false });
    const call = await request(app).post(`/api/recipients/${r.id}/setup/call-her`).set(auth).send({ purpose: 'consent' });
    expect(call.status).toBe(200);
    expect(deps.control.placeCall).toHaveBeenCalledWith(expect.objectContaining({ to: '+15550001111', from: '+15550002222', url: expect.stringContaining('/voice/setup-call?') }));
    expect((await request(app).post(`/api/recipients/${r.id}/go-live`).set(auth).send({})).status).toBe(409);
    const live = await request(app).post(`/api/recipients/${r.id}/go-live`).set(auth).send({ without_consent: true });
    expect(live.body.live_at).toBeTruthy();
    // After she kept the default, she is not asked to share every call again for 30 days (PSYCH-SETUP-WALK M6).
    updateRecipient(deps.db, r.id, { visibility_declined_at: new Date().toISOString() });
    expect((await request(app).post(`/api/recipients/${r.id}/setup/call-her`).set(auth).send({ purpose: 'visibility' })).status).toBe(409);
  });

  it('the family\'s own test call is marked and left out of the week\'s counts', async () => {
    const rid = addMargaret(deps.db).id;
    logCall(deps.db, { id: 'CAtest', recipient_id: rid, caller_number: '+15559990000', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: 0.5, risk_reasoning: 'x', outcome: 'held', transcript: null, created_at: new Date().toISOString() });
    expect((await request(app).get(`/api/recipients/${rid}/summary`).set(auth)).body.week.caution).toBe(1);
    expect((await request(app).post(`/api/recipients/${rid}/calls/CAtest/test`).set(auth)).status).toBe(200);
    expect((await request(app).get(`/api/recipients/${rid}/summary`).set(auth)).body.week.caution).toBe(0);
    expect((await request(app).get(`/api/recipients/${rid}/calls/CAtest`).set(auth)).body.is_test).toBe(true);
  });

  it('only a recent call can be marked as the family\'s test; time zones are checked (code review 3 m4)', async () => {
    const rid = addMargaret(deps.db).id;
    logCall(deps.db, { id: 'CAold', recipient_id: rid, caller_number: '+15559990000', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: 0.5, risk_reasoning: 'x', outcome: 'held', transcript: null, created_at: new Date(Date.now() - 3 * 3600e3).toISOString() });
    expect((await request(app).post(`/api/recipients/${rid}/calls/CAold/test`).set(auth)).status).toBe(404);
    expect((await request(app).patch(`/api/recipients/${rid}`).set(auth).send({ time_zone: 'America/Los_Angeles' })).body.time_zone).toBe('America/Los_Angeles');
    expect((await request(app).patch(`/api/recipients/${rid}`).set(auth).send({ time_zone: 'Not/A_Zone' })).body.time_zone).toBe('America/Los_Angeles');
  });

  it('validates settings', async () => {
    const rid = addMargaret(deps.db).id;
    expect((await request(app).patch(`/api/recipients/${rid}`).set(auth).send({ retention_days: 0 })).status).toBe(400);
    expect((await request(app).patch(`/api/recipients/${rid}`).set(auth).send({ ntfy_server: 'http://plain.test' })).status).toBe(400);
    const ok = await request(app).patch(`/api/recipients/${rid}`).set(auth).send({ retention_days: 90, ntfy_token: 'tk_x' });
    expect(ok.body).toMatchObject({ retention_days: 90, has_ntfy_token: true });
    // Even the admin cannot widen to every call: only her key press on a call can (PRO-BAR M3).
    expect((await request(app).patch(`/api/recipients/${rid}`).set(auth).send({ visibility: 'all' })).status).toBe(403);
    // A new phone number has not said yes: back to the setup call (code review #10).
    const moved = await request(app).patch(`/api/recipients/${rid}`).set(auth).send({ real_number: '+15550007777' });
    expect(moved.body).toMatchObject({ live_at: null, consent_at: null, visibility: 'concerns' });
    // A new alert server never gets the old token (relay 1100 m2).
    const srv = await request(app).patch(`/api/recipients/${rid}`).set(auth).send({ ntfy_server: 'https://ntfy.other.example' });
    expect(srv.body.has_ntfy_token).toBe(false);
  });

  it('a family code is shown once and works for login', async () => {
    const rid = addMargaret(deps.db).id;
    const { body } = await request(app).post(`/api/recipients/${rid}/family-code`).set(auth);
    expect(body.code).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    expect((await request(app).post('/api/login').send({ secret: body.code })).body.role).toBe('family');
  });

  it('setup connects the number and reports trial accounts and the fallback', async () => {
    const rid = addMargaret(deps.db).id;
    deps.control.accountType.mockResolvedValue('trial');
    deps.control.findNumber.mockResolvedValue({ sid: 'PN1', voiceUrl: `${'https://guardline.test'}/voice/incoming`, voiceFallbackUrl: 'https://handler.twilio.com/twiml/EH1' });
    const res = await request(app).post(`/api/recipients/${rid}/setup/connect-number`).set(auth);
    expect(deps.control.setVoiceUrl).toHaveBeenCalledWith('PN1', 'https://guardline.test/voice/incoming');
    expect(res.body).toMatchObject({ twilio_account: 'trial', number_found: true, voice_url_ok: true, fallback_set: true });
    expect(res.body.fallback_twiml).toContain('<Dial');
    expect(res.body.fallback_twiml).toContain('+15550001111');
  });

  it('automatic fallback creates the Twilio-hosted flow, or says to use the manual steps', async () => {
    const rid = addMargaret(deps.db).id;
    deps.control.findNumber.mockResolvedValue({ sid: 'PN1', voiceUrl: null, voiceFallbackUrl: 'https://webhooks.twilio.com/v1/Accounts/ACtest/Flows/FW1' });
    const ok = await request(app).post(`/api/recipients/${rid}/setup/auto-fallback`).set(auth);
    expect(deps.control.createFallback).toHaveBeenCalledWith('PN1', '+15550001111', 'Mom', '+15550002222');
    expect(ok.body.fallback_set).toBe(true);
    deps.control.createFallback.mockRejectedValueOnce(new Error('bad definition'));
    const fail = await request(app).post(`/api/recipients/${rid}/setup/auto-fallback`).set(auth);
    expect(fail.status).toBe(502);
    expect(fail.body.error).toMatch(/manual steps/);
  });

  it('the test alert reports a refused push', async () => {
    const rid = addMargaret(deps.db).id;
    const original = globalThis.fetch;
    globalThis.fetch = (async () => new Response('no', { status: 403 })) as any;
    try {
      expect((await request(app).post(`/api/recipients/${rid}/alerts/test`).set(auth)).status).toBe(502);
    } finally { globalThis.fetch = original; }
  });
});

describe('publicCall for an unchecked call with no details kept (CODE-REVIEW-4 m1)', () => {
  it('still says it was not checked, and shows nothing about the caller', async () => {
    const { publicCall } = await import('../src/api.js');
    const r = { visibility: 'concerns' } as any;
    const c = { id: 'CAd', recipient_id: 'r', caller_number: '', outcome: 'held', decision_source: 'direct', transcript: null, created_at: '2026-01-01T00:00:00Z' } as any;
    expect(publicCall(c, r)).toMatchObject({ details_kept: false, decision_source: 'direct', caller_number: null });
    expect(publicCall({ ...c, decision_source: 'screener' }, r).decision_source).toBeNull();
  });
});
