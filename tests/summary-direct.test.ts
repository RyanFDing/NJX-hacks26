// From code review 4 (m3): repo tests for the not-checked count, the 30-minute slack and test marking.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/index.js';
import { logCall, updateRecipient, getSummary } from '../src/db.js';
import { makeDeps, makeDb, addMargaret, ADMIN } from './helpers.js';
import { resetAuthFailures } from '../src/auth.js';
import { sendWeeklySummaries } from '../src/weekly-summary.js';

const DAY = 86400e3;
beforeEach(() => resetAuthFailures());
// Fictional sample call.
const base = (o: any) => ({ caller_number: '+15555550199', caller_name: 'Sample', stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: 0.5, risk_reasoning: 'x', transcript: null, ...o });

describe('summary and test marking with unchecked calls', () => {
  it('an unchecked (direct) call counts as not checked, not as checked or a caution', () => {
    const db = makeDb(); const r = addMargaret(db);
    const now = Date.now(); const t = new Date(now - 3600e3).toISOString();
    logCall(db, base({ id: 'CAd', recipient_id: r.id, outcome: 'held', decision_source: 'direct', created_at: t }));
    logCall(db, base({ id: 'CAh', recipient_id: r.id, outcome: 'held', decision_source: 'screener', created_at: t }));
    logCall(db, base({ id: 'CAn', recipient_id: r.id, outcome: 'blocked', created_at: t }));
    expect(getSummary(db, r.id, now).week).toMatchObject({ checked: 2, caution: 1, stopped: 1, not_checked: 1 });
  });

  it('two weekly sends leave no gap and count nothing twice, even when the second sweep runs 20 minutes early', async () => {
    const db = makeDb(); const r = addMargaret(db);
    const start = Date.UTC(2026, 0, 1, 10, 0);
    updateRecipient(db, r.id, { live_at: new Date(start).toISOString(), time_zone: 'UTC' });
    logCall(db, base({ id: 'CA1', recipient_id: r.id, outcome: 'blocked', created_at: new Date(start + 3600e3).toISOString() }));
    const send = vi.fn(async () => true);
    expect(await sendWeeklySummaries(db, send, start + 7 * DAY + 8 * 3600e3)).toBe(1);
    logCall(db, base({ id: 'CA2', recipient_id: r.id, outcome: 'held', created_at: new Date(start + 7 * DAY + 9 * 3600e3).toISOString() }));
    expect(await sendWeeklySummaries(db, send, start + 14 * DAY + 7 * 3600e3 + 40 * 60e3)).toBe(1);
    const bodies = send.mock.calls.map((c: any[]) => c[1].body);
    expect(bodies[0]).toMatch(/^1 call checked · 1 stopped/);
    expect(bodies[1]).toMatch(/^1 call checked · 1 with a caution/);
  });

  it('an unchecked call cannot be marked as the setup test', async () => {
    const deps = makeDeps(); const app = createApp(deps);
    const rid = addMargaret(deps.db).id;
    logCall(deps.db, base({ id: 'CAdir', recipient_id: rid, outcome: 'held', decision_source: 'direct', created_at: new Date().toISOString() }));
    const res = await request(app).post(`/api/recipients/${rid}/calls/CAdir/test`).set({ Authorization: `Bearer ${ADMIN}` });
    expect(res.status).toBe(404);
  });
});

describe('message count with withheld details', () => {
  it('a voice message on a call that kept no details is not counted as one the family can hear', () => {
    const db = makeDb(); const r = addMargaret(db);
    const now = Date.now();
    logCall(db, base({ id: 'CAw', recipient_id: r.id, outcome: 'held', decision_source: 'direct', caller_number: '', created_at: new Date(now - 3600e3).toISOString() }));
    db.prepare("UPDATE calls SET voicemail_sid = 'RE1' WHERE id = 'CAw'").run();
    expect(getSummary(db, r.id, now).week.messages).toBe(0);
  });
});

describe('calls over the screening cap (CODE-REVIEW-5 m2)', () => {
  it('count as not checked, not as checked', () => {
    const db = makeDb(); const r = addMargaret(db);
    const now = Date.now();
    for (const id of ['CAb1', 'CAb2']) logCall(db, base({ id, recipient_id: r.id, outcome: 'held', decision_source: 'busy', created_at: new Date(now - 3600e3).toISOString() }));
    expect(getSummary(db, r.id, now).week).toMatchObject({ checked: 0, caution: 0, not_checked: 2 });
  });
});
