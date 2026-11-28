import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/index.js';

describe('GET /health', () => {
  it('answers without a session and without data', async () => {
    const res = await request(createApp()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok' });
    expect(Object.keys(res.body).sort()).toEqual(['status', 'version']);
  });
});
