// Setup and visibility calls GuardLine placed to her phone. If she rejects one or lets it ring
// out, her carrier forwards it back to the GuardLine number, where it would look like a missed
// call and record GuardLine's own question as a "message" (CODE-REVIEW-PROBAR #4).
// shortcut: kept in memory; a restart within the two minutes just logs one odd missed call.

const WINDOW_MS = 2 * 60_000;
const placed = new Map<string, number>();

/** Note that GuardLine just called her from this GuardLine number. */
export function noteSetupCall(guardlineNumber: string, now = Date.now()): void {
  placed.set(guardlineNumber, now);
}

/** She answered the setup call, so nothing will come back. */
export function clearSetupCall(guardlineNumber: string): void {
  placed.delete(guardlineNumber);
}

/** Whether a call from this GuardLine number is most likely a setup call coming back. */
export function isRecentSetupCall(guardlineNumber: string, now = Date.now()): boolean {
  const t = placed.get(guardlineNumber);
  if (t === undefined) return false;
  if (now - t > WINDOW_MS) { placed.delete(guardlineNumber); return false; }
  return true;
}
