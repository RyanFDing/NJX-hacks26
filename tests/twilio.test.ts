import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/index.js';
import { addContact, getCallById, logCall, getRecipient } from '../src/db.js';
import { takePendingStream } from '../src/pending.js';
import { makeDeps, addMargaret, twilioSign } from './helpers.js';

function post(app: any, path: string, params: Record<string, string>, sign = true) {
  const req = request(app).post(path).type('form').send(params);
  return sign ? req.set('X-Twilio-Signature', twilioSign(path, params)) : req;
}

describe('Twilio webhooks', () => {
  let deps: ReturnType<typeof makeDeps>;
  let app: ReturnType<typeof createApp>;
  let rid: string;
  beforeEach(() => {
    deps = makeDeps();
    app = createApp(deps);
    rid = addMargaret(deps.db).id;
  });
  const incoming = (from: string, extra: Record<string, string> = {}) =>
    post(app, '/voice/incoming', { CallSid: 'CA100', From: from, To: '+15550002222', ...extra });

  it('a database error in the whisper, a key press or after-dial answers empty TwiML, not a 500 (fail-open review 2 m3)', async () => {
    const orig = deps.db.prepare.bind(deps.db);
    (deps.db as any).prepare = (sql: string) => { if (/recipients/i.test(sql)) throw new Error('SQLITE_IOERR'); return orig(sql); };
    try {
      for (const path of [`/voice/whisper?rid=${rid}&kind=held`, `/voice/after-dial?rid=${rid}`]) {
        const res = await post(app, path, { CallSid: 'CAerr', DialCallStatus: 'no-answer', Digits: '1' });
        expect(res.status, path).toBe(200);
        expect(res.text, path).toContain('<Response>');
        if (path.includes('after-dial')) expect(res.text).toContain('<Say');
      }
    } finally { (deps.db as any).prepare = orig; }
  });

  it('rejects a forged webhook (no signature, wrong signature, wrong token)', async () => {
    const params = { CallSid: 'CA1', From: '+15559990000', To: '+15550002222' };
    expect((await post(app, '/voice/incoming', params, false)).status).toBe(403);
    expect((await post(app, '/voice/incoming', params, false).set('X-Twilio-Signature', 'bogus')).status).toBe(403);
    const wrong = request(app).post('/voice/incoming').type('form').send(params).set('X-Twilio-Signature', twilioSign('/voice/incoming', params, 'other-token'));
    expect((await wrong).status).toBe(403);
    // A signature for different parameters does not carry over.
    const tampered = request(app).post('/voice/incoming').type('form').send({ ...params, From: '+15550004444' }).set('X-Twilio-Signature', twilioSign('/voice/incoming', params));
    expect((await tampered).status).toBe(403);
  });

  it('screens an unknown caller: disclosure, stream with a one-time token, then a fail-open dial', async () => {
    const res = await incoming('+15559990000');
    expect(res.status).toBe(200);
    expect(res.text).toContain('automated assistant');
    expect(res.text).toContain('wss://guardline.test/media-stream');
    const token = /name="token" value="([^"]+)"/.exec(res.text)![1];
    // After </Connect>, Twilio dials her if the stream ends without us taking over.
    expect(res.text.indexOf('<Dial')).toBeGreaterThan(res.text.indexOf('</Connect>'));
    expect(res.text).toContain('callerId="+15550002222"');
    expect(res.text).toContain('+15550001111');
    // The token is bound to this call and works once.
    expect(takePendingStream(token, 'CA999')).toBeNull();
    const res2 = await incoming('+15559990000', { CallSid: 'CA101' });
    const token2 = /name="token" value="([^"]+)"/.exec(res2.text)![1];
    expect(takePendingStream(token2, 'CA101')).toMatchObject({ recipientId: rid, callerNumber: '+15559990000' });
    expect(takePendingStream(token2, 'CA101')).toBeNull();
  });

  it('rings saved and emergency numbers straight through with their own caller ID, no transcript', async () => {
    addContact(deps.db, rid, { id: 'c1', phone_number: '+15550004444', name: 'Pharmacy', relationship: null, kind: 'trusted' });
    const res = await incoming('(555) 000-4444');
    expect(res.text).not.toContain('<Connect');
    expect(res.text).toContain('<Number>+15550001111</Number>');
    expect(res.text).not.toContain('callerId');
    expect(getCallById(deps.db, rid, 'CA100')).toMatchObject({ outcome: 'whitelisted', decision_source: 'trusted', transcript: null });
    addContact(deps.db, rid, { id: 'c2', phone_number: '+15550007777', name: 'Hospital', relationship: null, kind: 'emergency' });
    await incoming('+15550007777', { CallSid: 'CA200' });
    expect(getCallById(deps.db, rid, 'CA200')).toMatchObject({ outcome: 'whitelisted', decision_source: 'emergency' });
  });

  it('routes by the number dialled, so each person gets their own screening', async () => {
    const walter = addMargaret(deps.db, { name: 'Walter', real_number: '+15550008888', guardline_number: '+15550003333' });
    const res = await post(app, '/voice/incoming', { CallSid: 'CA300', From: '+15559990000', To: '+15550003333' });
    expect(res.text).toContain('+15550008888');
    expect(res.text).not.toContain('+15550001111');
    const token = /name="token" value="([^"]+)"/.exec(res.text)![1];
    expect(takePendingStream(token, 'CA300')!.recipientId).toBe(walter.id);
  });

  it('escapes a hostile caller ID instead of letting it inject TwiML', async () => {
    const res = await incoming('"/><Dial>+19998887777</Dial><X a="');
    expect(res.text).not.toContain('<Dial>+19998887777</Dial>');
    expect(res.text.match(/<Dial/g)).toHaveLength(1);
  });

  it('a number with no protected person returns an error so Twilio\'s fallback rings her (fail open)', async () => {
    const res = await post(app, '/voice/incoming', { CallSid: 'CA1', From: '+15559990000', To: '+15554443333' });
    expect(res.status).toBe(503);
    expect(res.text).not.toContain('<Hangup');
  });

  it('loop guard: a call coming back from her own GuardLine number takes a message instead of screening', async () => {
    const res = await incoming('+15550002222');
    expect(res.text).not.toContain('<Connect');
    expect(res.text).toContain('<Record');
    expect(getCallById(deps.db, rid, 'CA100')).toMatchObject({ outcome: 'missed', decision_source: 'loop', caller_number: 'unknown' });
    // When GuardLine just put a call through, the missed call is attributed to that caller.
    logCall(deps.db, { id: 'CAfwd', recipient_id: rid, caller_number: '+15559990123', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: 0.9, risk_reasoning: null, outcome: 'forwarded', transcript: null, created_at: new Date().toISOString() });
    await incoming('+15550002222', { CallSid: 'CA101' });
    expect(getCallById(deps.db, rid, 'CA101')!.caller_number).toBe('+15559990123');
    // Two calls put through in the last 3 minutes: not clear which one, so unknown (QA-PASS-3 #8).
    logCall(deps.db, { id: 'CAfwd2', recipient_id: rid, caller_number: '+15559990124', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: 0.9, risk_reasoning: null, outcome: 'forwarded', transcript: null, created_at: new Date().toISOString() });
    await incoming('+15550002222', { CallSid: 'CA102' });
    expect(getCallById(deps.db, rid, 'CA102')!.caller_number).toBe('unknown');
  });

  it('a saved number she did not answer is handed back by her carrier: take a message, no ring loop (fail-open review M5)', async () => {
    addContact(deps.db, rid, { id: 'cs1', phone_number: '+15551230000', name: 'Dr. Lee', relationship: null, kind: 'trusted' });
    const first = await incoming('+15551230000', { CallSid: 'CAs1' });
    expect(first.text).toContain('<Dial');
    expect(first.text).toContain('timeout="18"');
    const back = await incoming('+15551230000', { CallSid: 'CAs2' });
    expect(back.text).not.toContain('<Dial');
    expect(back.text).toContain('<Record');
    expect(getCallById(deps.db, rid, 'CAs2')).toMatchObject({ outcome: 'missed' });
    // If she picked up, the same saved number calling again soon is rung through (QA pass 4 #1).
    addContact(deps.db, rid, { id: 'cs3', phone_number: '+15551230009', name: 'Linda', relationship: null, kind: 'trusted' });
    await incoming('+15551230009', { CallSid: 'CAs3' });
    await post(app, `/voice/after-dial?rid=${rid}`, { CallSid: 'CAs3', DialCallStatus: 'completed' });
    expect((await incoming('+15551230009', { CallSid: 'CAs4' })).text).toContain('<Dial');
    // Not picked up and ended (no-answer): a later call is rung through again too (code review 2 B1).
    addContact(deps.db, rid, { id: 'cs5', phone_number: '+15551230010', name: 'Dr. Lee', relationship: null, kind: 'trusted' });
    await incoming('+15551230010', { CallSid: 'CAs5' });
    await post(app, `/voice/after-dial?rid=${rid}`, { CallSid: 'CAs5', DialCallStatus: 'no-answer' });
    expect((await incoming('+15551230010', { CallSid: 'CAs6' })).text).toContain('<Dial');
  });

  it('a saved emergency number with a failed caller-ID check still rings through, with a caution (m2)', async () => {
    addContact(deps.db, rid, { id: 'cs2', phone_number: '+15551230001', name: 'St. Mary', relationship: null, kind: 'emergency' });
    const res = await incoming('+15551230001', { CallSid: 'CAe1', StirVerstat: 'TN-Validation-Failed' });
    expect(res.text).not.toContain('<Connect');
    expect(res.text).toContain('kind=held');
    expect(getCallById(deps.db, rid, 'CAe1')).toMatchObject({ outcome: 'held', decision_source: 'emergency' });
  });

  it('after-dial notes when her phone could not be reached (m4)', async () => {
    logCall(deps.db, { id: 'CAn', recipient_id: rid, caller_number: '+15559990000', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: 0.9, risk_reasoning: 'Pharmacy.', outcome: 'forwarded', transcript: null, created_at: new Date().toISOString() });
    await post(app, `/voice/after-dial?rid=${rid}`, { CallSid: 'CAn', DialCallStatus: 'failed' });
    expect(getCallById(deps.db, rid, 'CAn')!.risk_reasoning).toBe('Pharmacy. The call did not connect to her phone.');
  });

  it('the server-down fallback rings her from the GuardLine number and ends a call handed back (B1)', async () => {
    const { fallbackFlowDefinition } = await import('../src/call-control.js');
    const def = JSON.stringify(fallbackFlowDefinition('+15550001111', '+15550002222'));
    expect(def).toContain('"caller_id":"+15550002222"');
    expect(def).not.toContain('contact.channel.address');
    expect(def).toContain('"value":"+15550002222"');
  });

  it('callback rule: someone who spoke and hung up gets through with a caution once, silent hang-ups do not', async () => {
    const base = { recipient_id: rid, caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: null, risk_reasoning: null, transcript: null, outcome: 'hung_up' as const };
    logCall(deps.db, { ...base, id: 'CAa', caller_number: '+15559990001', caller_spoke: true, created_at: new Date(Date.now() - 3600e3).toISOString() });
    logCall(deps.db, { ...base, id: 'CAb', caller_number: '+15559990002', caller_spoke: false, created_at: new Date(Date.now() - 3600e3).toISOString() });
    const spoke = await incoming('+15559990001', { CallSid: 'CAc' });
    expect(spoke.text).not.toContain('<Connect');
    expect(spoke.text).toContain('kind=held');
    expect(deps.alert).toHaveBeenCalledWith('held', expect.objectContaining({ id: rid }));
    expect((await incoming('+15559990002', { CallSid: 'CAd' })).text).toContain('<Connect');
    // Only once a week: hang up again, call again, and it is screened.
    logCall(deps.db, { ...base, id: 'CAe', caller_number: '+15559990001', caller_spoke: true, created_at: new Date().toISOString() });
    expect((await incoming('+15559990001', { CallSid: 'CAf' })).text).toContain('<Connect');
  });

  it('whisper: caution text with no consent question after a caution (psych M2)', async () => {
    const w = await post(app, `/voice/whisper?rid=${rid}&kind=held`, { CallSid: 'CA1' });
    expect(w.text).toContain('Careful. GuardLine is not sure about this caller');
    expect(w.text).toContain('call Dana');
    expect(w.text).not.toContain('<Gather');
    const e = await post(app, `/voice/whisper?rid=${rid}&kind=emergency`, { CallSid: 'CA1' });
    expect(e.text).toContain('says there is an emergency');
  });

  it('consent: asked on a clean call until she answers; 1 records yes', async () => {
    const w = await post(app, `/voice/whisper?rid=${rid}&kind=forwarded`, { CallSid: 'CA1' });
    expect(w.text).toContain('GuardLine spoke to this caller first.');
    expect(w.text).toContain('<Gather');
    expect(w.text).toContain('press 2');
    await post(app, `/voice/consent?rid=${rid}`, { CallSid: 'CA1', Digits: '1' });
    expect(getRecipient(deps.db, rid)!.consent_at).toBeTruthy();
    const w2 = await post(app, `/voice/whisper?rid=${rid}&kind=forwarded`, { CallSid: 'CA2' });
    expect(w2.text).not.toContain('<Gather');
  });

  it('consent: 2 means no, tells the family, and GuardLine stops answering her calls', async () => {
    const res = await post(app, `/voice/consent?rid=${rid}`, { CallSid: 'CA1', Digits: '2' });
    expect(res.text).toContain('will get a note that it&apos;s off');
    expect(getRecipient(deps.db, rid)!.declined_at).toBeTruthy();
    expect(deps.alert).toHaveBeenCalledWith('declined', expect.objectContaining({ id: rid }));
    const call = await incoming('+15559990000', { CallSid: 'CA9' });
    expect(call.text).not.toContain('<Connect');
    expect(call.text).toContain('<Number>+15550001111</Number>');
    expect(getCallById(deps.db, rid, 'CA9')).toBeNull();
  });

  it('a number that is not live yet rings her directly: no screening, nothing kept (she says yes first)', async () => {
    const d2 = makeDeps();
    const app2 = createApp(d2);
    const r2 = addMargaret(d2.db, { live: false });
    const res = await post(app2, '/voice/incoming', { CallSid: 'CAx', From: '+15559990000', To: '+15550002222' });
    expect(res.text).not.toContain('<Connect');
    expect(res.text).toContain('<Number>+15550001111</Number>');
    // From the GuardLine number, which is saved on her phone, so the silence setting lets it ring.
    expect(res.text).toContain('callerId="+15550002222"');
    expect(getCallById(d2.db, r2.id, 'CAx')).toBeNull();
    // A call she did not answer comes back from her carrier: no second ring, no loop, nothing kept.
    const back = await post(app2, '/voice/incoming', { CallSid: 'CAy', From: '+15550002222', To: '+15550002222' });
    expect(back.text).not.toContain('<Dial');
    expect(back.text).not.toContain('<Record');
    expect(back.text).toContain('<Hangup/>');
    expect(getCallById(d2.db, r2.id, 'CAy')).toBeNull();
  });

  it('setup call: asks her, 1 records her yes and turns screening on, then says goodbye', async () => {
    const d2 = makeDeps();
    const app2 = createApp(d2);
    const r2 = addMargaret(d2.db, { live: false });
    const q = await post(app2, `/voice/setup-call?rid=${r2.id}&purpose=consent`, { CallSid: 'CAs' });
    expect(q.text).toContain('a computer voice, calling with Dana&apos;s help');
    expect(q.text).toContain('Press 1 to try it');
    expect(q.text).toContain('via=setup');
    const yes = await post(app2, `/voice/consent?rid=${r2.id}&via=setup`, { CallSid: 'CAs', Digits: '1' });
    expect(yes.text).toContain('GuardLine is on. Your saved numbers ring as always.');
    expect(yes.text).toContain('<Hangup/>');
    const after = getRecipient(d2.db, r2.id)!;
    expect(after.consent_at).toBeTruthy();
    expect(after.live_at).toBeTruthy();
  });

  it('setup call: 2 keeps it off and tells the family it is off', async () => {
    const d2 = makeDeps();
    const app2 = createApp(d2);
    const r2 = addMargaret(d2.db, { live: false });
    const no = await post(app2, `/voice/consent?rid=${r2.id}&via=setup`, { CallSid: 'CAs', Digits: '2' });
    expect(no.text).toContain('GuardLine will stay off. Your phone will ring as it always did. Dana will be told you chose that.');
    expect(getRecipient(d2.db, r2.id)!.live_at).toBeNull();
    expect(d2.alert).toHaveBeenCalledWith('declined', expect.anything());
  });

  it('only her key press can widen what the family sees', async () => {
    const q = await post(app, `/voice/setup-call?rid=${rid}&purpose=visibility`, { CallSid: 'CAv' });
    expect(q.text).toContain('asks to see all your calls');
    await post(app, `/voice/visibility?rid=${rid}`, { CallSid: 'CAv', Digits: '1' });
    expect(getRecipient(deps.db, rid)!.visibility).toBe('all');
  });

  it('consent: 3 repeats the question', async () => {
    const res = await post(app, `/voice/consent?rid=${rid}`, { CallSid: 'CA1', Digits: '3' });
    expect(res.text).toContain('<Gather');
  });

  it('any key other than 1 does not record consent', async () => {
    await post(app, `/voice/consent?rid=${rid}`, { CallSid: 'CA1', Digits: '2' });
    expect(getRecipient(deps.db, rid)!.consent_at).toBeNull();
  });

  it('after an unanswered dial, offers a voice message; after a completed one, hangs up', async () => {
    const path = `/voice/after-dial?rid=${rid}`;
    expect((await post(app, path, { CallSid: 'CA1', DialCallStatus: 'no-answer' })).text).toContain('<Record');
    expect((await post(app, path, { CallSid: 'CA1', DialCallStatus: 'completed' })).text).toContain('<Hangup/>');
  });

  it('a finished recording is attached to the call and sends the loud push', async () => {
    logCall(deps.db, { id: 'CA5', recipient_id: rid, caller_number: '+15559990000', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: 0.02, risk_reasoning: null, outcome: 'blocked', transcript: null, created_at: new Date().toISOString() });
    const sid = 'RE0123456789abcdef0123456789abcdef';
    await post(app, `/voice/recording?rid=${rid}`, { CallSid: 'CA5', RecordingSid: sid, RecordingDuration: '14', RecordingStatus: 'completed' });
    expect(getCallById(deps.db, rid, 'CA5')).toMatchObject({ voicemail_sid: sid, voicemail_seconds: 14 });
    expect(deps.alert).toHaveBeenCalledWith('voicemail', expect.objectContaining({ id: rid }));
  });

  it('a voice message is transcribed for the dashboard when transcription is available', async () => {
    const d2 = makeDeps();
    (d2 as any).transcribe = async () => 'Hi, this is the clinic, please call us back.';
    const app2 = createApp(d2);
    const rid2 = addMargaret(d2.db).id;
    logCall(d2.db, { id: 'CA7', recipient_id: rid2, caller_number: '+15559990000', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: 0.02, risk_reasoning: null, outcome: 'blocked', transcript: null, created_at: new Date().toISOString() });
    await post(app2, `/voice/recording?rid=${rid2}`, { CallSid: 'CA7', RecordingSid: 'RE0123456789abcdef0123456789abcdef', RecordingDuration: '6', RecordingStatus: 'completed' });
    await vi.waitFor(() => expect(getCallById(d2.db, rid2, 'CA7')!.voicemail_text).toBe('Hi, this is the clinic, please call us back.'));
  });

  it('a message on a call that was put through: no push under her default; never called "stopped" (code review #1)', async () => {
    const base = { recipient_id: rid, caller_number: '+15559990000', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: 0.9, risk_reasoning: null, transcript: null, created_at: new Date().toISOString() };
    logCall(deps.db, { ...base, id: 'CAf', outcome: 'forwarded' });
    logCall(deps.db, { ...base, id: 'CAh', outcome: 'held' });
    await post(app, `/voice/recording?rid=${rid}`, { CallSid: 'CAf', RecordingSid: 'RE0123456789abcdef0123456789abcde1', RecordingDuration: '9', RecordingStatus: 'completed' });
    expect(deps.alert).not.toHaveBeenCalled();
    await post(app, `/voice/recording?rid=${rid}`, { CallSid: 'CAh', RecordingSid: 'RE0123456789abcdef0123456789abcde2', RecordingDuration: '9', RecordingStatus: 'completed' });
    expect(deps.alert).toHaveBeenCalledWith('voicemail_missed', expect.objectContaining({ id: rid }));
    expect(deps.alert).not.toHaveBeenCalledWith('voicemail', expect.anything());
  });

  it('setup call, no key pressed while GuardLine is already on: says it is still on (code review #3)', async () => {
    const res = await post(app, `/voice/consent?rid=${rid}&via=setup`, { CallSid: 'CAs' });
    expect(res.text).toContain('nothing was changed. GuardLine is answering calls');
    expect(res.text).not.toContain('not turned on');
  });

  it('a setup call she let ring out comes back from her carrier: ended, nothing kept (code review #4)', async () => {
    const { noteSetupCall } = await import('../src/setup-calls.js');
    noteSetupCall('+15550002222');
    const back = await incoming('+15550002222', { CallSid: 'CAback' });
    expect(back.text).not.toContain('<Record');
    expect(back.text).not.toContain('<Dial');
    expect(getCallById(deps.db, rid, 'CAback')).toBeNull();
    // Once she picks up the setup call, a real caller's handed-back call gets the message offer (code review 2 M1).
    noteSetupCall('+15550002222');
    await post(app, `/voice/setup-call?rid=${rid}&purpose=visibility`, { CallSid: 'CAsetup' });
    expect((await incoming('+15550002222', { CallSid: 'CAback2' })).text).toContain('<Record');
  });

  it('a recording for another person\'s call is ignored', async () => {
    const other = addMargaret(deps.db, { guardline_number: '+15550003333' });
    logCall(deps.db, { id: 'CA6', recipient_id: rid, caller_number: '+1', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: null, risk_reasoning: null, outcome: 'blocked', transcript: null, created_at: new Date().toISOString() });
    await post(app, `/voice/recording?rid=${other.id}`, { CallSid: 'CA6', RecordingSid: 'RE0123456789abcdef0123456789abcdef', RecordingDuration: '5' });
    expect(getCallById(deps.db, rid, 'CA6')!.voicemail_sid).toBeNull();
  });

});
