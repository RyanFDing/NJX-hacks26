import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import request from 'supertest';
import { WebSocketServer, WebSocket } from 'ws';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import type { Request, Response } from 'express';
import { createApp, createServer_ } from '../src/index.js';
import { registerPendingStream } from '../src/pending.js';
import { getCallById, updateRecipient, hashCode } from '../src/db.js';
import { activeCallCount } from '../src/ws-handler.js';
import { addressKey, rateLimit, resetAuthFailures } from '../src/auth.js';
import { makeDeps, makeConfig, makeDb, addMargaret, ADMIN, BASE } from './helpers.js';

const cleanups: (() => void)[] = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });
beforeEach(() => resetAuthFailures());

/** A Realtime stand-in that confirms the session and then stays quiet. */
function quietRealtime() {
  const wss = new WebSocketServer({ port: 0 });
  let connections = 0;
  wss.on('connection', (ws) => {
    connections++;
    ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      if (m.type === 'session.update') ws.send(JSON.stringify({ type: 'session.updated', session: m.session }));
    });
  });
  cleanups.push(() => wss.close());
  return { url: `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`, connections: () => connections };
}

async function start(env: Record<string, string> = {}) {
  const rt = quietRealtime();
  const db = makeDb();
  const deps = makeDeps(db, makeConfig({ OPENAI_REALTIME_URL: rt.url, TRUST_PROXY: '1', ...env }));
  const r = addMargaret(db);
  const server: Server = createServer_(deps);
  await new Promise<void>(res => server.listen(0, '127.0.0.1', res));
  cleanups.push(() => server.close());
  return { rt, deps, r, wsUrl: `ws://127.0.0.1:${(server.address() as AddressInfo).port}/media-stream` };
}

/** A socket that says it comes from `from` (the server trusts Fly-Client-IP behind the proxy). */
function client(url: string, from: string) {
  const ws = new WebSocket(url, { headers: { 'Fly-Client-IP': from } });
  cleanups.push(() => ws.close());
  const result = new Promise<'open' | 'closed'>(res => {
    ws.on('open', () => setTimeout(() => res(ws.readyState === WebSocket.OPEN ? 'open' : 'closed'), 50));
    ws.on('close', () => res('closed'));
  });
  return { ws, result };
}

function startStream(ws: WebSocket, callSid: string, token: string) {
  ws.send(JSON.stringify({ event: 'start', start: { streamSid: `MZ${callSid}`, callSid, customParameters: { token } } }));
}

describe('security review 2: network limits', () => {
  it('addressKey: IPv4 as is, IPv6 by /64, mapped IPv4 unwrapped', () => {
    expect(addressKey('203.0.113.7')).toBe('203.0.113.7');
    expect(addressKey('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(addressKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(addressKey('2001:db8:1:2:ffff:ffff:ffff:ffff')).toBe('2001:db8:1:2::/64');
    expect(addressKey('2001:0db8:0001:0002::')).toBe('2001:db8:1:2::/64');
    expect(addressKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(addressKey('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
    expect(addressKey(undefined)).toBe('unknown');
  });

  it('H3: 60 idle sockets from 20 addresses do not stop a real stream from being screened', async () => {
    const { rt, deps, r, wsUrl } = await start();
    const idle = [];
    for (let a = 0; a < 20; a++) for (let i = 0; i < 3; i++) idle.push(client(wsUrl, `198.51.100.${a + 1}`));
    expect(new Set(await Promise.all(idle.map(c => c.result)))).toEqual(new Set(['open']));
    const token = registerPendingStream({ callSid: 'CAnet1', recipientId: r.id, callerNumber: '+15559990000' });
    const real = client(wsUrl, '203.0.113.50');
    expect(await real.result).toBe('open');
    startStream(real.ws, 'CAnet1', token);
    await expect.poll(() => rt.connections(), { timeout: 3000 }).toBe(1);
    expect(deps.control.updateCall).not.toHaveBeenCalled();
  });

  it('behind a proxy that is not Fly, the cap counts the X-Forwarded-For client the proxy added, not the proxy', async () => {
    const { wsUrl } = await start();
    const via = (xff: string) => {
      const ws = new WebSocket(wsUrl, { headers: { 'X-Forwarded-For': xff } });
      cleanups.push(() => ws.close());
      return new Promise<'open' | 'closed'>(res => {
        ws.on('open', () => setTimeout(() => res(ws.readyState === WebSocket.OPEN ? 'open' : 'closed'), 50));
        ws.on('close', () => res('closed'));
      });
    };
    // Three idle sockets from one client fill its cap; a fake first entry does not dodge it.
    expect(await Promise.all([via('198.51.100.7'), via('198.51.100.7'), via('1.2.3.4, 198.51.100.7')])).toEqual(['open', 'open', 'open']);
    expect(await via('9.9.9.9, 198.51.100.7')).toBe('closed');
    // Another client behind the same proxy is not affected.
    expect(await via('203.0.113.80')).toBe('open');
  });

  it('H3: the per-address cap covers a whole IPv6 /64', async () => {
    const { wsUrl } = await start();
    const same64 = ['2001:db8:5:6::1', '2001:db8:5:6::2', '2001:db8:5:6:abcd::9'].map(a => client(wsUrl, a));
    expect(await Promise.all(same64.map(c => c.result))).toEqual(['open', 'open', 'open']);
    expect(await client(wsUrl, '2001:db8:5:6:ffff::4').result).toBe('closed');
    expect(await client(wsUrl, '2001:db8:5:7::1').result).toBe('open');
  });

  it('M3: over the per-person cap, the call rings through with the caution, logged held, one alert', async () => {
    await expect.poll(() => activeCallCount()).toBe(0);
    const { rt, deps, r, wsUrl } = await start({ MAX_SCREENINGS_PER_PERSON: '1' });
    const t1 = registerPendingStream({ callSid: 'CAcap1', recipientId: r.id, callerNumber: '+15559990001' });
    const first = client(wsUrl, '203.0.113.1');
    await first.result;
    startStream(first.ws, 'CAcap1', t1);
    await expect.poll(() => activeCallCount()).toBe(1);

    const t2 = registerPendingStream({ callSid: 'CAcap2', recipientId: r.id, callerNumber: '+15559990002' });
    const second = client(wsUrl, '203.0.113.2');
    await second.result;
    startStream(second.ws, 'CAcap2', t2);
    await expect.poll(() => deps.control.updateCall.mock.calls.length).toBe(1);
    expect(deps.control.updateCall.mock.calls[0][0]).toBe('CAcap2');
    expect(deps.control.updateCall.mock.calls[0][1]).toContain('kind=held');
    expect(getCallById(deps.db, r.id, 'CAcap2')).toMatchObject({ outcome: 'held', decision_source: 'error' });
    expect(deps.alert.mock.calls.filter(c => c[0] === 'held')).toHaveLength(1);
    expect(rt.connections()).toBe(1); // no voice session was opened for the over-cap call
    expect(activeCallCount()).toBe(1);
  });

  it('M3: the overall cap applies across people', async () => {
    await expect.poll(() => activeCallCount()).toBe(0);
    const { deps, r, wsUrl } = await start({ MAX_SCREENINGS: '1' });
    const other = addMargaret(deps.db, { name: 'Ruth', real_number: '+15550003333', guardline_number: '+15550004444' });
    const t1 = registerPendingStream({ callSid: 'CAall1', recipientId: r.id, callerNumber: '+15559990001' });
    const a = client(wsUrl, '203.0.113.1');
    await a.result;
    startStream(a.ws, 'CAall1', t1);
    await expect.poll(() => activeCallCount()).toBe(1);
    const t2 = registerPendingStream({ callSid: 'CAall2', recipientId: other.id, callerNumber: '+15559990002' });
    const b = client(wsUrl, '203.0.113.2');
    await b.result;
    startStream(b.ws, 'CAall2', t2);
    await expect.poll(() => getCallById(deps.db, other.id, 'CAall2')?.outcome).toBe('held');
  });

  it('M3: the caps default to 20 overall and 3 per person and can be set', () => {
    expect(makeConfig()).toMatchObject({ maxScreenings: 20, maxScreeningsPerPerson: 3 });
    expect(makeConfig({ MAX_SCREENINGS: '5', MAX_SCREENINGS_PER_PERSON: '2' })).toMatchObject({ maxScreenings: 5, maxScreeningsPerPerson: 2 });
    expect(makeConfig({ MAX_SCREENINGS: 'lots', MAX_SCREENINGS_PER_PERSON: '0' })).toMatchObject({ maxScreenings: 20, maxScreeningsPerPerson: 3 });
  });
});

describe('security review 2: sign-in limits', () => {
  const v6app = () => {
    const deps = makeDeps(makeDb(), makeConfig({ TRUST_PROXY: '1' }));
    return createApp(deps);
  };

  it('Azure: once locked out, the correct Bearer secret still works; wrong ones stay limited', async () => {
    const app = createApp(makeDeps());
    for (let i = 0; i < 11; i++) await request(app).get('/api/me').set('Authorization', `Bearer wrong-${i}`);
    expect((await request(app).get('/api/me').set('Authorization', 'Bearer wrong-again')).status).toBe(429);
    expect((await request(app).get('/api/me').set('Authorization', `Bearer ${ADMIN}`)).status).toBe(200);
  });

  it('a locked-out address cannot keep guessing: wrong Bearer secrets still count, and past 30 even the right one is refused', async () => {
    const app = createApp(makeDeps());
    for (let i = 0; i < 30; i++) await request(app).get('/api/me').set('Authorization', `Bearer wrong-${i}`);
    expect((await request(app).get('/api/me').set('Authorization', `Bearer ${ADMIN}`)).status).toBe(429);
  });

  it('M2: wrong logins from many addresses in one IPv6 /64 share one limit', async () => {
    const app = v6app();
    let last = 0;
    for (let i = 0; i < 11; i++) {
      last = (await request(app).post('/api/login').set('X-Forwarded-For', `2001:db8:9:9::${i + 1}`).send({ secret: `wrong${i}` })).status;
    }
    expect(last).toBe(429);
    expect((await request(app).post('/api/login').set('X-Forwarded-For', '2001:db8:9:a::1').send({ secret: 'wrong' })).status).toBe(401);
  });

  it('M2: a global ceiling stops wrong logins spread over many addresses', async () => {
    const app = v6app();
    for (let i = 0; i < 100; i++) await request(app).post('/api/login').set('X-Forwarded-For', `198.51.100.${i}`).send({ secret: 'wrong' });
    expect((await request(app).post('/api/login').set('X-Forwarded-For', '203.0.113.200').send({ secret: 'wrong' })).status).toBe(429);
    // Past the global ceiling even the right Bearer secret waits, or many addresses could keep guessing.
    expect((await request(app).get('/api/me').set('X-Forwarded-For', '203.0.113.200').set('Authorization', `Bearer ${ADMIN}`)).status).toBe(429);
  });

  it('M2: 30,000 new addresses never block the event loop', () => {
    const limit = rateLimit({ windowMs: 60_000, max: 5 });
    const res = { setHeader() { return this; }, status() { return this; }, json() { return this; } } as unknown as Response;
    let slowest = 0;
    const t0 = performance.now();
    for (let i = 0; i < 30_000; i++) {
      const ip = `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`;
      const s = performance.now();
      limit({ ip, socket: {} } as Request, res, () => {});
      slowest = Math.max(slowest, performance.now() - s);
    }
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(slowest).toBeLessThan(50);
  });
});

describe('security review 2: sessions and origin', () => {
  it('L1: after logout, a copied session cookie no longer works', async () => {
    const deps = makeDeps();
    const app = createApp(deps);
    const login = await request(app).post('/api/login').send({ secret: ADMIN });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    expect((await request(app).get('/api/me').set('Cookie', cookie)).status).toBe(200);
    expect((await request(app).post('/api/logout').set('Cookie', cookie)).status).toBe(200);
    expect((await request(app).get('/api/me').set('Cookie', cookie)).status).toBe(401);
    const again = await request(app).post('/api/login').send({ secret: ADMIN });
    expect((await request(app).get('/api/me').set('Cookie', again.headers['set-cookie'][0].split(';')[0])).status).toBe(200);
  });

  it('L1: a family logout ends that family code\'s sessions only', async () => {
    const deps = makeDeps();
    const app = createApp(deps);
    const rid = addMargaret(deps.db).id;
    updateRecipient(deps.db, rid, { family_code_hash: hashCode('ABCD-EFGH-JKLM-NPQR') });
    const fam = (await request(app).post('/api/login').send({ secret: 'ABCD-EFGH-JKLM-NPQR' })).headers['set-cookie'][0].split(';')[0];
    const adm = (await request(app).post('/api/login').send({ secret: ADMIN })).headers['set-cookie'][0].split(';')[0];
    await request(app).post('/api/logout').set('Cookie', fam);
    expect((await request(app).get('/api/me').set('Cookie', fam)).status).toBe(401);
    expect((await request(app).get('/api/me').set('Cookie', adm)).status).toBe(200);
  });

  it('L5: an Origin equal to the request\'s own Host is refused unless it is our public origin', async () => {
    const app = createApp(makeDeps());
    const evil = await request(app).post('/api/login').set('Host', 'evil.test').set('Origin', 'http://evil.test').send({ secret: ADMIN });
    expect(evil.status).toBe(403);
    expect((await request(app).post('/api/login').set('Origin', BASE).send({ secret: ADMIN })).status).toBe(200);
  });
});
