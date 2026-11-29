// Security review 2 verify pass: minors 4 and 5.
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/index.js';
import { isInternalHost } from '../src/api.js';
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
