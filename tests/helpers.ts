import Database from 'better-sqlite3';
import twilio from 'twilio';
import { vi } from 'vitest';
import { loadConfig, type Config } from '../src/config.js';
import { initDb, createRecipient, updateRecipient, getRecipient } from '../src/db.js';
import type { CallControl } from '../src/call-control.js';
import type { AppDeps } from '../src/index.js';

export const BASE = 'https://guardline.test';
export const ADMIN = 'correct-horse-battery-staple';
export const AUTH_TOKEN = 'test-auth-token-0123456789';

export function makeConfig(overrides: Record<string, string> = {}): Config {
  return loadConfig({
    ADMIN_SECRET: ADMIN,
    PUBLIC_BASE_URL: BASE,
    TWILIO_ACCOUNT_SID: 'ACtest',
    TWILIO_AUTH_TOKEN: AUTH_TOKEN,
    OPENAI_API_KEY: 'sk-test',
    ...overrides,
  });
}

export function makeDb(): Database.Database {
  const db = new Database(':memory:');
  initDb(db);
  return db;
}

/** A person whose number is live (screening on). Pass live: false for one still in setup. */
export function addMargaret(db: Database.Database, over: Partial<Parameters<typeof createRecipient>[1]> & { live?: boolean } = {}) {
  const { live = true, ...rest } = over;
  const r = createRecipient(db, {
    name: 'Margaret', label: 'Mom', family_name: 'Dana',
    real_number: '+15550001111', guardline_number: '+15550002222', ...rest,
  });
  if (live) updateRecipient(db, r.id, { live_at: new Date().toISOString() });
  return getRecipient(db, r.id)!;
}

export function fakeControl(): CallControl & { [K in keyof CallControl]: ReturnType<typeof vi.fn> } {
  return {
    updateCall: vi.fn(async () => {}),
    deleteRecording: vi.fn(async () => {}),
    fetchRecordingMp3: vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 })),
    accountType: vi.fn(async () => 'full' as const),
    findNumber: vi.fn(async () => ({ sid: 'PN1', voiceUrl: null, voiceFallbackUrl: null })),
    setVoiceUrl: vi.fn(async () => {}),
    placeCall: vi.fn(async () => {}),
    createFallback: vi.fn(async () => ({ url: 'https://webhooks.twilio.com/v1/Accounts/ACtest/Flows/FW1', flowSid: 'FW1' })),
    deleteFallback: vi.fn(async () => {}),
  } as any;
}

export function makeDeps(db: Database.Database = makeDb(), config: Config = makeConfig()): AppDeps & { control: ReturnType<typeof fakeControl>; alert: ReturnType<typeof vi.fn>; screen: ReturnType<typeof vi.fn> } {
  return { db, config, control: fakeControl(), screen: vi.fn(), alert: vi.fn() } as any;
}

/** Sign a Twilio webhook the way Twilio does, for the given path and form params. */
export function twilioSign(path: string, params: Record<string, string>, token = AUTH_TOKEN): string {
  return twilio.getExpectedTwilioSignature(token, BASE + path, params);
}
