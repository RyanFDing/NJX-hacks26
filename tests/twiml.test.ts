import { describe, it, expect } from 'vitest';
import { xmlEscape, startScreening, forwardCall, whisper, fallbackTwiml, blockWithVoicemail } from '../src/twiml.js';

describe('twiml', () => {
  it('escapes XML', () => {
    expect(xmlEscape(`<Dial a="b">&'`)).toBe('&lt;Dial a=&quot;b&quot;&gt;&amp;&apos;');
  });
  it('screening TwiML dials her after the stream ends (fail open)', () => {
    const x = startScreening({ wsUrl: 'wss://x/media-stream', token: 'T<', fallbackDial: { to: '+15550001111', callerId: '+15550002222' } });
    expect(x).toContain('value="T&lt;"');
    expect(x.indexOf('</Connect>')).toBeLessThan(x.indexOf('<Dial'));
  });
  it('forward TwiML with a whisper and an after-dial action', () => {
    const x = forwardCall({ to: '+1555', callerId: '+1666', whisperUrl: 'https://x/w?a=1&b=2', actionUrl: 'https://x/a' }, 'Hi');
    expect(x).toContain('<Number url="https://x/w?a=1&amp;b=2" method="POST">+1555</Number>');
    expect(x).toContain('action="https://x/a"');
  });
  it('whisper without consent has no Gather', () => {
    expect(whisper({ kind: 'forwarded', familyName: 'Dana' })).not.toContain('Gather');
    expect(whisper({ kind: 'held', familyName: '' })).toContain('call your family');
  });
  it('fallback and voicemail TwiML', () => {
    expect(fallbackTwiml('+15550001111')).toContain('<Number>+15550001111</Number>');
    const b = blockWithVoicemail({ actionUrl: 'https://x/v', recordingCallbackUrl: 'https://x/r' });
    expect(b).toContain('maxLength="60"');
    expect(b).toContain('recordingStatusCallback="https://x/r"');
  });
});
