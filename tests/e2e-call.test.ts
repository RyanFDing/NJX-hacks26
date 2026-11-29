// End-to-end calls on a real listening server. Only the outside world is faked: Twilio's REST API
// (deps.control), the screening model (deps.screen) and the OpenAI Realtime API (a local `ws`
// server reached through OPENAI_REALTIME_URL). The test plays Twilio: signed webhooks, then the
// media stream named in the returned <Stream>, with Twilio's own frame shapes.

import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { WebSocketServer, WebSocket } from 'ws';
import type { AddressInfo } from 'net';
import type { IncomingMessage, Server } from 'http';
import { createServer_ } from '../src/index.js';
import { getCallById } from '../src/db.js';
import { LINES, WHISPER } from '../src/core/lines.js';
import { xmlEscape } from '../src/twiml.js';
import { resetServiceHealth } from '../src/service-health.js';
import { makeDeps, makeConfig, makeDb, addMargaret, twilioSign, BASE } from './helpers.js';

const CALLER = '+15555550123';
const OTHER_CALLER = '+15555550188';

const cleanups: (() => Promise<void> | void)[] = [];
beforeEach(() => resetServiceHealth());
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

let sidSeq = 0;
const callSid = () => `CA${(++sidSeq).toString(16).padStart(32, '0')}`;
const unescapeXml = (s: string) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const tick = (ms: number) => new Promise(res => setTimeout(res, ms));

// ---------- the fake OpenAI Realtime server ----------

type Script = (ws: WebSocket) => void;

/** Speaks like the Realtime API: confirms session.update, then runs the script once the session is ready. */
async function fakeRealtime(script: Script) {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise<void>(res => wss.once('listening', () => res()));
  const received: any[] = [];
  const handshakes: IncomingMessage[] = [];
  wss.on('connection', (ws, req) => {
    handshakes.push(req);
    let started = false;
    ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      received.push(m);
      if (m.type === 'session.update') {
        ws.send(JSON.stringify({ type: 'session.updated', session: m.session }));
        if (!started) { started = true; setTimeout(() => { if (ws.readyState === WebSocket.OPEN) script(ws); }, 20); }
      }
    });
  });
  cleanups.push(() => new Promise<void>(res => { for (const c of wss.clients) c.terminate(); wss.close(() => res()); }));
  return { url: `ws://127.0.0.1:${(wss.address() as AddressInfo).port}/v1/realtime`, received, handshakes };
}

const send = (ws: WebSocket, m: object) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };
/** The receptionist (assistant) speaks a line: some audio, then its transcript. */
function receptionist(ws: WebSocket, text: string) {
  send(ws, { type: 'response.output_audio.delta', delta: Buffer.alloc(160, 0x7f).toString('base64') });
  send(ws, { type: 'response.output_audio_transcript.done', transcript: text });
  send(ws, { type: 'response.done' });
}
/** The caller speaks: VAD start/stop, then the input transcription. */
function caller(ws: WebSocket, text: string) {
  send(ws, { type: 'input_audio_buffer.speech_started' });
  send(ws, { type: 'input_audio_buffer.speech_stopped' });
  send(ws, { type: 'conversation.item.input_audio_transcription.completed', transcript: text });
}
function conversation(answers: [string, string, string]): Script {
  return (ws) => {
    receptionist(ws, LINES.askWho); caller(ws, answers[0]);
    receptionist(ws, LINES.askName); caller(ws, answers[1]);
    receptionist(ws, LINES.askReason); caller(ws, answers[2]);
    receptionist(ws, LINES.waiting);
  };
}

// ---------- GuardLine on a real port ----------

async function startGuardLine(realtimeUrl: string, env: Record<string, string> = {}) {
  const db = makeDb();
  const deps = makeDeps(db, makeConfig({ OPENAI_REALTIME_URL: realtimeUrl, ...env }));
  const r = addMargaret(db);
  const server: Server = createServer_(deps);
  await new Promise<void>(res => server.listen(0, '127.0.0.1', res));
  cleanups.push(() => new Promise<void>(res => { server.closeAllConnections(); server.close(() => res()); }));
  const port = (server.address() as AddressInfo).port;
  return { deps, r, port };
}
type GL = Awaited<ReturnType<typeof startGuardLine>>;

/** A signed Twilio webhook. `url` is the full public URL Twilio was given (BASE + path). */
async function webhook(gl: GL, url: string, params: Record<string, string>) {
  const u = new URL(url);
  expect(u.origin).toBe(BASE);
  const path = u.pathname + u.search;
  const res = await fetch(`http://127.0.0.1:${gl.port}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': twilioSign(path, params) },
    body: new URLSearchParams(params).toString(),
  });
  return { status: res.status, body: await res.text() };
}

function incomingParams(sid: string, from: string, to: string): Record<string, string> {
  return { AccountSid: 'ACtest', CallSid: sid, From: from, To: to, CallStatus: 'ringing', Direction: 'inbound', ApiVersion: '2010-04-01' };
}

/** Twilio plays one call: the incoming webhook, then the media stream it names. */
async function placeCall(gl: GL, from = CALLER) {
  const sid = callSid();
  const incoming = await webhook(gl, `${BASE}/voice/incoming`, incomingParams(sid, from, gl.r.guardline_number));
  expect(incoming.status).toBe(200);
  expect(incoming.body).toContain(xmlEscape(LINES.disclosure));
  const streamUrl = unescapeXml(/<Stream url="([^"]+)"/.exec(incoming.body)![1]);
  const token = unescapeXml(/<Parameter name="token" value="([^"]+)"/.exec(incoming.body)![1]);
  // The fail-open <Dial> after <Connect> rings her if the stream ends without GuardLine taking over.
  expect(incoming.body).toMatch(new RegExp(`</Connect>\\s*<Dial[^>]*><Number>\\${gl.r.real_number}</Number></Dial>`));

  // Twilio resolves the public host; here it is this process.
  const u = new URL(streamUrl);
  expect(u.protocol).toBe('wss:');
  const ws = new WebSocket(`ws://127.0.0.1:${gl.port}${u.pathname}${u.search}`);
  const fromServer: any[] = [];
  ws.on('message', d => fromServer.push(JSON.parse(d.toString())));
  const closed = new Promise<void>(res => ws.on('close', () => res()));
  await new Promise<void>((res, rej) => { ws.once('open', () => res()); ws.once('error', rej); });
  const streamSid = `MZ${sid.slice(2)}`;
  let seq = 0;
  let stopped = false;
  const frame = (m: object) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ sequenceNumber: String(++seq), ...m })); };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    frame({ event: 'stop', streamSid, stop: { accountSid: 'ACtest', callSid: sid } });
  };
  cleanups.push(async () => { stop(); ws.close(); await closed; });

  ws.send(JSON.stringify({ event: 'connected', protocol: 'Call', version: '1.0.0' }));
  frame({
    event: 'start', streamSid,
    start: {
      accountSid: 'ACtest', streamSid, callSid: sid, tracks: ['inbound'],
      mediaFormat: { encoding: 'audio/x-mulaw', sampleRate: 8000, channels: 1 },
      customParameters: { token },
    },
  });
  const media = (n = 1) => {
    for (let i = 0; i < n; i++) {
      frame({ event: 'media', streamSid, media: { track: 'inbound', chunk: String(seq), timestamp: String(seq * 20), payload: Buffer.alloc(160, 0xff).toString('base64') } });
    }
  };
  return { sid, ws, fromServer, closed, streamSid, media, stop };
}

/** What GuardLine told Twilio's REST API to do with this call. */
async function redirectFor(gl: GL, sid: string, timeout = 4000): Promise<string> {
  await expect.poll(() => gl.deps.control.updateCall.mock.calls.filter((c: any[]) => c[0] === sid).length, { timeout }).toBe(1);
  return gl.deps.control.updateCall.mock.calls.find((c: any[]) => c[0] === sid)![1] as string;
}
const attr = (twiml: string, re: RegExp) => unescapeXml(re.exec(twiml)![1]);

describe('end-to-end calls (Twilio and OpenAI faked at the edges)', () => {
  it('a clean caller is put through: <Dial> with the clean whisper, logged forwarded with no details under her default', async () => {
    const rt = await fakeRealtime(conversation(['Margaret, please.', 'Priya from Oak Street Pharmacy.', 'Her prescription is ready to pick up.']));
    const gl = await startGuardLine(rt.url);
    gl.deps.screen.mockResolvedValue({ action: 'approve', confidence: 0.93, reasoning: 'A pharmacy with a routine reason.', red_flags: [], iteration: 1 });
    expect(gl.r.visibility).toBe('concerns');

    const call = await placeCall(gl);
    // The caller's audio is relayed once the voice session is open.
    await expect.poll(() => rt.received.some(m => m.type === 'session.update')).toBe(true);
    call.media(5);
    const twiml = await redirectFor(gl, call.sid);

    // The Realtime session was opened with the key and model, got the caller's audio, and was told to stop improvising.
    expect(rt.handshakes[0].headers.authorization).toBe('Bearer sk-test');
    expect(new URL(rt.handshakes[0].url!, 'ws://x').searchParams.get('model')).toBeTruthy();
    await expect.poll(() => rt.received.some(m => m.type === 'input_audio_buffer.append' && typeof m.audio === 'string')).toBe(true);
    expect(rt.received.filter(m => m.type === 'session.update').at(-1).session.audio.input.turn_detection.create_response).toBe(false);
    // The assistant's audio reached the caller on the Twilio stream.
    expect(call.fromServer.some(m => m.event === 'media' && m.streamSid === call.streamSid)).toBe(true);

    expect(twiml).toContain(xmlEscape(LINES.forward));
    expect(twiml).toContain(`<Number url=`);
    expect(twiml).toContain(`>${gl.r.real_number}</Number></Dial>`);
    expect(twiml).toContain(`callerId="${gl.r.guardline_number}"`);
    const whisperUrl = attr(twiml, /<Number url="([^"]+)"/);
    expect(whisperUrl).toContain('kind=forwarded');
    call.stop(); // Twilio stops the stream once the redirect takes effect

    // Twilio fetches the whisper when she picks up.
    const w = await webhook(gl, whisperUrl, { AccountSid: 'ACtest', CallSid: callSid(), From: gl.r.guardline_number, To: gl.r.real_number });
    expect(w.status).toBe(200);
    expect(w.body).toContain(xmlEscape(WHISPER.forwarded));
    expect(w.body).not.toContain('Careful');

    await expect.poll(() => getCallById(gl.deps.db, gl.r.id, call.sid)?.outcome).toBe('forwarded');
    expect(getCallById(gl.deps.db, gl.r.id, call.sid)).toMatchObject({
      outcome: 'forwarded', decision_source: 'screener',
      caller_number: '', caller_name: null, stated_purpose: null, risk_reasoning: null, transcript: null, red_flags: [],
    });
  });

  it('a gift-card scammer is stopped: blocked, with the voicemail TwiML', async () => {
    const rt = await fakeRealtime(conversation([
      'The homeowner.',
      'Officer Daniels with the tax office.',
      'She owes back taxes and must pay today with gift cards or a warrant goes out.',
    ]));
    const gl = await startGuardLine(rt.url);
    gl.deps.screen.mockResolvedValue({ action: 'reject', confidence: 0.03, reasoning: 'Demands payment in gift cards under threat.', red_flags: ['asked for gift cards', 'threat of arrest'], iteration: 1 });

    const call = await placeCall(gl);
    call.media(3);
    const twiml = await redirectFor(gl, call.sid);
    call.stop();

    expect(twiml).toContain(xmlEscape(LINES.block));
    expect(twiml).toMatch(/<Record [^>]*action="[^"]*\/voice\/voicemail\?rid=/);
    expect(twiml).toContain('recordingStatusCallback=');
    expect(twiml).toContain('<Hangup/>');
    expect(twiml).not.toContain('<Dial');
    await expect.poll(() => getCallById(gl.deps.db, gl.r.id, call.sid)?.outcome).toBe('blocked');
    const rec = getCallById(gl.deps.db, gl.r.id, call.sid)!;
    // A stopped call keeps its details for the family.
    expect(rec.caller_number).toBe(CALLER);
    expect(rec.transcript).toContain('gift cards');
    expect(gl.deps.alert).toHaveBeenCalledWith('blocked', expect.objectContaining({ id: gl.r.id }));
  });

  it('the Realtime server closing the socket mid-call still rings her, held with a caution', async () => {
    const rt = await fakeRealtime((ws) => {
      receptionist(ws, LINES.askWho);
      caller(ws, 'Margaret, please.');
      setTimeout(() => ws.close(1011, 'server error'), 30);
    });
    const gl = await startGuardLine(rt.url);
    const call = await placeCall(gl);
    call.media(2);
    const twiml = await redirectFor(gl, call.sid);
    call.stop();

    expect(twiml).toContain(xmlEscape(LINES.unsure));
    expect(twiml).toContain(`>${gl.r.real_number}</Number></Dial>`);
    const whisperUrl = attr(twiml, /<Number url="([^"]+)"/);
    expect(whisperUrl).toContain('kind=held');
    const w = await webhook(gl, whisperUrl, { AccountSid: 'ACtest', CallSid: callSid(), From: gl.r.guardline_number, To: gl.r.real_number });
    expect(w.body).toContain(xmlEscape(WHISPER.held(gl.r.family_name)));
    await expect.poll(() => getCallById(gl.deps.db, gl.r.id, call.sid)?.outcome).toBe('held');
    expect(getCallById(gl.deps.db, gl.r.id, call.sid)).toMatchObject({ decision_source: 'error' });
    expect(gl.deps.screen).not.toHaveBeenCalled();
  });

  it('the screener throwing still rings her, with a caution', async () => {
    const rt = await fakeRealtime(conversation(['Margaret.', 'Sam from the library.', 'Her book is overdue.']));
    const gl = await startGuardLine(rt.url);
    gl.deps.screen.mockRejectedValue(new Error('500 Internal Server Error'));

    const call = await placeCall(gl);
    call.media(2);
    const twiml = await redirectFor(gl, call.sid);
    call.stop();

    expect(gl.deps.screen).toHaveBeenCalledTimes(1);
    expect(twiml).toContain(xmlEscape(LINES.unsure));
    expect(twiml).toContain(`>${gl.r.real_number}</Number></Dial>`);
    expect(attr(twiml, /<Number url="([^"]+)"/)).toContain('kind=held');
    await expect.poll(() => getCallById(gl.deps.db, gl.r.id, call.sid)?.outcome).toBe('held');
    expect(getCallById(gl.deps.db, gl.r.id, call.sid)).toMatchObject({ decision_source: 'error' });
  });

  it('no answer, then her carrier hands the call back: it ends in a message offer, never a dropped call', async () => {
    const rt = await fakeRealtime(conversation(['Margaret, please.', 'Priya from Oak Street Pharmacy.', 'Her prescription is ready to pick up.']));
    const gl = await startGuardLine(rt.url);
    gl.deps.screen.mockResolvedValue({ action: 'approve', confidence: 0.93, reasoning: 'Pharmacy.', red_flags: [], iteration: 1 });

    const call = await placeCall(gl);
    const twiml = await redirectFor(gl, call.sid);
    call.stop();
    const afterDialUrl = attr(twiml, /<Dial [^>]*action="([^"]+)"/);
    expect(afterDialUrl).toContain('/voice/after-dial?rid=');

    // Twilio rang her for 18 s and nobody picked up.
    const after = await webhook(gl, afterDialUrl, { AccountSid: 'ACtest', CallSid: call.sid, From: CALLER, To: gl.r.guardline_number, DialCallStatus: 'no-answer', DialCallDuration: '0' });
    expect(after.status).toBe(200);
    expect(after.body).toMatch(/<Dial|<Record/);
    expect(after.body).toContain('<Record');

    // Her carrier's no-answer forward sends a call back to the GuardLine number, from the GuardLine number.
    const back = await webhook(gl, `${BASE}/voice/incoming`, incomingParams(callSid(), gl.r.guardline_number, gl.r.guardline_number));
    expect(back.status).toBe(200);
    expect(back.body).toMatch(/<Dial|<Record/);
    expect(back.body).toContain(xmlEscape(LINES.notAvailable));
    expect(back.body).toContain('<Record');
    // Not streamed again (that would loop): exactly one media-stream session for the whole thing.
    expect(back.body).not.toContain('<Stream');
    expect(rt.handshakes).toHaveLength(1);
  });

  it('over MAX_SCREENINGS_PER_PERSON (1), a second simultaneous call rings through with the caution', async () => {
    // The first caller is still being asked questions (the session stays open, nobody speaks yet).
    const rt = await fakeRealtime(() => {});
    const gl = await startGuardLine(rt.url, { MAX_SCREENINGS_PER_PERSON: '1' });
    expect(gl.deps.config.maxScreeningsPerPerson).toBe(1);

    const first = await placeCall(gl);
    await expect.poll(() => rt.received.some(m => m.type === 'session.update')).toBe(true);
    const second = await placeCall(gl, OTHER_CALLER);

    const twiml = await redirectFor(gl, second.sid);
    second.stop();
    expect(twiml).toContain(xmlEscape(LINES.unsure));
    expect(twiml).toContain(`>${gl.r.real_number}</Number></Dial>`);
    expect(attr(twiml, /<Number url="([^"]+)"/)).toContain('kind=held');
    await expect.poll(() => getCallById(gl.deps.db, gl.r.id, second.sid)?.outcome).toBe('held');
    expect(getCallById(gl.deps.db, gl.r.id, second.sid)).toMatchObject({ decision_source: 'error', caller_number: OTHER_CALLER });
    // No voice session for the second call, and the first is still being screened.
    await tick(50);
    expect(rt.handshakes).toHaveLength(1);
    expect(gl.deps.control.updateCall.mock.calls.some((c: any[]) => c[0] === first.sid)).toBe(false);
    expect(getCallById(gl.deps.db, gl.r.id, first.sid)).toBeNull();
  });
});
