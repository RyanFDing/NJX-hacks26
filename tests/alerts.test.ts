import { describe, it, expect, vi } from 'vitest';
import { buildAlert, sendAlert, type AlertKind } from '../src/alerts.js';

const r = { label: 'Mom', alert_forwarded: 0 };
const target = { ntfy_server: 'https://ntfy.sh', ntfy_topic: 'guardline-abc', ntfy_token: null as string | null };

describe('alert texts', () => {
  it('caution and voice-message pushes are high priority; stopped and hung-up are low', () => {
    expect(buildAlert('held', r)!.priority).toBe('high');
    expect(buildAlert('voicemail', r)!.priority).toBe('high');
    expect(buildAlert('blocked', r)!.priority).toBe('low');
    expect(buildAlert('hung_up', r)!.priority).toBe('low');
    expect(buildAlert('test', r)!.priority).toBe('high');
  });
  it('clean calls push only when the family turned that on; saved numbers never push', () => {
    expect(buildAlert('forwarded', r)).toBeNull();
    expect(buildAlert('forwarded', { ...r, alert_forwarded: 1 })).not.toBeNull();
    expect(buildAlert('whitelisted', { ...r, alert_forwarded: 1 })).toBeNull();
  });
  it('use the relation label and nothing personal or alarming', () => {
    for (const kind of ['held', 'voicemail', 'blocked', 'hung_up', 'test'] as AlertKind[]) {
      const m = buildAlert(kind, r)!;
      const text = `${m.title} ${m.body}`;
      expect(text).not.toMatch(/\+?\d{7,}/);
      expect(text).not.toMatch(/SCAM|URGENT|!/);
      expect(m.tags).not.toContain('rotating_light');
      // Titles go in an HTTP header: no label (a non-Latin label would make the push fail).
      expect(m.title).not.toContain('Mom');
    }
    expect(buildAlert('held', r)!.body).toContain('GuardLine put a call through to Mom that it wasn\'t sure about. If Mom answered, a caution played first.');
    // Sent before her phone rings: never claims she took the call (CODE-REVIEW-4 M1).
    expect(buildAlert('held', r)!.body).not.toMatch(/took a call|heard a/);
  });
});

describe('sendAlert', () => {
  it('posts to the topic with the token when set', async () => {
    const f = vi.fn(async () => new Response('ok'));
    expect(await sendAlert({ ...target, ntfy_token: 'tk_1' }, buildAlert('held', r)!, 'https://g.test/', f as any)).toBe(true);
    const [url, init] = f.mock.calls[0] as any;
    expect(url).toBe('https://ntfy.sh/guardline-abc');
    expect(init.headers.Authorization).toBe('Bearer tk_1');
    expect(init.headers.Priority).toBe('high');
    expect(init.headers.Click).toBe('https://g.test/');
  });
  it('never throws and reports failure', async () => {
    expect(await sendAlert(target, buildAlert('held', r)!, undefined, (async () => { throw new Error('offline'); }) as any)).toBe(false);
    expect(await sendAlert(target, buildAlert('held', r)!, undefined, (async () => new Response('', { status: 500 })) as any)).toBe(false);
  });
});
