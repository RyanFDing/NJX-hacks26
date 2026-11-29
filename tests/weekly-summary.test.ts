import { describe, it, expect, vi } from 'vitest';
import { sendWeeklySummaries } from '../src/weekly-summary.js';
import { buildSummary } from '../src/alerts.js';
import { logCall, updateRecipient, getRecipient } from '../src/db.js';
import { makeDb, addMargaret } from './helpers.js';

const DAY = 86400e3;

describe('weekly summary', () => {
  it('sends one push a week per live person, counts only', async () => {
    const db = makeDb();
    const r = addMargaret(db);
    const start = Date.parse(r.live_at!);
    const send = vi.fn(async () => true);
    expect(await sendWeeklySummaries(db, send, start + 3 * DAY)).toBe(0);
    for (const outcome of ['blocked', 'blocked', 'held'] as const) {
      logCall(db, { id: `CA${Math.random()}`, recipient_id: r.id, caller_number: '+15559990000', caller_name: 'Kevin', stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: 0.1, risk_reasoning: 'x', outcome, transcript: null, created_at: new Date(start + 5 * DAY).toISOString() });
    }
    expect(await sendWeeklySummaries(db, send, start + 7 * DAY + 1)).toBe(1);
    const msg = (send.mock.calls[0] as any[])[1];
    expect(msg.body).toBe('3 calls checked · 2 stopped · 1 with a caution. Open to see.');
    expect(msg.body).not.toMatch(/Kevin|\+1555/);
    expect(await sendWeeklySummaries(db, send, start + 8 * DAY)).toBe(0);
  });
  it('skips people who are not live, said no, or turned it off', async () => {
    const db = makeDb();
    addMargaret(db, { live: false });
    const b = addMargaret(db, { guardline_number: '+15550003333' });
    updateRecipient(db, b.id, { weekly_summary: 0 });
    expect(await sendWeeklySummaries(db, vi.fn(async () => true), Date.now() + 30 * DAY)).toBe(0);
    expect(getRecipient(db, b.id)!.last_summary_at).toBeNull();
  });
  it('a failed send is tried again; a week after a pause is not called quiet (code review #5, #6)', async () => {
    const db = makeDb();
    const r = addMargaret(db);
    const start = Date.parse(r.live_at!);
    const fail = vi.fn(async () => false);
    expect(await sendWeeklySummaries(db, fail, start + 8 * DAY)).toBe(0);
    expect(getRecipient(db, r.id)!.last_summary_at).toBeNull();
    const ok = vi.fn(async () => true);
    expect(await sendWeeklySummaries(db, ok, start + 8 * DAY + 3600e3)).toBe(1);
    // Paused for 12 days, then back on: the next summary waits a full week from going live again.
    const back = start + 20 * DAY;
    updateRecipient(db, r.id, { live_at: new Date(back).toISOString() });
    expect(await sendWeeklySummaries(db, ok, back + 3600e3)).toBe(0);
    expect(await sendWeeklySummaries(db, ok, back + 7 * DAY + 1)).toBe(1);
  });
  it('is sent in the family\'s evening when their time zone is known', async () => {
    const db = makeDb();
    const r = addMargaret(db);
    const start = Date.UTC(2026, 0, 1, 10, 0);
    updateRecipient(db, r.id, { live_at: new Date(start).toISOString(), time_zone: 'UTC' });
    const send = vi.fn(async () => true);
    expect(await sendWeeklySummaries(db, send, start + 7 * DAY + 3600e3)).toBe(0); // 11:00 UTC: wait
    expect(await sendWeeklySummaries(db, send, start + 7 * DAY + 8 * 3600e3)).toBe(1); // 18:00 UTC
  });
  it('counts every call since going live, even when the evening hold makes it more than 7 days (code review 3 M1)', async () => {
    const db = makeDb();
    const r = addMargaret(db);
    const start = Date.UTC(2026, 0, 1, 10, 0);
    updateRecipient(db, r.id, { live_at: new Date(start).toISOString(), time_zone: 'UTC' });
    logCall(db, { id: 'CAgap', recipient_id: r.id, caller_number: '+15559990000', caller_name: null, stated_relationship: null, stated_purpose: null, knew_recipient_name: null, confidence_score: 0.02, risk_reasoning: 'x', outcome: 'blocked', transcript: null, created_at: new Date(start + 2 * 3600e3).toISOString() });
    const send = vi.fn(async () => true);
    expect(await sendWeeklySummaries(db, send, start + 7 * DAY + 8 * 3600e3)).toBe(1);
    const msg = (send.mock.calls[0] as any[])[1];
    expect(msg.body).toMatch(/1 stopped/);
  });
  it('a call that rang through without a check is counted as not checked (code review 3 m2)', () => {
    expect(buildSummary({ label: 'Mom' }, { checked: 0, stopped: 0, caution: 0, put_through: 0, hung_up: 0, messages: 0, not_checked: 1 }).body).toBe('1 not checked (GuardLine had a problem). Open to see.');
  });
  it('titles carry no name, so any label can be sent as a header', () => {
    expect(buildSummary({ label: '奶奶' }, { checked: 0, stopped: 0, caution: 0, put_through: 0, hung_up: 0, messages: 0 }).title).toBe('GuardLine: a quiet week');
  });
  it('a quiet week is said to be good news', () => {
    expect(buildSummary({ label: 'Mom' }, { checked: 0, stopped: 0, caution: 0, put_through: 0, hung_up: 0, messages: 0 }).body).toMatch(/good news/);
    expect(buildSummary({ label: 'Mom' }, { checked: 4, stopped: 1, caution: 1, put_through: 1, hung_up: 1, messages: 0 }).body).toBe('4 calls checked · 1 stopped · 1 with a caution · 1 put through · 1 caller hung up. Open to see.');
  });
});
