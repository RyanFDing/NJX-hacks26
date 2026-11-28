// "Is everything set up right?" Plain-language checks of the server's settings, the database,
// Twilio, OpenAI and ntfy. Used by `npm run doctor` and GET /api/doctor (admin, Settings card).
// It only reads: it never changes a setting or places a call.

import type Database from 'better-sqlite3';
import type { Config } from './config.js';
import type { CallControl } from './call-control.js';
import { listRecipients, getOrCreateMeta } from './db.js';

export type CheckLevel = 'ok' | 'warn' | 'fail';

export interface Check {
  name: string;
  level: CheckLevel;
  detail: string;
  /** What to do about it, in plain words (only for warn and fail). */
  fix?: string;
}

export interface DoctorDeps {
  db: Database.Database;
  config: Config;
  control: CallControl;
  fetchImpl?: typeof fetch;
  env?: NodeJS.ProcessEnv;
}

const ok = (name: string, detail: string): Check => ({ name, level: 'ok', detail });
const warn = (name: string, detail: string, fix: string): Check => ({ name, level: 'warn', detail, fix });
const fail = (name: string, detail: string, fix: string): Check => ({ name, level: 'fail', detail, fix });

export async function runDoctor(d: DoctorDeps): Promise<Check[]> {
  const { db, config, control } = d;
  const env = d.env ?? process.env;
  const f = d.fetchImpl ?? fetch;
  const checks: Check[] = [];

  // Address
  const base = new URL(config.publicBaseUrl);
  const local = ['localhost', '127.0.0.1'].includes(base.hostname);
  if (base.protocol !== 'https:' && !local) {
    checks.push(fail('Public address', `PUBLIC_BASE_URL is ${config.publicBaseUrl}, not https.`, 'Use the https address of this server; Twilio and browsers need https.'));
  } else if (env.FLY_APP_NAME && base.hostname !== `${env.FLY_APP_NAME}.fly.dev`) {
    checks.push(warn('Public address', `PUBLIC_BASE_URL is ${config.publicBaseUrl}, but this Fly app is ${env.FLY_APP_NAME}.fly.dev.`, 'Fine if you use your own domain; otherwise set PUBLIC_BASE_URL to the fly.dev address, or every real call will fail the Twilio signature check.'));
  } else {
    checks.push(ok('Public address', config.publicBaseUrl));
  }
  if (env.FLY_APP_NAME && !config.trustProxy) {
    checks.push(warn('Proxy setting', 'TRUST_PROXY is off on Fly.io.', 'Set TRUST_PROXY=1 (fly.toml does this) so rate limits see real visitor addresses.'));
  }

  // Database
  try {
    getOrCreateMeta(db, 'doctor_write_test', () => new Date().toISOString());
    db.prepare("UPDATE meta SET value = ? WHERE key = 'doctor_write_test'").run(new Date().toISOString());
    if (env.FLY_APP_NAME && !config.dbPath.startsWith('/data/')) {
      checks.push(fail('Database', `The database is at ${config.dbPath}, not on the /data volume.`, 'Set DB_PATH=/data/guardline.db, or every call history is lost on the next deploy.'));
    } else {
      checks.push(ok('Database', `Writable at ${config.dbPath}.`));
    }
  } catch (err) {
    checks.push(fail('Database', `Cannot write the database (${err instanceof Error ? err.message : err}).`, 'Check that the /data volume is mounted and writable, then restart.'));
  }

  // Twilio
  const people = listRecipients(db);
  try {
    const type = await control.accountType();
    if (type === 'full') checks.push(ok('Twilio account', 'Upgraded (not a trial).'));
    else if (type === 'trial') checks.push(fail('Twilio account', 'This is a Twilio trial account.', 'Upgrade it in the Twilio Console (Billing). On a trial, callers hear a trial message and GuardLine cannot ring her.'));
    else checks.push(fail('Twilio account', 'Twilio did not answer.', 'Check TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN, and that the account is active.'));
    const voiceUrl = `${config.publicBaseUrl}/voice/incoming`;
    for (const r of people) {
      const label = `GuardLine number for ${r.label}`;
      const n = await control.findNumber(r.guardline_number);
      if (!n) { checks.push(fail(label, `${r.guardline_number} is not in this Twilio account.`, 'Check the number in Settings, or buy it in the Twilio Console.')); continue; }
      if (n.voiceUrl !== voiceUrl) checks.push(fail(label, `Calls to ${r.guardline_number} go to ${n.voiceUrl || 'nowhere'}, not to this server.`, 'Open setup step 4 and press "Connect this number".'));
      else if (!n.voiceFallbackUrl) checks.push(warn(label, 'Connected, but there is no backup if this server is down.', 'Open setup step 4 and press "Make sure calls reach her if GuardLine stops working".'));
      else checks.push(ok(label, 'Connected, with a backup.'));
    }
  } catch (err) {
    checks.push(fail('Twilio account', `Twilio could not be reached (${err instanceof Error ? err.message : err}).`, 'Check the Twilio keys and this server\'s internet access.'));
  }
  if (!people.length) checks.push(warn('Protected people', 'No one is set up yet.', 'Open the dashboard and add the person you want to protect.'));

  // OpenAI (or another compatible provider)
  try {
    const res = await f(`${config.openaiBaseUrl}/models`, { headers: { Authorization: `Bearer ${config.openaiApiKey}` }, signal: AbortSignal.timeout(8000) });
    if (res.status === 401) {
      checks.push(fail('Model provider', 'The OpenAI key was not accepted.', 'Make a new key at platform.openai.com and set OPENAI_API_KEY.'));
    } else if (!res.ok) {
      checks.push(warn('Model provider', `The provider answered ${res.status}.`, 'Check the account has credit and the key is active.'));
    } else {
      const body = await res.json() as { data?: { id: string }[] };
      const ids = new Set((body.data ?? []).map(m => m.id));
      const missing = [config.screenerModel, config.realtimeModel, config.transcribeModel].filter(m => ids.size && !ids.has(m));
      if (missing.length) checks.push(fail('Model provider', `The key works, but these models are not available to it: ${missing.join(', ')}.`, 'Set SCREENER_MODEL, REALTIME_MODEL or TRANSCRIBE_MODEL to models your account has (see .env.example).'));
      else checks.push(ok('Model provider', 'The key works and the models are available.'));
    }
  } catch (err) {
    checks.push(fail('Model provider', `Could not reach ${config.openaiBaseUrl} (${err instanceof Error ? err.message : err}).`, 'Check OPENAI_BASE_URL and this server\'s internet access.'));
  }

  // ntfy
  const servers = [...new Set(people.map(r => r.ntfy_server))];
  for (const s of servers) {
    try {
      const res = await f(`${s.replace(/\/+$/, '')}/v1/health`, { signal: AbortSignal.timeout(5000) });
      checks.push(res.ok ? ok('Alerts (ntfy)', `${s} is reachable.`) : warn('Alerts (ntfy)', `${s} answered ${res.status}.`, 'Send a test alert from Settings to check.'));
    } catch {
      checks.push(warn('Alerts (ntfy)', `Could not reach ${s}.`, 'Check the alert server address in Settings, then send a test alert.'));
    }
  }

  return checks;
}

export function formatChecks(checks: Check[]): string {
  const mark = { ok: 'OK  ', warn: 'WARN', fail: 'FAIL' };
  return checks.map(c => `${mark[c.level]}  ${c.name}: ${c.detail}${c.fix ? `\n      -> ${c.fix}` : ''}`).join('\n');
}
