// Security review 2 verify pass: minors 4 and 5.
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/index.js';
import { isInternalHost } from '../src/api.js';
import { sendAlert, buildAlert } from '../src/alerts.js';
import { callerSaidAFact, FOLLOWUP_TEMPLATES } from '../src/core/index.js';
import { resetAuthFailures } from '../src/auth.js';
import { makeDeps, ADMIN, BASE } from './helpers.js';

beforeEach(() => resetAuthFailures());

describe('alert server addresses', () => {
  it('refuses the internal ranges the first fix missed', () => {
    for (const h of ['[::7f00:1]', '::7f00:1', 'fec0::1', '64:ff9b::a00:1', '198.18.0.1', '198.19.255.1', '::127.0.0.1', '239.1.1.1']) expect(isInternalHost(h)).toBe(true);
    for (const h of ['ntfy.sh', '8.8.8.8', '2606:4700::1111']) expect(isInternalHost(h)).toBe(false);
  });
});

describe('logout', () => {
  it('ends the session on /logout/ and /LOGOUT too, not only /logout', async () => {
    for (const path of ['/api/logout/', '/api/LOGOUT']) {
      const app = createApp(makeDeps());
      const login = await request(app).post('/api/login').set('Origin', BASE).send({ secret: ADMIN });
      const cookie = login.headers['set-cookie'];
      await request(app).post(path).set('Origin', BASE).set('Cookie', cookie);
      expect((await request(app).get('/api/me').set('Cookie', cookie)).status).toBe(401);
    }
  });
});

describe('code review 5 minors', () => {
  it('pushes never follow a redirect', async () => {
    let init: any;
    const f = (async (_u: string, i: any) => { init = i; return new Response('ok'); }) as any;
    await sendAlert({ ntfy_server: 'https://ntfy.sh', ntfy_topic: 'guardline-x', ntfy_token: null }, buildAlert('held', { label: 'Mom', alert_forwarded: 0 })!, undefined, f);
    expect(init.redirect).toBe('error');
  });
  it('a plural of a common word in a saved fact does not count as saying the fact', () => {
    const t = (role: 'caller' | 'receptionist', text: string) => ({ role, text, timestamp: 't' });
    const transcript = [t('receptionist', FOLLOWUP_TEMPLATES.fact('horse')), t('caller', 'The horses?')];
    expect(callerSaidAFact(transcript, ['Our horses were Thunder and Lightning.'], 'Margaret')).toBe(false);
    expect(callerSaidAFact([...transcript, t('caller', 'Thunder, I think.')], ['Our horses were Thunder and Lightning.'], 'Margaret')).toBe(true);
  });
});

describe('GET /api/session', () => {
  it('answers 200 with role null when signed out, and the role when signed in', async () => {
    const app = createApp(makeDeps());
    expect((await request(app).get('/api/session')).body).toEqual({ role: null });
    expect((await request(app).get('/api/session').set('Authorization', `Bearer ${ADMIN}`)).body).toMatchObject({ role: 'admin' });
    expect((await request(app).get('/api/me')).status).toBe(401);
  });
});
