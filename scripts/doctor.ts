// Checks this GuardLine install in plain words: `npm run doctor` locally. On a deployed server use the dashboard (Settings > Server check), which runs the same checks.
import Database from 'better-sqlite3';
import { loadConfig } from '../src/config.js';
import { initDb } from '../src/db.js';
import { twilioCallControl } from '../src/call-control.js';
import { runDoctor, formatChecks } from '../src/doctor.js';

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(`FAIL  Settings: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}
const db = new Database(config.dbPath);
initDb(db);
const checks = await runDoctor({ db, config, control: twilioCallControl(config) });
console.log(formatChecks(checks));
process.exit(checks.some(c => c.level === 'fail') ? 1 : 0);
