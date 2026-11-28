import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';

const base = { ADMIN_SECRET: 'a-long-enough-secret', PUBLIC_BASE_URL: 'https://x.test/', TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't', OPENAI_API_KEY: 'k' };

describe('config', () => {
  it('loads the required settings and defaults', () => {
    const c = loadConfig(base);
    expect(c.publicBaseUrl).toBe('https://x.test');
    expect(c.realtimeModel).toBeTruthy();
    expect(c.screenerModel).toBeTruthy();
    expect(c.openaiBaseUrl).toBe('https://api.openai.com/v1');
    expect(c.realtimeApi).toBe('ga');
    expect(c.port).toBe(3000);
  });
  for (const k of Object.keys(base)) {
    it(`fails without ${k}`, () => {
      expect(() => loadConfig({ ...base, [k]: '' })).toThrow(k);
    });
  }
  it('refuses a short admin secret', () => {
    expect(() => loadConfig({ ...base, ADMIN_SECRET: 'short' })).toThrow(/12 characters/);
  });
  it('takes model names and the API base from the environment (G8)', () => {
    const c = loadConfig({ ...base, SCREENER_MODEL: 'm1', REALTIME_MODEL: 'm2', OPENAI_BASE_URL: 'https://other.test/v1/', REALTIME_API: 'beta' });
    expect([c.screenerModel, c.realtimeModel, c.openaiBaseUrl, c.realtimeApi]).toEqual(['m1', 'm2', 'https://other.test/v1', 'beta']);
  });
  it('reads the legacy single-person settings for migration', () => {
    const c = loadConfig({ ...base, TWILIO_PHONE_NUMBER: '+15550002222', RECIPIENT_PHONE_NUMBER: '+15550001111', WHITELIST_NUMBERS: '+15550003333, +15550004444' });
    expect(c.legacy.twilioPhoneNumber).toBe('+15550002222');
    expect(c.legacy.whitelistNumbers).toEqual(['+15550003333', '+15550004444']);
  });
});
