// Operations: graceful shutdown with a call in flight, and log hygiene (no phone numbers, emails
// or call text in the host's logs). Lane G4.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { WebSocketServer, WebSocket } from 'ws';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { getCallById } from '../src/db.js';
import { LINES } from '../src/core/lines.js';
import { installLogHygiene, redactLogText, MAX_LOG_LINE, logCrash } from '../src/log-hygiene.js';
import { makeDeps, makeConfig, makeDb, addMargaret } from './helpers.js';

const cleanups: (() => void)[] = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

function fakeRealtime(script: (ws: WebSocket) => void) {
  const wss = new WebSocketServer({ port: 0 });
  wss.on('connection', (ws) => {
    ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      if (m.type === 'session.update') ws.send(JSON.stringify({ type: 'session.updated', session: m.session }));
    });
    script(ws);
  });
  cleanups.push(() => wss.close());
  return `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`;
}
const say = (ws: WebSocket, text: string) => ws.send(JSON.stringify({ type: 'response.output_audio_transcript.done', transcript: text }));
const hear = (ws: WebSocket, text: string) => ws.send(JSON.stringify({ type: 'conversation.item.input_audio_transcription.completed', transcript: text }));

// ws-handler's "stop accepting streams" flag lives for the whole module, as it should in a process
// that is shutting down, so every test loads the server modules afresh.
let registerPendingStream: typeof import('../src/pending.js').registerPendingStream;
let makeShutdown: typeof import('../src/shutdown.js').makeShutdown;

async function start(realtimeUrl: string) {
  vi.resetModules();
  const { createServer_ } = await import('../src/index.js');
  ({ registerPendingStream } = await import('../src/pending.js'));
  ({ makeShutdown } = await import('../src/shutdown.js'));
  const db = makeDb();
  const deps = makeDeps(db, makeConfig({ OPENAI_REALTIME_URL: realtimeUrl }));
  const r = addMargaret(db);
  const server: Server = createServer_(deps);
  await new Promise<void>(res => server.listen(0, '127.0.0.1', res));
  cleanups.push(() => { if (server.listening) server.close(); });
  const port = (server.address() as AddressInfo).port;
  return { deps, r, server, wsUrl: `ws://127.0.0.1:${port}/media-stream` };
}

function twilioClient(url: string) {
  const ws = new WebSocket(url);
  cleanups.push(() => ws.close());
  const closed = new Promise<void>(res => ws.on('close', () => res()));
  const opened = new Promise<void>(res => ws.on('open', () => res()));
  return { ws, closed, opened };
}

describe('graceful shutdown with a call in flight', () => {
  it('puts the call being checked straight through to her, then closes the server and the database', async () => {
    // The caller is mid-conversation: one question asked and answered, no decision yet.
    const rt = fakeRealtime((ws) => setTimeout(() => { say(ws, LINES.askWho); hear(ws, 'Margaret, please.'); }, 30));
    const { deps, r, server, wsUrl } = await start(rt);
    const token = registerPendingStream({ callSid: 'CA90', recipientId: r.id, callerNumber: '+15559990000' });
    const c = twilioClient(wsUrl);
    await c.opened;
    // Like Twilio: once the call is redirected to a <Dial>, Twilio ends the media stream.
    const order: string[] = [];
    deps.control.updateCall.mockImplementation(async () => { order.push('put through'); c.ws.close(); });
    c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZ90', callSid: 'CA90', customParameters: { token } } }));
    await new Promise(res => setTimeout(res, 300));
    expect(deps.control.updateCall).not.toHaveBeenCalled();

    const exit = vi.fn((code: number) => { order.push(`exit ${code}`); });
    const shutdown = makeShutdown({ server, db: deps.db, exit, forceExitMs: 8_000 });
    const again = shutdown(); // a repeated signal must not run a second shutdown
    await shutdown();
    await again;

    expect(deps.control.updateCall).toHaveBeenCalledTimes(1);
    const [sid, twiml] = deps.control.updateCall.mock.calls[0];
    expect(sid).toBe('CA90');
    // Rung straight to her real number, with no whisper or callback to the server that is going away.
    expect(twiml).toContain('<Dial');
    expect(twiml).toContain(r.real_number);
    expect(twiml).not.toContain('/voice/');
    expect(order).toEqual(['put through', 'exit 0']);
    expect(server.listening).toBe(false);
    expect(deps.db.open).toBe(false);
  }, 12_000);

  it('records the call honestly before the database closes', async () => {
    const rt = fakeRealtime((ws) => setTimeout(() => { say(ws, LINES.askWho); hear(ws, 'Margaret, please.'); }, 30));
    const { deps, r, server, wsUrl } = await start(rt);
    const token = registerPendingStream({ callSid: 'CA91', recipientId: r.id, callerNumber: '+15559990000' });
    const c = twilioClient(wsUrl);
    await c.opened;
    deps.control.updateCall.mockImplementation(async () => { c.ws.close(); });
    c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZ91', callSid: 'CA91', customParameters: { token } } }));
    await new Promise(res => setTimeout(res, 300));
    let saved: ReturnType<typeof getCallById> | undefined;
    const exit = vi.fn(() => { /* read the record the moment before the process would end */ });
    const origClose = deps.db.close.bind(deps.db);
    deps.db.close = () => { saved = getCallById(deps.db, r.id, 'CA91'); return origClose(); };
    await makeShutdown({ server, db: deps.db, exit, forceExitMs: 8_000 })();
    expect(saved).toMatchObject({ outcome: 'held', decision_source: 'direct' });
    // Under her default ("concerns only") a call rung through unchecked keeps no details, as she was told.
    expect(exit).toHaveBeenCalledWith(0);
  }, 12_000);

  // Note: the listening socket closes at once, so this passes on TCP refusal alone; the bridge's own
  // stopAcceptingStreams guard covers an upgrade already in flight and is not separately proven here.
  it('a new media stream once shutdown has begun never starts a check', async () => {
    const rt = fakeRealtime(() => {});
    const { deps, r, server, wsUrl } = await start(rt);
    const exit = vi.fn();
    const done = makeShutdown({ server, db: deps.db, exit, forceExitMs: 8_000 })();
    // The listening socket is closed at once; a stream that was mid-handshake gets closed by the bridge.
    const token = registerPendingStream({ callSid: 'CA92', recipientId: r.id, callerNumber: '+15559990000' });
    const ws = new WebSocket(wsUrl);
    const result = await new Promise<string>(res => { ws.on('error', () => res('refused')); ws.on('close', () => res('closed')); ws.on('open', () => ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZ92', callSid: 'CA92', customParameters: { token } } }))); });
    expect(['refused', 'closed']).toContain(result);
    await done;
    expect(deps.control.updateCall).not.toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('stops with exit 1 if connections never close (the host would kill it anyway)', async () => {
    const rt = fakeRealtime(() => {});
    const { deps, r, server, wsUrl } = await start(rt);
    const token = registerPendingStream({ callSid: 'CA93', recipientId: r.id, callerNumber: '+15559990000' });
    const c = twilioClient(wsUrl);
    await c.opened;
    c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZ93', callSid: 'CA93', customParameters: { token } } }));
    await new Promise(res => setTimeout(res, 200));
    // Twilio never ends this stream.
    const exit = vi.fn();
    void makeShutdown({ server, db: deps.db, exit, failOpenBudgetMs: 200, forceExitMs: 600 })();
    await expect.poll(() => exit.mock.calls.length, { timeout: 3000 }).toBe(1);
    expect(exit).toHaveBeenCalledWith(1);
    expect(deps.control.updateCall).toHaveBeenCalledTimes(1); // she was still rung first
  });
});

describe('log hygiene', () => {
  it('masks phone numbers in any common format, and email addresses', () => {
    for (const n of ['+15558675309', '(555) 867-5309', '555-867-5309', '555.867.5309', '+1 555 867 5309', '8675309']) {
      const out = redactLogText(`The 'To' number ${n} is not a valid phone number.`);
      expect(out).not.toMatch(/867.?5309/);
      expect(out).toContain('[number …09]');
    }
    expect(redactLogText('reply to grandson.fake@example.com now')).toBe('reply to [email] now');
    expect(redactLogText('/voice/incoming?From=%2B15558675309&To=%2b15550001111')).toBe('/voice/incoming?From=[number …09]&To=[number …11]');
    for (const n of ['tel%3A%2B15558675309', 'to_15558675309', '555/867/5309', '555\u00A0867\u00A05309']) expect(redactLogText(n)).not.toMatch(/867.?5309/);
    expect(redactLogText('at 2026-11-28 17:21:40 UTC')).toBe('at 2026-11-28 17:21:40 UTC');
    const big = 'x'.repeat(400_000) + ' +15558675309';
    const t = Date.now();
    expect(redactLogText(big)).toMatch(/characters cut/);
    // A cut never leaves half an email or number behind.
    const edge = 'y '.repeat(397) + 'grandson.fake@example.com and +15558675309 ' + 'z'.repeat(2000);
    const cut = redactLogText(edge);
    expect(cut).not.toMatch(/grandson|example|5558675309|867/);
    expect(cut).toMatch(/\[\d+ characters cut\]/);
    expect(Date.now() - t).toBeLessThan(2000); // without the early cut this took minutes
  });

  it('leaves ids, dates, ports, counts and masked numbers alone', () => {
    const line = '[CA1234567890abcdef1234567890abcdef] forwarded (rules) for caller …1111 on 2026-11-28 port 8080, 3 calls, 15000 ms, PN0123456789abcdef';
    expect(redactLogText(line)).toBe(line);
  });

  it('cuts very long lines, which are most likely call text or a request body', () => {
    const out = redactLogText('x'.repeat(MAX_LOG_LINE + 500));
    expect(out.length).toBeLessThan(MAX_LOG_LINE + 60);
    expect(out).toMatch(/500 characters cut/);
  });

  it('a crash is logged through the same filter, then exits 1 as Node would', () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
    const restore = installLogHygiene();
    const exit = vi.fn();
    try {
      logCrash(new Error("The 'To' number +15558675309 is not valid"), exit);
    } finally { restore(); spy.mockRestore(); }
    expect(exit).toHaveBeenCalledWith(1);
    expect(lines.join('\n')).toContain('GuardLine stopped on an unexpected error');
    expect(lines.join('\n')).not.toMatch(/867.?5309/);
  });

  it('a whole call that goes wrong in every way leaves no number, email or call text in the logs', async () => {
    const lines: string[] = [];
    const sink = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(m => vi.spyOn(console, m).mockImplementation(sink));
    const restore = installLogHygiene();
    cleanups.push(() => { restore(); spies.forEach(s => s.mockRestore()); });

    const callerWords = [
      'Grandma it is me, I am in jail, call me back at 555 867 5309',
      'Send the gift card numbers to bail.helper.fake@example.com, her Medicare number is 1EG4-TE5-MK73',
    ];
    const rt = fakeRealtime((ws) => setTimeout(() => {
      say(ws, LINES.askWho); hear(ws, callerWords[0]);
      say(ws, LINES.askName); hear(ws, callerWords[1]);
      say(ws, LINES.askReason); hear(ws, 'Please hurry, do not tell anyone.');
      say(ws, LINES.waiting);
    }, 30));
    const { deps, r, wsUrl } = await start(rt);
    // Provider errors that carry a phone number, as Twilio's do. (An error that quoted call text
    // would get through apart from the length cap: GuardLine's own lines never include call text,
    // and that is what this test checks.)
    deps.screen.mockRejectedValue(new Error('429 You exceeded your current quota (request from +15559990000)'));
    deps.control.updateCall.mockRejectedValue(Object.assign(new Error(`The 'To' number ${r.real_number} is not a valid phone number.`), { code: 21211 }));
    const token = registerPendingStream({ callSid: 'CA94', recipientId: r.id, callerNumber: '+15559990000' });
    const c = twilioClient(wsUrl);
    await c.opened;
    c.ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZ94', callSid: 'CA94', customParameters: { token } } }));
    await expect.poll(() => deps.control.updateCall.mock.calls.length, { timeout: 6000 }).toBe(1);
    await expect.poll(() => getCallById(deps.db, r.id, 'CA94')?.outcome, { timeout: 3000 }).toBe('held');
    console.error('Twilio WebSocket error:', new Error('socket hang up from 203.0.113.77'));

    const all = lines.join('\n');
    expect(lines.length).toBeGreaterThan(2); // the call was logged, so the test saw real output
    expect(all).toContain('CA94');
    for (const digits of ['5559990000', '5550001111', '5550002222', '8675309', '2030113']) {
      const spaced = new RegExp(digits.split('').join('[^0-9A-Za-z]{0,2}'));
      expect(all).not.toMatch(spaced);
    }
    expect(all).not.toMatch(/@example\.com/);
    for (const phrase of ['in jail', 'gift card', 'Medicare', 'do not tell anyone', 'Margaret, please']) expect(all).not.toContain(phrase);
  }, 12_000);
});
