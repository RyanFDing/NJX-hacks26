import { describe, it, expect, afterEach } from 'vitest';
import { WebSocketServer, WebSocket } from 'ws';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { createServer_ } from '../src/index.js';
import { registerPendingStream } from '../src/pending.js';
import { getCallById } from '../src/db.js';
import { LINES } from '../src/core/lines.js';
import { makeDeps, makeConfig, makeDb, addMargaret } from './helpers.js';

const cleanups: (() => void)[] = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

/** A stand-in for the OpenAI Realtime server that plays a scripted conversation. */
function fakeRealtime(script: (ws: WebSocket, received: any[]) => void) {
  const wss = new WebSocketServer({ port: 0 });
  const received: any[] = [];
  wss.on('connection', (ws) => {
    ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      received.push(m);
      // Like the real server: confirm the session settings.
      if (m.type === 'session.update') ws.send(JSON.stringify({ type: 'session.updated', session: m.session }));
    });
    script(ws, received);
  });
  cleanups.push(() => wss.close());
  return { url: `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`, received };
}

async function start(realtimeUrl: string) {
  const db = makeDb();
  const deps = makeDeps(db, makeConfig({ OPENAI_REALTIME_URL: realtimeUrl }));
  const r = addMargaret(db);
  const server: Server = createServer_(deps);
  await new Promise<void>(res => server.listen(0, '127.0.0.1', res));
  cleanups.push(() => server.close());
  const port = (server.address() as AddressInfo).port;
  return { deps, r, wsUrl: `ws://127.0.0.1:${port}/media-stream` };
}

function twilioClient(url: string) {
  const ws = new WebSocket(url);
  cleanups.push(() => ws.close());
  const closed = new Promise<void>(res => ws.on('close', () => res()));
  const opened = new Promise<void>(res => ws.on('open', () => res()));
  return { ws, closed, opened };
}

const say = (ws: WebSocket, text: string) => ws.send(JSON.stringify({ type: 'response.output_audio_transcript.done', transcript: text }));
const hear = (ws: WebSocket, text: string) => ws.send(JSON.stringify({ type: 'conversation.item.input_audio_transcription.completed', transcript: text }));

describe('media-stream bridge', () => {
  it('a database error when a stream starts closes that stream (Twilio then dials her) and does not crash the server (fail-open review 2 m2)', async () => {
    const rt = fakeRealtime(() => {});
    const { deps, r, wsUrl } = await start(rt.url);
    const token = registerPendingStream({ callSid: 'CAdb', recipientId: r.id, callerNumber: '+15559990000' });
    const orig = deps.db.prepare.bind(deps.db);
    (deps.db as any).prepare = (sql: string) => { if (/FROM recipients/i.test(sql)) throw new Error('SQLITE_IOERR: disk I/O error'); return orig(sql); };
    const c = twilioClient(wsUrl);
    await c.opened;
    c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZdb', callSid: 'CAdb', customParameters: { token } } }));
    await c.closed;
    (deps.db as any).prepare = orig;
    // The server is still up: another stream can connect.
    const again = twilioClient(wsUrl);
    await again.opened;
  });

  it('closes a stream that has no valid token (no stranger can start a session)', async () => {
    const rt = fakeRealtime(() => {});
    const { wsUrl } = await start(rt.url);
    const c = twilioClient(wsUrl);
    await c.opened;
    c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZ1', callSid: 'CA1', customParameters: { token: 'made-up' } } }));
    await c.closed;
    expect(rt.received).toEqual([]);
  });

  it('runs a whole call: GA session, the three questions, screening, then Twilio is told to put it through', async () => {
    const rt = fakeRealtime((ws) => {
      setTimeout(() => {
        say(ws, LINES.askWho); hear(ws, 'Margaret, please.');
        say(ws, LINES.askName); hear(ws, 'Priya from Oak Street Pharmacy.');
        say(ws, LINES.askReason); hear(ws, 'Her prescription is ready.');
        say(ws, LINES.waiting);
      }, 50);
    });
    const { deps, r, wsUrl } = await start(rt.url);
    deps.screen.mockResolvedValue({ action: 'approve', confidence: 0.93, reasoning: 'Pharmacy.', red_flags: [], iteration: 1 });
    const token = registerPendingStream({ callSid: 'CA7', recipientId: r.id, callerNumber: '+15559990000' });
    const c = twilioClient(wsUrl);
    await c.opened;
    c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZ7', callSid: 'CA7', customParameters: { token } } }));
    await expect.poll(() => deps.control.updateCall.mock.calls.length, { timeout: 4000 }).toBe(1);
    expect(deps.control.updateCall.mock.calls[0][0]).toBe('CA7');
    expect(deps.control.updateCall.mock.calls[0][1]).toContain('<Dial');
    const updates = rt.received.filter(m => m.type === 'session.update');
    expect(updates[0].session.audio.input.format.type).toBe('audio/pcmu');
    // Once screening starts the assistant stops replying on its own.
    expect(updates.at(-1).session.audio.input.turn_detection.create_response).toBe(false);
    expect(getCallById(deps.db, r.id, 'CA7')!.outcome).toBe('forwarded');
  });

  it('when the Realtime server drops, the call is put through with a caution', async () => {
    const rt = fakeRealtime((ws) => setTimeout(() => ws.terminate(), 50));
    const { deps, r, wsUrl } = await start(rt.url);
    const token = registerPendingStream({ callSid: 'CA8', recipientId: r.id, callerNumber: '+15559990000' });
    const c = twilioClient(wsUrl);
    await c.opened;
    c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZ8', callSid: 'CA8', customParameters: { token } } }));
    await expect.poll(() => deps.control.updateCall.mock.calls.length, { timeout: 4000 }).toBe(1);
    expect(deps.control.updateCall.mock.calls[0][1]).toContain('kind=held');
    expect(getCallById(deps.db, r.id, 'CA8')).toMatchObject({ outcome: 'held', decision_source: 'error' });
  });

  it('a voice session that never starts is put through with a caution within seconds (fail-open review B2)', async () => {
    const rt = fakeRealtime((ws) => { ws.removeAllListeners('message'); ws.on('message', () => {}); });
    const { deps, r, wsUrl } = await start(rt.url);
    const token = registerPendingStream({ callSid: 'CA20', recipientId: r.id, callerNumber: '+15559990000' });
    const c = twilioClient(wsUrl);
    await c.opened;
    c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZ20', callSid: 'CA20', customParameters: { token } } }));
    await expect.poll(() => deps.control.updateCall.mock.calls.length, { timeout: 8000 }).toBe(1);
    expect(getCallById(deps.db, r.id, 'CA20')).toMatchObject({ outcome: 'held', decision_source: 'error' });
  }, 12000);

  it('a Realtime error before the session starts fails open at once (B2)', async () => {
    const rt = fakeRealtime((ws) => { ws.removeAllListeners('message'); ws.on('message', () => ws.send(JSON.stringify({ type: 'error', error: { message: 'insufficient_quota' } }))); });
    const { deps, r, wsUrl } = await start(rt.url);
    const token = registerPendingStream({ callSid: 'CA21', recipientId: r.id, callerNumber: '+15559990000' });
    const c = twilioClient(wsUrl);
    await c.opened;
    c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZ21', callSid: 'CA21', customParameters: { token } } }));
    await expect.poll(() => deps.control.updateCall.mock.calls.length, { timeout: 3000 }).toBe(1);
    expect(getCallById(deps.db, r.id, 'CA21')).toMatchObject({ outcome: 'held' });
  });

  // After the session is ready (FAIL-OPEN-REVIEW-2 M1): a failed reply or a real error fails open; a cancel race does not.
  for (const [name, ev, failsOpen] of [
    ['a failed reply', { type: 'response.done', response: { status: 'failed', status_details: { error: { message: 'insufficient_quota' } } } }, true],
    ['an error after the session is ready', { type: 'error', error: { code: 'server_error', message: 'The server had an error' } }, true],
    ['a harmless cancel race', { type: 'error', error: { code: 'response_cancel_not_active', message: 'Cancellation failed: no active response found' } }, false],
  ] as const) {
    it(`${name} ${failsOpen ? 'puts the call through with a caution' : 'changes nothing'} (fail-open review 2 M1)`, async () => {
      const rt = fakeRealtime((ws) => { ws.on('message', (d) => { if (JSON.parse(d.toString()).type === 'response.create') ws.send(JSON.stringify(ev)); }); });
      const { deps, r, wsUrl } = await start(rt.url);
      const sid = `CAm1${name.length}`;
      const token = registerPendingStream({ callSid: sid, recipientId: r.id, callerNumber: '+15559990000' });
      const c = twilioClient(wsUrl);
      await c.opened;
      c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: `MZ${sid}`, callSid: sid, customParameters: { token } } }));
      if (failsOpen) {
        await expect.poll(() => deps.control.updateCall.mock.calls.length, { timeout: 3000 }).toBe(1);
        expect(getCallById(deps.db, r.id, sid)).toMatchObject({ outcome: 'held' });
      } else {
        await new Promise(res => setTimeout(res, 400));
        expect(deps.control.updateCall).not.toHaveBeenCalled();
      }
    });
  }

  it('the media stream dropping without a stop is not recorded as the caller hanging up (M3)', async () => {
    const rt = fakeRealtime(() => {});
    const { deps, r, wsUrl } = await start(rt.url);
    const token = registerPendingStream({ callSid: 'CA22', recipientId: r.id, callerNumber: '+15559990000' });
    const c = twilioClient(wsUrl);
    await c.opened;
    c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZ22', callSid: 'CA22', customParameters: { token } } }));
    await new Promise(res => setTimeout(res, 200));
    c.ws.terminate();
    await expect.poll(() => getCallById(deps.db, r.id, 'CA22')?.outcome, { timeout: 3000 }).toBe('held');
  });

  it('one address cannot crowd out Twilio: unstarted sockets are capped per address, a Twilio-signed one is not (relay 1100 M3)', async () => {
    const rt = fakeRealtime(() => {});
    const { deps, wsUrl } = await start(rt.url);
    const idle = [twilioClient(wsUrl), twilioClient(wsUrl), twilioClient(wsUrl)];
    await Promise.all(idle.map(c => c.opened));
    const fourth = twilioClient(wsUrl);
    await fourth.closed; // refused at once
    const twilio = (await import('twilio')).default;
    const sig = twilio.getExpectedTwilioSignature(deps.config.twilioAuthToken, `${deps.config.publicBaseUrl}/media-stream`, {});
    const signed = new WebSocket(wsUrl, { headers: { 'X-Twilio-Signature': sig } });
    cleanups.push(() => signed.close());
    await new Promise<void>((res, rej) => { signed.on('open', () => res()); signed.on('close', () => rej(new Error('signed stream was refused'))); });
    expect(signed.readyState).toBe(WebSocket.OPEN);
  });

  it('the caller hanging up mid-call is logged as hung_up', async () => {
    const rt = fakeRealtime((ws) => setTimeout(() => { say(ws, LINES.askWho); hear(ws, 'Uh, hello?'); }, 30));
    const { deps, r, wsUrl } = await start(rt.url);
    const token = registerPendingStream({ callSid: 'CA9', recipientId: r.id, callerNumber: '+15559990000' });
    const c = twilioClient(wsUrl);
    await c.opened;
    c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZ9', callSid: 'CA9', customParameters: { token } } }));
    await new Promise(res => setTimeout(res, 300));
    c.ws.send(JSON.stringify({ event: 'stop' }));
    await expect.poll(() => getCallById(deps.db, r.id, 'CA9')?.outcome, { timeout: 3000 }).toBe('hung_up');
    expect(deps.control.updateCall).not.toHaveBeenCalled();
  });
});
