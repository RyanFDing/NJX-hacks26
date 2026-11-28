// Notices when the screening or voice service keeps failing (OpenAI credit ran out, a key was
// revoked, a model was retired). Every such call still rings through with a caution, but the
// family would only see a stream of "caution" pushes; this sends one plain push explaining why.

export interface ServiceStatus {
  ok: boolean;
  consecutive_failures: number;
  last_failure_at: string | null;
  last_success_at: string | null;
}

const FAILS_BEFORE_ALERT = 3;
const ALERT_EVERY_MS = 6 * 3600e3;

let consecutive = 0;
let lastFailure: number | null = null;
let lastSuccess: number | null = null;
const lastAlertFor = new Map<string, number>();

export function serviceStatus(): ServiceStatus {
  return {
    ok: consecutive < FAILS_BEFORE_ALERT,
    consecutive_failures: consecutive,
    last_failure_at: lastFailure ? new Date(lastFailure).toISOString() : null,
    last_success_at: lastSuccess ? new Date(lastSuccess).toISOString() : null,
  };
}

export function noteServiceSuccess(now = Date.now()): void {
  consecutive = 0;
  lastSuccess = now;
}

/**
 * Record a failed screening or voice session. Returns true when this person's family should get
 * the one "service is not answering" push (after 3 failures in a row, at most every 6 hours).
 */
export function noteServiceFailure(recipientId: string, now = Date.now()): boolean {
  consecutive++;
  lastFailure = now;
  if (consecutive < FAILS_BEFORE_ALERT) return false;
  const last = lastAlertFor.get(recipientId) ?? 0;
  if (now - last < ALERT_EVERY_MS) return false;
  lastAlertFor.set(recipientId, now);
  return true;
}

/** For tests. */
export function resetServiceHealth(): void {
  consecutive = 0;
  lastFailure = null;
  lastSuccess = null;
  lastAlertFor.clear();
}
