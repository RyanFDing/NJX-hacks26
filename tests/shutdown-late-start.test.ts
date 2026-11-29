// A media stream that connected before shutdown began, but whose start message arrives after, is
// refused so Twilio's fallback <Dial> rings her at once (FAIL-OPEN-REVIEW-2 m1). The shutdown flag
// lives for the whole module, so the server modules are loaded afresh here.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { WebSocketServer, WebSocket } from 'ws';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { makeDeps, makeConfig, makeDb, addMargaret } from './helpers.js';

const cleanups: (() => void)[] = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

describe('shutdown', () => {
  it('a stream whose start arrives after shutdown began is refused, and no voice session starts', async () => {
    let voiceSessions = 0;
    const wss = new WebSocketServer({ port: 0 });
    wss.on('connection', () => { voiceSessions++; });
    cleanups.push(() => wss.close());
    vi.resetModules();
    const { createServer_ } = await import('../src/index.js');
    const { registerPendingStream } = await import('../src/pending.js');
    const { stopAcceptingStreams } = await import('../src/ws-handler.js');
    const db = makeDb();
    const deps = makeDeps(db, makeConfig({ OPENAI_REALTIME_URL: `ws://127.0.0.1:${(wss.address() as AddressInfo).port}` }));
    const r = addMargaret(db);
    const server: Server = createServer_(deps);
    await new Promise<void>(res => server.listen(0, '127.0.0.1', res));
    cleanups.push(() => server.close());
    const token = registerPendingStream({ callSid: 'CAlate', recipientId: r.id, callerNumber: '+15559990000' });
    const ws = new WebSocket(`ws://127.0.0.1:${(server.address() as AddressInfo).port}/media-stream`);
    cleanups.push(() => ws.close());
    await new Promise<void>(res => ws.on('open', () => res()));
    const closed = new Promise<void>(res => ws.on('close', () => res()));
    stopAcceptingStreams();
    ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZlate', callSid: 'CAlate', customParameters: { token } } }));
    await closed;
    await new Promise(res => setTimeout(res, 100));
    expect(voiceSessions).toBe(0);
    expect(deps.control.updateCall).not.toHaveBeenCalled();
  });
});
