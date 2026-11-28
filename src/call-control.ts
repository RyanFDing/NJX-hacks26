// Everything GuardLine asks Twilio's REST API to do, behind one interface so tests can fake it.

import Twilio from 'twilio';
import type { Config } from './config.js';

export interface NumberInfo {
  sid: string;
  voiceUrl: string | null;
  voiceFallbackUrl: string | null;
}

export interface CallControl {
  /** Replace what a live call is doing (forward it, or stop it and take a message). */
  updateCall(callSid: string, twiml: string): Promise<void>;
  deleteRecording(recordingSid: string): Promise<void>;
  /** Fetch a voice message as MP3 for the dashboard (proxied, so the browser never sees Twilio credentials). */
  fetchRecordingMp3(recordingSid: string): Promise<Response>;
  accountType(): Promise<'full' | 'trial' | 'unknown'>;
  findNumber(e164: string): Promise<NumberInfo | null>;
  setVoiceUrl(numberSid: string, voiceUrl: string): Promise<void>;
}

export function twilioCallControl(config: Config): CallControl {
  const client = Twilio(config.twilioAccountSid, config.twilioAuthToken);
  const basic = Buffer.from(`${config.twilioAccountSid}:${config.twilioAuthToken}`).toString('base64');
  return {
    async updateCall(callSid, twiml) {
      await client.calls(callSid).update({ twiml });
    },
    async deleteRecording(sid) {
      await client.recordings(sid).remove();
    },
    async fetchRecordingMp3(sid) {
      return fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.twilioAccountSid)}/Recordings/${encodeURIComponent(sid)}.mp3`, {
        headers: { Authorization: `Basic ${basic}` },
        signal: AbortSignal.timeout(15000),
      });
    },
    async accountType() {
      try {
        const acct = await client.api.v2010.accounts(config.twilioAccountSid).fetch();
        return acct.type === 'Trial' ? 'trial' : acct.type === 'Full' ? 'full' : 'unknown';
      } catch {
        return 'unknown';
      }
    },
    async findNumber(e164) {
      const list = await client.incomingPhoneNumbers.list({ phoneNumber: e164, limit: 1 });
      const n = list[0];
      return n ? { sid: n.sid, voiceUrl: n.voiceUrl || null, voiceFallbackUrl: n.voiceFallbackUrl || null } : null;
    },
    async setVoiceUrl(numberSid, voiceUrl) {
      await client.incomingPhoneNumbers(numberSid).update({ voiceUrl, voiceMethod: 'POST' });
    },
  };
}
