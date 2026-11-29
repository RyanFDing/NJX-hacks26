// Graceful shutdown (deploy, restart, host moving the machine). Order matters for the person on
// the phone: stop taking new media streams, put every call being screened straight through to her
// (FAIL-OPEN-REVIEW M4, CODE-REVIEW-2 M2), then let open connections finish and close the database.
// New webhooks that arrive while the port is closed get no answer, so Twilio uses the number's
// fallback URL and rings her directly (setup step 4).
import type { Server } from 'http';
import type Database from 'better-sqlite3';
import { failOpenAll, stopAcceptingStreams } from './ws-handler.js';

export interface ShutdownOptions {
  server: Server;
  db: Database.Database;
  timers?: NodeJS.Timeout[];
  exit?: (code: number) => void;
  /** Longest wait for calls being screened to be put through. */
  failOpenBudgetMs?: number;
  /** Hard stop if connections do not close. Keep below the host's grace period (fly.toml kill_timeout 20 s, Azure terminationGracePeriodSeconds 20). */
  forceExitMs?: number;
}

export function makeShutdown(opts: ShutdownOptions): () => Promise<void> {
  const exit = opts.exit ?? ((code: number) => process.exit(code));
  let started: Promise<void> | null = null;
  return () => {
    // A second signal (Ctrl-C twice, host repeating SIGTERM) must not start a second shutdown.
    if (started) return started;
    started = (async () => {
      console.log('Shutting down: putting calls being checked straight through first.');
      for (const t of opts.timers ?? []) clearInterval(t);
      setTimeout(() => {
        console.error('Shutdown took too long; stopping now.');
        exit(1);
      }, opts.forceExitMs ?? 15_000).unref();
      stopAcceptingStreams();
      const closed = new Promise<void>(res => opts.server.close(() => res()));
      await Promise.race([failOpenAll(), new Promise(res => setTimeout(res, opts.failOpenBudgetMs ?? 5_000))]).catch(() => undefined);
      // Idle keep-alive connections would otherwise hold the close open until they time out.
      opts.server.closeIdleConnections();
      await closed;
      try { opts.db.close(); } catch (err) { console.error('Could not close the database cleanly:', err instanceof Error ? err.message : err); }
      console.log('Shut down cleanly.');
      exit(0);
    })();
    return started;
  };
}
