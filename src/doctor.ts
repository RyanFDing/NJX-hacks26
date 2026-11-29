// "Is everything set up right?" Plain-language checks of the server's settings, the database,
// Twilio, OpenAI and ntfy. Used by `npm run doctor` and GET /api/doctor (admin, Settings card).
// It only reads: it never changes a setting or places a call.

import type Database from 'better-sqlite3';
import type { Config } from './config.js';
import type { CallControl } from './call-control.js';
import { listRecipients, getOrCreateMeta } from './db.js';
import { getFamily } from './families.js';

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

  // Wording reviewed by the psychologist (PSYCH-REVIEW-3, finding 6): the family sees these, so
  // every problem comes with something they can type or click. Variable names stay in server logs.
  const base = new URL(config.publicBaseUrl);
  const app = env.FLY_APP_NAME ?? (base.hostname.endsWith('.fly.dev') ? base.hostname.split('.')[0] : '<your-app>');
  const local = ['localhost', '127.0.0.1'].includes(base.hostname);
  const ADDR = "GuardLine's web address";
  if (base.protocol !== 'https:' && !local) {
    checks.push(fail(ADDR, "GuardLine's address starts with http, not https.", `Twilio and browsers need https. In the terminal, run:  fly secrets set PUBLIC_BASE_URL=https://${app}.fly.dev --app ${app}`));
  } else if (env.FLY_APP_NAME && base.hostname !== `${env.FLY_APP_NAME}.fly.dev`) {
    checks.push(warn(ADDR, `The address GuardLine uses is ${config.publicBaseUrl}, but this server is ${env.FLY_APP_NAME}.fly.dev.`, `If you did not set up your own web address, calls will not be checked. Run:  fly secrets set PUBLIC_BASE_URL=https://${app}.fly.dev --app ${app}`));
  } else {
    checks.push(ok(ADDR, config.publicBaseUrl));
  }
  if (env.FLY_APP_NAME && !config.trustProxy) {
    console.warn('Doctor: TRUST_PROXY is off on Fly.io; rate limits will see the proxy address. Set TRUST_PROXY=1.');
  }

  // Database
  try {
    getOrCreateMeta(db, 'doctor_write_test', () => new Date().toISOString());
    db.prepare("UPDATE meta SET value = ? WHERE key = 'doctor_write_test'").run(new Date().toISOString());
    if (env.FLY_APP_NAME && !config.dbPath.startsWith('/data/')) {
      checks.push(fail('Saved history', 'The history is saved in the wrong place, so it would be lost the next time you upgrade.', `Run:  fly secrets set DB_PATH=/data/guardline.db --app ${app}`));
    } else {
      checks.push(ok('Saved history', 'GuardLine can save its history.'));
    }
  } catch (err) {
    console.error('Doctor: database write failed:', err instanceof Error ? err.message : err);
    checks.push(fail('Saved history', 'GuardLine cannot save its history.', `Restart the server:  fly machine restart --app ${app}. If it happens again, send the last 20 lines of  fly logs --app ${app}  to whoever is helping you.`));
  }

  // Twilio
  const people = listRecipients(db);
  try {
    const type = await control.accountType();
    const who = people.find(r => !r.family_id)?.label || 'them';
    if (type === 'full') checks.push(ok('Twilio account', 'Upgraded (not a trial). This check cannot see your balance: open Billing in the Twilio Console and turn on auto-recharge.'));
    else if (type === 'trial') checks.push(fail('Twilio account', 'This is a Twilio trial account.', `Upgrade it in the Twilio Console (Billing). On a trial, callers hear a trial message and GuardLine cannot ring ${who}.`));
    else checks.push(fail('Twilio account', 'Twilio did not answer.', 'The Twilio Account SID or Auth Token may be wrong, or the account is closed. Check them in the Twilio Console.'));
    const voiceUrl = `${config.publicBaseUrl}/voice/incoming`;
    for (const r of people) {
      // A family's person is the family owner's to fix; the admin sees the family name, not hers.
      const fam = r.family_id ? getFamily(db, r.family_id)?.name ?? 'a family' : null;
      const who = fam ? `a person in ${fam}` : r.label;
      const label = `GuardLine number for ${who}`;
      const step4 = fam ? `Ask the person who set up GuardLine for ${fam} to open setup step 4 and press` : 'Open setup step 4 and press';
      const n = await control.findNumber(r.guardline_number);
      if (!n) { checks.push(fail(label, `${r.guardline_number} is not in this Twilio account.`, fam ? `Buy it in the Twilio Console, or ask the person who set up GuardLine for ${fam} to check the number in Settings.` : 'Check the number in Settings, or buy it in the Twilio Console.')); continue; }
      if (n.voiceUrl !== voiceUrl) checks.push(fail(label, `Calls to ${r.guardline_number} do not reach GuardLine.`, `${step4} "Connect this number".`));
      else if (!n.voiceFallbackUrl) checks.push(warn(label, `Connected, but calls would not reach ${who} if GuardLine stopped working.`, `${step4} "Make sure calls reach ${fam ? 'them' : r.label} if GuardLine stops working".`));
      else checks.push(ok(label, 'Connected, with a backup.'));
    }
  } catch (err) {
    console.error('Doctor: Twilio check failed:', err instanceof Error ? err.message : err);
    checks.push(fail('Twilio account', 'Twilio could not be reached.', 'The Twilio Account SID or Auth Token may be wrong, or the account is closed. Check them in the Twilio Console.'));
  }
  if (!people.length) checks.push(warn('Protected people', 'No one is set up yet.', 'Open the dashboard and add the person you want to protect.'));

  // OpenAI (or another compatible provider, such as Azure OpenAI: then name the provider's host, not OpenAI)
  let host = '';
  try { host = new URL(config.openaiBaseUrl).hostname; } catch { /* reported below */ }
  const isOpenAI = /(^|\.)openai\.com$/.test(host);
  const where = isOpenAI ? 'platform.openai.com' : `your model provider (${host || config.openaiBaseUrl})`;
  const OAI = isOpenAI ? 'OpenAI account' : 'Model provider';
  try {
    const res = await f(`${config.openaiBaseUrl}/models`, { headers: { Authorization: `Bearer ${config.openaiApiKey}` }, signal: AbortSignal.timeout(8000) });
    if (res.status === 401) {
      checks.push(fail(OAI, `${isOpenAI ? 'OpenAI' : 'The model provider'} did not accept the key.`, `Make a new key at ${where}, then run:  fly secrets set OPENAI_API_KEY=sk-... --app ${app}`));
    } else if (!res.ok) {
      checks.push(warn(OAI, `${isOpenAI ? 'OpenAI' : 'The model provider'} answered with an error (${res.status}).`, `Check the account has credit at ${where} and the key is active.`));
    } else {
      const body = await res.json() as { data?: { id: string }[] };
      const ids = new Set((body.data ?? []).map(m => m.id));
      const missing = [config.screenerModel, config.realtimeModel, config.transcribeModel].filter(m => ids.size && !ids.has(m));
      if (missing.length) checks.push(fail(OAI, `The key works, but your ${isOpenAI ? 'OpenAI account' : 'model provider'} cannot use: ${missing.join(', ')}.`, 'Ask whoever set up the server to choose models your account has (see .env.example).'));
      else checks.push(ok(OAI, `The key is accepted and the models exist. This check cannot see how much credit is left. Look at your balance at ${where}.`));
    }
  } catch (err) {
    console.error('Doctor: OpenAI check failed:', err instanceof Error ? err.message : err);
    checks.push(fail(OAI, `GuardLine could not reach ${isOpenAI ? 'OpenAI' : 'the model provider'}.`, 'Try again in a minute. If it keeps failing, send the last 20 lines of  fly logs  to whoever is helping you.'));
  }

  // ntfy
  const servers = [...new Set(people.map(r => r.ntfy_server))];
  for (const s of servers) {
    // A server only families use is named for what it is, not by its address (the admin does not see a family's settings).
    const shown = people.some(r => r.ntfy_server === s && !r.family_id) ? s : "A family's alert server";
    try {
      const res = await f(`${s.replace(/\/+$/, '')}/v1/health`, { signal: AbortSignal.timeout(5000) });
      checks.push(res.ok ? ok('Alerts to your phone', `${shown} is reachable.`) : warn('Alerts to your phone', `${shown} answered with an error.`, 'Press "Send a test alert" in Settings to check.'));
    } catch {
      checks.push(warn('Alerts to your phone', `Could not reach ${shown}.`, 'Check the alert address in Settings, then press "Send a test alert".'));
    }
  }

  return checks;
}

export function formatChecks(checks: Check[]): string {
  const mark = { ok: 'OK  ', warn: 'WARN', fail: 'FAIL' };
  return checks.map(c => `${mark[c.level]}  ${c.name}: ${c.detail}${c.fix ? `\n      -> ${c.fix}` : ''}`).join('\n');
}
