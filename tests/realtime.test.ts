import { describe, it, expect } from 'vitest';
import { normalizeEvent, sessionUpdate, realtimeHeaders, realtimeUrl, receptionistInstructions } from '../src/realtime.js';
import { NEVER_SAY } from '../src/core/lines.js';
import { makeConfig } from './helpers.js';

describe('realtime', () => {
  it('accepts both GA and beta event names', () => {
    expect(normalizeEvent({ type: 'response.output_audio.delta', delta: 'AA' })).toEqual({ kind: 'audio', delta: 'AA' });
    expect(normalizeEvent({ type: 'response.audio.delta', delta: 'AA' })).toEqual({ kind: 'audio', delta: 'AA' });
    expect(normalizeEvent({ type: 'response.output_audio_transcript.done', transcript: 'Hi' })).toEqual({ kind: 'assistant_said', text: 'Hi' });
    expect(normalizeEvent({ type: 'response.audio_transcript.done', transcript: 'Hi' })).toEqual({ kind: 'assistant_said', text: 'Hi' });
    expect(normalizeEvent({ type: 'conversation.item.input_audio_transcription.completed', transcript: 'Yo' })).toEqual({ kind: 'caller_said', text: 'Yo' });
    expect(normalizeEvent({ type: 'something.new' })).toEqual({ kind: 'ignore' });
  });
  it('builds the GA session with mu-law audio and no beta header', () => {
    const c = makeConfig();
    const s: any = sessionUpdate(c, 'x');
    expect(s.session.type).toBe('realtime');
    expect(s.session.audio.input.format.type).toBe('audio/pcmu');
    expect(s.session.audio.output.voice).toBe(c.realtimeVoice);
    expect(realtimeHeaders(c)).not.toHaveProperty('OpenAI-Beta');
    expect(realtimeUrl(c)).toContain(`model=${c.realtimeModel}`);
  });
  it('can still build the beta session', () => {
    const c = makeConfig({ REALTIME_API: 'beta' });
    expect((sessionUpdate(c, 'x') as any).session.input_audio_format).toBe('g711_ulaw');
    expect(realtimeHeaders(c)['OpenAI-Beta']).toBe('realtime=v1');
  });
  it('the assistant never hangs up and never accuses', () => {
    const p = receptionistInstructions().toLowerCase();
    expect(p).toContain('never end the call');
    // The banned words appear only inside the rule that bans them.
    const withoutRule = p.split('\n').filter(l => !l.includes('never comment')).join('\n');
    for (const w of NEVER_SAY) expect(withoutRule).not.toContain(w);
  });
});
