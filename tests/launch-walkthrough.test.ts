// The self-playing walkthrough (launch/walkthrough/index.html) is a static page with its calls
// written into it. These checks keep it honest: every call must be what the real core produces
// for that sample scenario, and every spoken line must be the 90-second script in launch/DEMO.md.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEMO_SCENARIOS, LINES, WHISPER, scriptedJudge, simulateCall } from '../src/core/index.js';
import { buildAlert } from '../src/alerts.js';

const html = readFileSync('launch/walkthrough/index.html', 'utf8');
const json = html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/);
const data = JSON.parse(json![1]);

const OUTCOME_HEAD: Record<string, string> = { block: 'Stopped', warn: 'Put through with a caution', forward: 'Put through' };

describe('launch walkthrough', () => {
  it('uses the real disclosure line', () => {
    expect(data.disclosure).toBe(LINES.disclosure);
  });

  for (const [id, call] of Object.entries<any>(data.calls)) {
    it(`shows what the core decides for ${id}`, async () => {
      const scenario = DEMO_SCENARIOS.find(s => s.id === id)!;
      expect(scenario, id).toBeTruthy();
      const r = await simulateCall(scenario, scriptedJudge(scenario));
      expect(call.title).toBe(scenario.title);
      expect(call.transcript).toEqual(r.transcript.map(e => [e.role, e.text]));
      expect(call.outcome).toBe(r.final.outcome);
      expect(call.questions).toBe(r.questionsAsked);
      expect(call.seconds).toBe(r.estimatedSeconds);
      expect(call.flags).toEqual([...new Set(r.final.decision.red_flags)]);
      const emergency = r.final.source === 'emergency_claim';
      expect(call.emergency).toBe(emergency);
      expect(call.head.startsWith(OUTCOME_HEAD[r.final.action])).toBe(true);
      const whisper = r.final.outcome === 'forwarded' ? WHISPER.forwarded
        : r.final.outcome === 'held' ? (emergency ? WHISPER.emergency(data.family) : WHISPER.held(data.family)) : '';
      expect(call.whisper).toBe(whisper);
      if (call.alert) {
        const real = buildAlert(call.alert.kind, { label: 'Mom', alert_forwarded: 0 } as any)!;
        expect(call.alert.kind).toBe(r.final.outcome);
        expect([call.alert.title, call.alert.body]).toEqual([real.title, real.body]);
      }
    });
  }

  it('speaks the 90-second script from DEMO.md, line for line', () => {
    const demo = readFileSync('launch/DEMO.md', 'utf8');
    const section = demo.split('## 90-second video')[1].split('\n## ')[0];
    const spoken = section.split('\n').filter(l => /^\| \d+ \|/.test(l))
      .map(l => l.split('|')[2].trim().replace(/^"|"$/g, ''));
    expect(data.beats.map((b: { say: string }) => b.say)).toEqual(spoken);
  });

  it('labels itself as a sample with no real call', () => {
    expect(html).toContain('No real call was made');
  });
});
