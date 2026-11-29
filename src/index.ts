import express from 'express';
import type { Express } from 'express';
import { createServer, type Server } from 'http';
import Database from 'better-sqlite3';
import type { Config } from './config.js';
import { initDb, migrateLegacyEnv } from './db.js';
import { createVoiceRouter } from './twilio.js';
import { sayAndHangup } from './twiml.js';
import { LINES } from './core/lines.js';
import { setupWebSocketServer } from './ws-handler.js';
import { makeShutdown } from './shutdown.js';
import { installCrashLogging, installLogHygiene } from './log-hygiene.js';
import { applyPendingRestore } from './restore.js';
import { createApiRouter } from './api.js';
import { rateLimit, sameOriginWrites, sessionMiddleware, twilioSignature } from './auth.js';
import { twilioCallControl, type CallControl } from './call-control.js';
import { screenCall, transcribeAudio, type ScreenInput } from './screener.js';
import { buildAlert, sendAlert, type AlertKind } from './alerts.js';
import { runRetention } from './retention.js';
import { sendWeeklySummaries } from './weekly-summary.js';
import type { RecipientRow, ScreeningDecision } from './types.js';
import { createRequire } from 'module';
import { createSimulatorRouter, simulatorSettings, type SimulatorSettings } from './simulator.js';

const VERSION: string = (() => {
  // Works from src/ (tsx) and from dist/src/ (the built image).
  const req = createRequire(import.meta.url);
  const sha = process.env.GIT_SHA && process.env.GIT_SHA !== 'unknown' ? `+${process.env.GIT_SHA}` : '';
  for (const p of ['../package.json', '../../package.json']) {
    try { return `${req(p).version as string}${sha}`; } catch { /* try the next */ }
  }
  return `unknown${sha}`;
})();

export interface AppDeps {
  db: Database.Database;
  config: Config;
  control: CallControl;
  screen: (input: ScreenInput) => Promise<ScreeningDecision>;
  alert: (kind: AlertKind, recipient: RecipientRow) => void;
  transcribe?: (mp3: ArrayBuffer) => Promise<string>;
  /** "Be the caller" text simulator (src/simulator.ts); off unless SIMULATOR_ENABLED=1. */
  simulator?: SimulatorSettings;
}

export function defaultDeps(db: Database.Database, config: Config): AppDeps {
  return {
    db,
    config,
    control: twilioCallControl(config),
    screen: (input) => screenCall(input, { apiKey: config.openaiApiKey, baseURL: config.openaiBaseUrl, model: config.screenerModel }),
    transcribe: (mp3) => transcribeAudio(mp3, { apiKey: config.openaiApiKey, baseURL: config.openaiBaseUrl, model: config.transcribeModel }),
    simulator: simulatorSettings(process.env),
    alert: (kind, recipient) => {
      const msg = buildAlert(kind, recipient);
      // A tap opens this person's calls, not the People page (DASHBOARD-AUDIT M3). The id is random, not personal.
      if (msg) void sendAlert(recipient, msg, `${config.publicBaseUrl}/#/p/${encodeURIComponent(recipient.id)}`);
    },
  };
}

export function createApp(deps?: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  if (deps?.config.trustProxy) app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; media-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (deps?.config.publicBaseUrl.startsWith('https://')) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    next();
  });

  app.get('/health', (_req, res) => {
    // Touches the database so a lost or read-only volume shows up as unhealthy.
    if (deps) {
      try {
        deps.db.prepare('SELECT 1').get();
      } catch {
        res.status(503).json({ status: 'database unavailable' });
        return;
      }
    }
    res.json({ status: 'ok', version: VERSION });
  });

  if (deps) {
    const voice = express.Router();
    voice.use(express.urlencoded({ extended: false, limit: '64kb' }));
    voice.use(rateLimit({ windowMs: 60_000, max: 300 }));
    voice.use(twilioSignature(deps.config));
    voice.use(createVoiceRouter(deps));
    // A database error in the whisper, a key press or the after-dial step: answer with empty TwiML so the
    // call connects (whisper, key press) or ends quietly, instead of Twilio's "application error"
    // (FAIL-OPEN-REVIEW-2 m3). /voice/incoming has its own fail-open path and is left to it.
    voice.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (req.path === '/incoming' || res.headersSent) return next(err);
      console.error(`Voice ${req.path} failed; answering with safe TwiML:`, err instanceof Error ? err.message : err);
      // After a ring she did not answer, tell the caller rather than go silent.
      if (req.path === '/after-dial') { res.type('text/xml').send(sayAndHangup(LINES.notAvailableNoMessage)); return; }
      res.type('text/xml').send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    });
    app.use('/voice', voice);

    const api = express.Router();
    api.use(express.json({ limit: '32kb' }));
    api.use(rateLimit({ windowMs: 60_000, max: 240 }));
    api.use(sameOriginWrites(deps.config));
    api.use(sessionMiddleware(deps.db, deps.config));
    api.use(createApiRouter(deps));
    api.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      if ((err as { type?: string }).type === 'entity.parse.failed') {
        res.status(400).json({ error: 'The request was not valid JSON.' });
        return;
      }
      if ((err as { type?: string }).type === 'entity.too.large') {
        res.status(413).json({ error: 'That is too long.' });
        return;
      }
      console.error('API error:', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
    });
    app.use('/api', api);
  }

  // Before the static files, so public/simulator/ is a 404 while the simulator is off.
  app.use(createSimulatorRouter({
    settings: deps?.simulator ?? simulatorSettings({}),
    screen: deps ? deps.screen : async () => { throw new Error('no screener'); },
    allowedOrigin: deps?.config.publicBaseUrl,
  }));

  app.use(express.static('public', { index: 'index.html' }));
  return app;
}

export function createServer_(deps: AppDeps): Server {
  const server = createServer(createApp(deps));
  setupWebSocketServer(server, deps);
  return server;
}

async function main() {
  // No phone numbers, emails or long call text in the host's logs (src/log-hygiene.ts).
  installLogHygiene();
  installCrashLogging();
  const { loadConfig } = await import('./config.js');
  let config: Config;
  let db: Database.Database;
  try {
    config = loadConfig();
  } catch (err) {
    console.error(`GuardLine cannot start: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
  try {
    // An uploaded <DB_PATH>.restore is swapped in before the database opens (src/restore.ts).
    applyPendingRestore(config.dbPath);
    db = new Database(config.dbPath);
    initDb(db);
  } catch (err) {
    console.error(`GuardLine cannot open its database at ${config.dbPath}: ${err instanceof Error ? err.message : err}. Check that the folder exists and is writable (on Fly.io: the volume is mounted at /data).`);
    process.exit(1);
  }
  const imported = migrateLegacyEnv(db, config.legacy);
  if (imported) console.log('Imported the single-person settings from .env as the first protected person.');
  const deps = defaultDeps(db, config);
  const server = createServer_(deps);

  const sweep = async () => {
    await runRetention(db, deps.control).catch(err => console.error('Retention sweep failed:', err));
    await sendWeeklySummaries(db, (r, msg) => sendAlert(r, msg, `${config.publicBaseUrl}/#/p/${encodeURIComponent(r.id)}`)).catch(err => console.error('Weekly summary failed:', err));
  };
  void sweep();
  const sweepTimer = setInterval(sweep, 60 * 60_000);

  // Calls being screened are put through first (src/shutdown.ts).
  const shutdown = makeShutdown({ server, db, timers: [sweepTimer] });
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  server.listen(config.port, '0.0.0.0', () => {
    console.log(`GuardLine listening on port ${config.port}`);
    console.log(`Dashboard:     ${config.publicBaseUrl}/`);
    console.log(`Voice webhook: ${config.publicBaseUrl}/voice/incoming`);
  });
}

const isDirectRun = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isDirectRun) {
  main();
}
